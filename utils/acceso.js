// Reglas de acceso a comandos.
//
// - Chat propio ("Tú"): siempre permitido.
// - Otros chats privados: el propietario puede usarlos si la opción está activa.
// - Grupos: SOLO el propietario, y solo si la opción está activa.
// - Canales, estados y otros tipos: siempre ignorados.
export function permitirComando({
  soloMiChat = true,
  permitirPropietarioEnOtrosChats = true,
  permitirPropietarioEnGrupos = true,
  esPropio = false,
  esGrupo = false,
  esPrivado = false,
  esPropietario = false
} = {}) {
  if (esGrupo) {
    return permitirPropietarioEnGrupos !== false && esPropietario
  }

  if (!esPrivado) return false

  const puedePropietarioPrivado = permitirPropietarioEnOtrosChats !== false
    && esPropietario

  if (soloMiChat) return esPropio || puedePropietarioPrivado

  // Con soloMiChat desactivado se mantiene el comportamiento anterior:
  // se responde a otras personas en privado, pero el propietario solo si
  // la opción de propietario está activa.
  return !esPropietario || puedePropietarioPrivado
}
