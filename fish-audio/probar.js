// Prueba rápida sin el bot:
//   FISH_API_KEY=... node probar.js "Hola, esto es una prueba" [voice_id]
//   FISH_API_KEY=... node probar.js buscar "nombre"
import { writeFile } from 'node:fs/promises'
import { sintetizar, buscarVoces } from './utils/fishaudio.js'

const [a, ...resto] = process.argv.slice(2)
if (!a) { console.log('Uso: node probar.js "<texto>" [voice_id]  |  node probar.js buscar "<nombre>"'); process.exit(1) }

if (a === 'buscar') {
  for (const v of await buscarVoces(resto.join(' '))) console.log(`${v.id}  ${v.titulo}  [${v.idiomas}]`)
} else {
  const mp3 = await sintetizar(a, { voz: resto[0] })
  await writeFile('salida.mp3', mp3)
  console.log(`✅ salida.mp3 (${mp3.length} bytes)`)
}
