import { ejecutar as ejecutarMix } from './mix.js'

export const nombre = ['mixcolor', 'mixc', 'coloraudio']

// Sound Sticker con un ecualizador multicolor que se anima al ritmo del audio.
export async function ejecutar(sock, msg) {
  return ejecutarMix(sock, msg, { visualizador: true })
}
