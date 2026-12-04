// Mensajes de estado editables.
//
// En lugar de enviar varios mensajes de progreso ("buscando", "descargando",
// "procesando"), se envía uno solo y se va editando el mismo mensaje.
export async function crearEstado(sock, jid, texto, quoted = null, { editarOriginal = false } = {}) {
  let key = null
  let actual = String(texto || '')
  let esMensajeOriginal = false

  // Si el propietario pidió el comando, se edita su propio mensaje en vez de
  // enviar mensajes de progreso adicionales. Si la edición no es posible, se
  // cae al comportamiento normal (mensaje de estado nuevo).
  if (editarOriginal && quoted?.key?.fromMe) {
    try {
      await sock.sendMessage(jid, { text: actual, edit: quoted.key })
      key = quoted.key
      esMensajeOriginal = true
    } catch {}
  }

  if (!key) {
    try {
      const enviado = await sock.sendMessage(
        jid,
        { text: actual },
        quoted ? { quoted } : undefined
      )
      key = enviado?.key || null
    } catch {}
  }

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
      if (!key || esMensajeOriginal) return
      const clave = key
      key = null
      try {
        await sock.sendMessage(jid, { delete: clave })
      } catch {}
    }
  }
}
