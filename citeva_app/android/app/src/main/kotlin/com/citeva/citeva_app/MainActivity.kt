package com.citeva.citeva_app

import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL = "com.citeva.app/termux"
        private const val TERMUX_PACKAGE = "com.termux"
        private const val TERMUX_SERVICE = "com.termux.app.RunCommandService"
        private const val TERMUX_PERMISSION = "com.termux.permission.RUN_COMMAND"
        private const val REQ_TERMUX_PERM = 4091
    }

    private var pendingPermResult: MethodChannel.Result? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "isTermuxInstalled" -> result.success(isTermuxInstalled())
                    "hasRunCommandPermission" -> result.success(hasRunCommandPermission())
                    "requestRunCommandPermission" -> {
                        if (hasRunCommandPermission()) {
                            result.success(true)
                        } else {
                            pendingPermResult = result
                            ActivityCompat.requestPermissions(
                                this,
                                arrayOf(TERMUX_PERMISSION),
                                REQ_TERMUX_PERM
                            )
                        }
                    }
                    "openTermux" -> {
                        val launchIntent = packageManager.getLaunchIntentForPackage(TERMUX_PACKAGE)
                        if (launchIntent != null) {
                            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            startActivity(launchIntent)
                            result.success(true)
                        } else {
                            result.error("TERMUX_NOT_FOUND", "Termux no está instalado.", null)
                        }
                    }
                    "runTermuxCommand" -> {
                        val script = call.argument<String>("script") ?: ""
                        val workdir = call.argument<String>("workdir")
                            ?: "/data/data/com.termux/files/home"
                        val background = call.argument<Boolean>("background") ?: false
                        val sessionAction = call.argument<String>("sessionAction") ?: "0"

                        if (script.isBlank()) {
                            result.error("INVALID_ARGS", "El script no puede estar vacío.", null)
                            return@setMethodCallHandler
                        }
                        if (!isTermuxInstalled()) {
                            result.error("TERMUX_NOT_FOUND", "Termux no está instalado.", null)
                            return@setMethodCallHandler
                        }
                        if (!hasRunCommandPermission()) {
                            result.error(
                                "PERMISSION_DENIED",
                                "Falta el permiso com.termux.permission.RUN_COMMAND.",
                                null
                            )
                            return@setMethodCallHandler
                        }

                        try {
                            val intent = Intent("com.termux.RUN_COMMAND").apply {
                                setComponent(ComponentName(TERMUX_PACKAGE, TERMUX_SERVICE))
                                putExtra("com.termux.RUN_COMMAND_PATH", "/data/data/com.termux/files/usr/bin/bash")
                                putExtra("com.termux.RUN_COMMAND_ARGUMENTS", arrayOf("-lc", script))
                                putExtra("com.termux.RUN_COMMAND_WORKDIR", workdir)
                                putExtra("com.termux.RUN_COMMAND_BACKGROUND", background)
                                putExtra("com.termux.RUN_COMMAND_SESSION_ACTION", sessionAction)
                            }
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                startForegroundService(intent)
                            } else {
                                startService(intent)
                            }
                            result.success(true)
                        } catch (e: SecurityException) {
                            result.error(
                                "TERMUX_EXTERNAL_DISABLED",
                                "Termux bloqueó la ejecución externa. Activa 'allow-external-apps = true' en ~/.termux/termux.properties.",
                                e.message
                            )
                        } catch (e: Exception) {
                            result.error("TERMUX_EXEC_ERROR", e.message ?: "Error al ejecutar en Termux.", null)
                        }
                    }
                    else -> result.notImplemented()
                }
            }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_TERMUX_PERM) {
            val granted = grantResults.isNotEmpty() &&
                grantResults[0] == PackageManager.PERMISSION_GRANTED
            pendingPermResult?.success(granted)
            pendingPermResult = null
        }
    }

    private fun isTermuxInstalled(): Boolean {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(
                    TERMUX_PACKAGE,
                    PackageManager.PackageInfoFlags.of(0)
                )
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(TERMUX_PACKAGE, 0)
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun hasRunCommandPermission(): Boolean {
        return ContextCompat.checkSelfPermission(this, TERMUX_PERMISSION) ==
            PackageManager.PERMISSION_GRANTED
    }
}
