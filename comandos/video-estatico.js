// .videoestatico — Igual que .slideshow pero sin efecto de zoom (imágenes fijas).
// Acepta las mismas fuentes y opciones: álbum, últimas imágenes, audio o voz Fish.
import { ejecutarEstatico } from './slideshow.js'

export const nombre = [
  'videoestatico',
  'video-estatico',
  'video_estatico',
  'estatico',
  'estático',
  'videofijo',
  'video-fijo',
  'slideshowestatico'
]

export async function ejecutar(sock, msg) {
  return ejecutarEstatico(sock, msg)
}
