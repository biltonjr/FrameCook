import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { highlights, type Cue } from './captions.ts'
import type { Project } from './model.ts'

type Heard = { text: string; start: number; end: number; confidence: number }
type Token = { text: string; start: number }
function key(word: string) {
  return word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]/g, '')
}

// Sequence alignment weights lexical agreement, clock proximity and acoustic
// confidence. Each recognized word can anchor at most one subtitle token.
export function align(cues: Cue[], heard: Heard[]) {
  const tokens: Token[] = cues.flatMap((c) =>
    highlights(c, 1).map((h) => ({ text: h.words[0], start: h.start })),
  )
  const n = tokens.length,
    m = heard.length
  if (n > 1500 || m > 1500) throw Error('TOO_MANY_WORDS')
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1))
  const a = tokens.map((w) => key(w.text)),
    b = heard.map((w) => key(w.text))
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) {
      const delta = Math.abs(tokens[i - 1].start - heard[j - 1].start)
      const score =
        a[i - 1] && a[i - 1] === b[j - 1] && delta <= 1500000 && heard[j - 1].confidence >= 0.65
          ? cost[i - 1][j - 1] + 1 + heard[j - 1].confidence - delta / 1500000
          : 0
      cost[i][j] = Math.max(cost[i - 1][j], cost[i][j - 1], score)
    }
  const anchors = new Map<number, Heard>()
  for (let i = n, j = m; i && j;) {
    if (cost[i][j] === cost[i - 1][j]) i--
    else if (cost[i][j] === cost[i][j - 1]) j--
    else anchors.set(--i, heard[--j])
  }
  // Preserve the transcript and the relative spacing of unmatched tokens.
  const points = [...anchors.keys()].reverse()
  const starts = tokens.map((w) => w.start)
  for (let k = 0; k < points.length; k++) {
    const right = points[k],
      left = points[k - 1] ?? 0
    starts[right] = anchors.get(right)!.start
    for (let i = left; i < right; i++) {
      const ratio =
        (tokens[i].start - tokens[left].start) / (tokens[right].start - tokens[left].start)
      starts[i] = Math.round(starts[left] + ratio * (starts[right] - starts[left]))
    }
  }
  for (let i = 1; i < n; i++) if (starts[i] <= starts[i - 1]) starts[i] = starts[i - 1] + 1
  const words = tokens.map((w, i) => ({
    text: w.text,
    original: w.start,
    start: starts[i],
    heard: anchors.get(i) ?? null,
  }))
  const used = new Set(anchors.values())
  return {
    timebase: 'source microseconds',
    timingSource: n > 0 && anchors.size === n ? 'aligned' : 'estimated',
    // Recognizer-only words can be omissions, noise or substitutions. Never insert them.
    unmatchedAudio: heard.filter((w) => !used.has(w)),
    matched: anchors.size,
    words,
  }
}

export async function alignClip(p: Project, index: number) {
  const clip = p.clips[index]
  if (!clip || clip.end - clip.start > 120e6) throw Error('ANALYSIS_RANGE')
  const python = resolve('.framecook-tools/bin/python')
  if (!existsSync(python) || !existsSync('.framecook-tools/vosk-model-small-es-0.42'))
    throw Error('SPEECH_MISSING')
  const path = resolve(process.env.FRAMECOOK_HOME || '.framecook', p.id + '.video')
  const begin = Math.max(0, clip.start - 600000),
    end = Math.min(p.duration, clip.end + 600000)
  const { stdout } = await promisify(execFile)(
    python,
    ['-I', 'speech/words.py', path, String(begin), String(end)],
    { timeout: 180000, env: { ...process.env, OPENBLAS_NUM_THREADS: '1' } },
  )
  const cues = p.cues.filter((c) => c.start < clip.end && c.end > clip.start)
  const result = align(cues, JSON.parse(stdout))
  const spans = clip.segments ?? [clip]
  const unmatchedAudio = result.unmatchedAudio.filter((w) =>
    spans.some((s) => w.start < s.end && w.end > s.start),
  )
  return { version: p.version, index, ...result, unmatchedAudio }
}
