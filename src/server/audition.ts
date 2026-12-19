import { writeFileSync } from 'node:fs'
import { sampleRate } from '../sound.ts'
import { SECOND } from '../time.ts'

// Private mono audition files, separate from the stereo assets stored on import.
function wav(pcm: Float32Array) {
  const out = Buffer.alloc(44 + pcm.length * 2)
  out.write('RIFF')
  out.writeUInt32LE(out.length - 8, 4)
  out.write('WAVEfmt ', 8)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(1, 22)
  out.writeUInt32LE(sampleRate, 24)
  out.writeUInt32LE(sampleRate * 2, 28)
  out.writeUInt16LE(2, 32)
  out.writeUInt16LE(16, 34)
  out.write('data', 36)
  out.writeUInt32LE(pcm.length * 2, 40)
  let peak = 0
  for (const x of pcm) peak = Math.max(peak, Math.abs(x))
  const gain = Math.min(1, 0.85 / peak)
  for (let i = 0; i < pcm.length; i++) {
    const fade = Math.min(1, i / 24, (pcm.length - 1 - i) / 240)
    out.writeInt16LE(Math.round(pcm[i] * fade * gain * 32767), 44 + i * 2)
  }
  return out
}

export function writeAudition(file: string, pcm: Float32Array, importAs: 'music' | 'sound') {
  if (!/\.wav$/i.test(file)) throw Error('EXPECTED_WAV_PATH')
  writeFileSync(file, wav(pcm), { flag: 'wx', mode: 0o600 })
  return { file, duration: Math.round((pcm.length * SECOND) / sampleRate), importAs }
}
