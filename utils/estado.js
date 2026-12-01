// Mensajes de estado editables.
//
// En lugar de enviar varios mensajes de progreso ("buscando", "descargando",
// "procesando"), se envía uno solo y se va editando el mismo mensaje.
export async function crearEstado(sock, jid, texto, quoted = null) {
  let key = null
  let actual = String(texto || '')

  try {
    const enviado = await sock.sendMessage(
      jid,
      { text: actual },
      quoted ? { quoted } : undefined
    )
    key = enviado?.key || null
  } catch {}

  return {
    key,
    get texto() {
      return actual
    },
    async editar(nuevoTexto) {
      const siguiente = String(nuevoTexto || '')
      if (!siguiente || siguiente === actual) return
      actual = siguiente

      if (!key) {
        try {
          const enviado = await sock.sendMessage(jid, { text: siguiente })
          key = enviado?.key || null
        } catch {}
        return
      }

      try {
        await sock.sendMessage(jid, { text: siguiente, edit: key })
      } catch {
        // Si el servidor no permite editar, se mantiene el mensaje original
        // para no llenar el chat con mensajes adicionales.
      }
    },
    async eliminar() {
      if (!key) return
      const clave = key
      key = null
      try {
        await sock.sendMessage(jid, { delete: clave })
      } catch {}
    }
  }
}
