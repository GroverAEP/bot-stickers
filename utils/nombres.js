// Utilidades para mostrar el nombre visible de un miembro del grupo.
import { normalizarJid } from './acceso.js'

function identidades(participante = {}) {
  return [participante.id, participante.lid, participante.phoneNumber]
    .map(normalizarJid)
    .filter(Boolean)
}

/** Busca un participante por cualquiera de sus identidades (PN o LID). */
export function buscarEnGrupo(meta, jid) {
  const objetivo = normalizarJid(jid)
  if (!objetivo) return null
  return (meta?.participants || []).find((p) => identidades(p).includes(objetivo)) || null
}

/** Devuelve el nombre visible del miembro, o su número si no hay nombre. */
export function nombreDeParticipante(meta, jid) {
  const participante = buscarEnGrupo(meta, jid)
  const nombre = participante?.name
    || participante?.notify
    || participante?.verifiedName
    || ''
  const limpio = String(nombre).replace(/\s+/g, ' ').trim()
  if (limpio && limpio !== '~') return limpio.slice(0, 40)
  return String(jid || '').split('@')[0].split(':')[0]
}
