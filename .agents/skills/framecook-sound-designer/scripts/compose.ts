// Offline audition files. Import a chosen take explicitly through the FrameCook CLI.
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { sampleRate, sfxKinds, synth } from '../../../../src/sound.ts'
import { SECOND } from '../../../../src/time.ts'

const bed = z.enum(['pulse', 'playful', 'warm'])
const layer = z.tuple([
  z.enum(sfxKinds),
  z.string().regex(/^\d+$/).transform(Number).pipe(z.number().max(5000)),
  z.string().trim().min(1).transform(Number).pipe(z.number().min(-48).max(0)),
])

function accent(parts: string[]) {
  const notes = parts.map((part) => {
    const [kind, ms, level] = layer.parse(part.split(','))
    return synth(ms * 1000, kind, level)
  })
  const pcm = new Float32Array(Math.max(...notes.map((n) => n.offset + n.samples.length)))
  for (const { offset, samples } of notes)
    for (let i = 0; i < samples.length; i++) pcm[offset + i] += samples[i]
  return pcm
}

function score(style: z.infer<typeof bed>, seconds: number, bpm: number, transpose: number) {
  const pcm = new Float32Array(Math.round(seconds * sampleRate))
  const beat = 60 / bpm
  function note(at: number, pitch: number, length: number, volume: number, attack = 0.008) {
    const start = Math.round(at * beat * sampleRate)
    const duration = length * beat
    const hz = 440 * 2 ** ((pitch + transpose - 69) / 12)
    const end = Math.min(pcm.length, start + Math.round(duration * sampleRate))
    for (let i = start; i < end; i++) {
      const t = (i - start) / sampleRate
      const phase = 2 * Math.PI * hz * t
      const env = Math.min(t / attack, 1, (duration - t) / 0.012) * Math.exp((-5 * t) / duration)
      const tone = Math.sin(phase) + 0.24 * Math.sin(2.002 * phase) + 0.12 * Math.sin(3 * phase)
      pcm[i] += volume * env * tone
    }
  }
  for (let bar = 0; bar * 4 * beat < seconds; bar++) {
    const t = bar * 4
    const step = bar % 4
    if (style === 'pulse') {
      // A repeating low D and a close interval that tightens on alternate bars.
      for (let i = 0; i < 4; i++) {
        note(t + i, 38, 0.9, i === 0 ? 0.55 : 0.35)
        if (i !== 3) note(t + i + 0.32, 50, 0.45, 0.16)
      }
      note(t, step % 2 ? 63 : 62, 4, 0.14, 0.12)
    } else if (style === 'playful') {
      const root = [48, 45, 41, 43][step]
      note(t, root, 0.8, 0.45)
      note(t + 2, root + 7, 0.65, 0.32)
      for (const [i, pitch] of [67, 72, 76, 74].entries()) {
        if (step === 3 && i > 1) break
        note(t + i + 0.5, pitch - [0, 3, 0, 2][step], 0.52, 0.15)
      }
    } else {
      const chord = [
        [50, 57, 64, 66],
        [45, 57, 61, 64],
        [47, 54, 62, 66],
        [43, 55, 59, 62],
      ][step]
      for (const [i, pitch] of chord.entries()) {
        note(t + i * 0.18, pitch, 7, i ? 0.21 : 0.35, 0.055)
      }
      note(t + 2.5, chord[2] + 12, 3, 0.09, 0.022)
    }
  }
  return pcm
}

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

export function compose(args: string[]) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      layer: { type: 'string', multiple: true },
      bed: { type: 'string' },
      seconds: { type: 'string' },
      bpm: { type: 'string' },
      transpose: { type: 'string' },
    },
  })
  const [file] = z.tuple([z.string().regex(/\.wav$/i)]).parse(positionals)
  let pcm: Float32Array
  if (values.layer) {
    if (Object.keys(values).length !== 1) throw Error('Use either --layer or --bed options')
    pcm = accent(z.array(z.string()).min(1).max(16).parse(values.layer))
  } else {
    const style = bed.parse(values.bed)
    const seconds = z.coerce.number().min(0.5).max(120).parse(values.seconds)
    const bpm = z.coerce
      .number()
      .min(40)
      .max(200)
      .parse(values.bpm ?? { pulse: 88, playful: 112, warm: 68 }[style])
    const transpose = z.coerce
      .number()
      .int()
      .min(-12)
      .max(12)
      .parse(values.transpose ?? 0)
    pcm = score(style, seconds, bpm, transpose)
  }
  writeFileSync(file, wav(pcm), { flag: 'wx', mode: 0o600 })
  return {
    file,
    duration: Math.round((pcm.length * SECOND) / sampleRate),
    importAs: values.layer ? 'sound' : 'music',
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  console.log(JSON.stringify(compose(process.argv.slice(2))))
