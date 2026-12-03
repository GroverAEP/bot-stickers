#!/usr/bin/env python3
"""Furryzone: genera una imagen en perchance.org/furchance.

Recibe un JSON por stdin y escribe un JSON por stdout:

  {"prompt": "...", "negative": "...", "style": "...", "output": "/ruta/imagen.jpg", "count": 1, "nsfw": false}
  {"action": "styles"}

Con count > 1 se pulsa Generate varias veces y se guardan imagen_1, imagen_2,
etc. Devuelve "images": [{path, mime, bytes}, ...] además de path/mime/bytes
del primer resultado.

La generación se hace con Chromium + Playwright, pulsando el botón real
#generateButtonEl. La imagen se captura de la respuesta del proxy temporal de
Perchance (downloadTemporaryImageViaProxy), por lo que no depende de selectores
frágiles del DOM.

Variables de entorno:
  FURRYZONE_HEADLESS=0   abre el navegador con interfaz (útil para depurar)
  FURRYZONE_TIMEOUT=180  segundos máximos esperando la imagen
"""

import json
import os
import sys
import time
import traceback
from pathlib import Path

URL = "https://perchance.org/furchance"
UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36"
)
GENERATE = "#generateButtonEl"
PROMPT_BOX = '.input-ctn:has(.input-label b:text-is("Prompt")) textarea'
NEGATIVE_BOX = '.input-ctn:has(.input-label b:text-is("Negative Prompt")) textarea'
STYLE_SELECT = 'select[data-name="artStyle"]'
SENSITIVE_SELECT = 'select[data-name="sensitive"]'
DEBUG_SHOT = Path(os.environ.get("FURRYZONE_DEBUG", "/tmp/furryzone_debug.png"))


def log(msg):
    print(f"[furryzone] {msg}", file=sys.stderr, flush=True)


def emit(data):
    print(json.dumps(data, ensure_ascii=False), flush=True)


def lanzar_navegador(p, headless=True):
    """Intenta el Chromium completo (mejor contra Cloudflare) y luego el básico."""
    errores = []
    intentos = [
        {"channel": "chromium", "headless": headless},
        {"headless": headless},
    ]
    for kwargs in intentos:
        try:
            navegador = p.chromium.launch(**kwargs)
            log(f"Chromium iniciado con {kwargs}")
            return navegador
        except Exception as err:  # noqa: BLE001
            errores.append(str(err)[:300])
            log(f"No se pudo iniciar con {kwargs}: {err}")
    raise RuntimeError(
        "No pude iniciar Chromium. Ejecuta:\n"
        "  python3 -m playwright install chromium\n\n" + "\n".join(errores)
    )


def buscar_frame_generador(page, limite=90):
    """Espera a que exista el frame con el botón Generate."""
    fin = time.time() + limite
    while time.time() < fin:
        for frame in page.frames:
            try:
                if frame.locator(GENERATE).count():
                    return frame
            except Exception:  # frame cerrado o sin acceso
                continue
        try:
            page.wait_for_timeout(1000)
        except Exception:
            break
    return None


def cerrar_consentimiento(frame, page):
    """El generador muestra un aviso humorístico que tapa el botón."""
    try:
        boton = frame.locator("#consent-btn")
        if boton.count() and boton.is_visible():
            boton.click(timeout=5000)
            log("Aviso de consentimiento aceptado")
            page.wait_for_timeout(800)
    except Exception as err:  # noqa: BLE001
        log(f"No pude aceptar el aviso: {err}")

    # Si el aviso sigue tapando el botón, se retira del DOM.
    try:
        frame.evaluate(
            """() => {
                const o = document.querySelector('#blur-overlay');
                if (o) o.remove();
            }"""
        )
    except Exception:
        pass


def rellenar(frame, selector, texto, etiqueta):
    if not texto:
        return False
    try:
        caja = frame.locator(selector).first
        if not caja.count():
            return False
        caja.scroll_into_view_if_needed()
        caja.fill(texto)
        return True
    except Exception as err:  # noqa: BLE001
        log(f"No pude escribir {etiqueta}: {err}")
        return False


def elegir_estilo(frame, estilo):
    if not estilo:
        return ""
    try:
        select = frame.locator(STYLE_SELECT).first
        if not select.count():
            select = frame.locator(".input-ctn select").first
        if not select.count():
            return ""
        opciones = select.evaluate(
            "s => [...s.options].map(o => ({value: o.value, text: o.text.trim()}))"
        )
        buscado = estilo.strip().lower()
        elegida = next(
            (o for o in opciones if o["text"].lower() == buscado), None
        ) or next(
            (o for o in opciones if buscado in o["text"].lower()), None
        )
        if not elegida:
            raise RuntimeError(
                "Estilo no encontrado. Usa .furrystyles para ver la lista."
            )
        select.select_option(value=elegida["value"])
        log(f"Estilo elegido: {elegida['text']}")
        return elegida["text"]
    except Exception as err:  # noqa: BLE001
        raise RuntimeError(f"No pude elegir el estilo: {err}") from err


def activar_nsfw(frame, activo):
    """Pone Content Label en 18+ cuando se pide contenido NSFW."""
    if not activo:
        return ""
    try:
        select = frame.locator(SENSITIVE_SELECT).first
        if not select.count():
            return ""
        opciones = select.evaluate(
            "s => [...s.options].map(o => ({value: o.value, text: o.text.trim()}))"
        )
        elegida = next((o for o in opciones if "18" in o["text"]), None)
        if not elegida:
            log("No encontré la opción 18+ en Content Label")
            return ""
        select.select_option(value=elegida["value"])
        log(f"Contenido activado: {elegida['text']}")
        return elegida["text"]
    except Exception as err:  # noqa: BLE001
        log(f"No pude activar el modo 18+: {err}")
        return ""


def listar_estilos(frame):
    select = frame.locator(STYLE_SELECT).first
    if not select.count():
        select = frame.locator(".input-ctn select").first
    if not select.count():
        return []
    opciones = select.evaluate(
        "s => [...s.options].map(o => o.text.trim()).filter(Boolean)"
    )
    vistos = set()
    salida = []
    for texto in opciones:
        if texto.lower() in vistos:
            continue
        vistos.add(texto.lower())
        salida.append(texto)
    return salida


def guardar_captura(cuerpo, content_type, salida, indice=1, total=1):
    if not cuerpo or len(cuerpo) < 1000:
        raise RuntimeError("La imagen recibida está vacía o es demasiado pequeña.")
    tipo = (content_type or "image/jpeg").split(";")[0].strip()
    extension = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
    }.get(tipo, "jpg")
    ruta = Path(salida)
    if ruta.suffix.lower() not in (".jpg", ".jpeg", ".png", ".webp"):
        ruta = ruta.with_suffix("." + extension)
    if total > 1:
        ruta = ruta.with_name(f"{ruta.stem}_{indice}{ruta.suffix}")
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_bytes(cuerpo)
    return str(ruta), tipo, len(cuerpo)


def main():
    try:
        datos = json.load(sys.stdin)
    except Exception as err:  # noqa: BLE001
        emit({"ok": False, "error": f"Datos de entrada inválidos: {err}"})
        return

    accion = datos.get("action") or "generate"
    headless = os.environ.get("FURRYZONE_HEADLESS", "1") != "0"
    timeout = int(os.environ.get("FURRYZONE_TIMEOUT", "180"))

    try:
        from playwright.sync_api import sync_playwright
    except Exception as err:  # noqa: BLE001
        emit(
            {
                "ok": False,
                "error": "Playwright no está instalado en Python.\n"
                "Instala con: pip install playwright && python3 -m playwright install chromium\n"
                f"Detalle: {err}",
            }
        )
        return

    with sync_playwright() as p:
        navegador = None
        try:
            navegador = lanzar_navegador(p, headless=headless)
            contexto = navegador.new_context(
                locale="es-ES",
                user_agent=UA,
                viewport={"width": 1280, "height": 900},
            )
            page = contexto.new_page()
            page.add_init_script(
                "Object.defineProperty(navigator,'webdriver',{get:()=>undefined});"
            )

            log(f"Abriendo {URL}")
            page.goto(URL, wait_until="domcontentloaded", timeout=90000)

            frame = buscar_frame_generador(page, 90)
            if frame is None:
                # Un reintento por si Cloudflare tardó o la página quedó a medias.
                log("Reintentando carga de la página...")
                page.reload(wait_until="domcontentloaded", timeout=90000)
                frame = buscar_frame_generador(page, 60)
            if frame is None:
                try:
                    page.screenshot(path=str(DEBUG_SHOT), full_page=True)
                except Exception:
                    pass
                raise RuntimeError(
                    "No apareció el generador de Furryzone. "
                    "Puede ser un bloqueo temporal de Cloudflare; intenta de nuevo."
                )

            cerrar_consentimiento(frame, page)

            if accion == "styles":
                estilos = listar_estilos(frame)
                emit({"ok": True, "styles": estilos})
                return

            prompt = str(datos.get("prompt") or "").strip()
            if not prompt:
                raise RuntimeError("Falta la descripción de la imagen.")
            negativo = str(datos.get("negative") or "").strip()
            estilo = str(datos.get("style") or "").strip()
            nsfw = bool(datos.get("nsfw"))
            salida = str(datos.get("output") or "/tmp/furryzone.jpg")
            try:
                total = int(datos.get("count") or 1)
            except (TypeError, ValueError):
                total = 1
            total = max(1, min(total, 10))

            if not rellenar(frame, PROMPT_BOX, prompt, "el prompt"):
                raise RuntimeError("No encontré el cuadro del prompt.")
            if negativo:
                rellenar(frame, NEGATIVE_BOX, negativo, "el prompt negativo")
            estilo_elegido = elegir_estilo(frame, estilo)
            rating = activar_nsfw(frame, nsfw)

            capturas = []

            def al_responder(response):
                if "downloadTemporaryImageViaProxy" not in response.url:
                    return
                try:
                    cuerpo = response.body()
                    if len(cuerpo) >= 1000:
                        capturas.append(
                            {
                                "body": cuerpo,
                                "url": response.url,
                                "content_type": response.headers.get(
                                    "content-type", "image/jpeg"
                                ),
                            }
                        )
                        log(f"Respuesta de imagen capturada ({len(cuerpo)} bytes)")
                except Exception as err:  # noqa: BLE001
                    log(f"No pude leer la respuesta: {err}")

            page.on("response", al_responder)

            boton = frame.locator(GENERATE).first
            boton.scroll_into_view_if_needed()

            imagenes = []
            for indice in range(1, total + 1):
                ya = len(capturas)
                log(f"Generando imagen {indice}/{total}...")
                try:
                    boton.click(timeout=10000)
                except Exception:
                    log("Clic normal bloqueado; usando clic por JavaScript")
                    boton.evaluate("el => el.click()")

                fin = time.time() + timeout
                while time.time() < fin and len(capturas) <= ya:
                    page.wait_for_timeout(500)

                if len(capturas) <= ya:
                    if not imagenes:
                        try:
                            page.screenshot(path=str(DEBUG_SHOT), full_page=True)
                        except Exception:
                            pass
                        raise RuntimeError(
                            f"No se recibió la imagen en {timeout}s. "
                            "Puede que Furryzone esté saturado; intenta de nuevo."
                        )
                    log(f"Sin respuesta para la imagen {indice}; se devuelve lo generado")
                    break

                capturada = capturas[ya]
                ruta, tipo, tamano = guardar_captura(
                    capturada["body"],
                    capturada["content_type"],
                    salida,
                    indice,
                    total,
                )
                imagenes.append({"path": ruta, "mime": tipo, "bytes": tamano})
                log(f"Guardada {ruta}")

                if indice < total:
                    page.wait_for_timeout(1500)

            if not imagenes:
                raise RuntimeError(
                    "No se generó ninguna imagen. Intenta de nuevo."
                )

            primera = imagenes[0]
            emit(
                {
                    "ok": True,
                    "path": primera["path"],
                    "mime": primera["mime"],
                    "bytes": primera["bytes"],
                    "images": imagenes,
                    "count": len(imagenes),
                    "style": estilo_elegido,
                    "rating": rating,
                    "nsfw": bool(rating),
                }
            )
        except Exception as err:  # noqa: BLE001
            log(traceback.format_exc())
            emit({"ok": False, "error": str(err)[:1200]})
        finally:
            try:
                if navegador is not None:
                    navegador.close()
            except Exception:
                pass


if __name__ == "__main__":
    main()
