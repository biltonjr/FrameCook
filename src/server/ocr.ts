import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { clipDuration, outputToSource } from '../segments.ts'
import { hookSpans } from '../hooks.ts'
import { execFile, execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Edit, Project } from '../model.ts'
import { parseTesseractTsv, summarizeOcr, type OcrDetection } from '../ocr.ts'
import { SECOND } from '../time.ts'
import { detectEmbeddedText } from './media.ts'

const run = promisify(execFile)
const restrict = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm']

const local = resolve('.framecook-tools/tessdata')
const tessEnv =
  !process.env.TESSDATA_PREFIX &&
  ['spa', 'eng'].some((name) => existsSync(join(local, name + '.traineddata')))
    ? { ...process.env, TESSDATA_PREFIX: local }
    : process.env
let cachedLangs: string[] | null = null

export function tesseractLanguages(force = false): string[] {
  if (cachedLangs && !force) return cachedLangs
  try {
    const out = execFileSync('tesseract', ['--list-langs'], {
      encoding: 'utf8',
      timeout: 5000,
      env: tessEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const langs = out
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.trim())
      .filter((l) => /^[a-z0-9_]+$/i.test(l) && l !== 'osd')
    cachedLangs = langs
  } catch {
    cachedLangs = []
  }
  return cachedLangs
}

export function pickOcrLanguage(langs: string[], requested = process.env.FRAMECOOK_OCR_LANG) {
  if (requested && /^[a-z0-9_+]+$/i.test(requested)) {
    const parts = requested.split('+')
    if (parts.every((p) => langs.includes(p))) return requested
  }
  if (langs.includes('spa') && langs.includes('eng')) return 'spa+eng'
  if (langs.includes('eng')) return 'eng'
  if (langs.includes('spa')) return 'spa'
  return null
}

export function ocrReady() {
  return pickOcrLanguage(tesseractLanguages()) !== null
}

export async function inspectOnScreenText(
  source: string,
  p: Project,
  clip: Edit,
  options?: { count?: number; language?: string; disableTesseract?: boolean },
) {
  if (clip.end > p.duration || clip.end - clip.start < 500000 || clip.end - clip.start > 120e6)
    throw Error('ANALYSIS_RANGE')
  const count = Math.max(1, Math.min(8, Math.round(options?.count ?? 4)))
  const langs = options?.disableTesseract ? [] : tesseractLanguages()
  const lang = options?.disableTesseract ? null : pickOcrLanguage(langs, options?.language)
  const duration = clipDuration(clip)
  const opening = hookSpans(clip).at(-1)?.end
  const stamps = Array.from({ length: count }, (_, i) => {
    let t = (duration * (i + 0.5)) / count
    if (i === 0 && opening) t = Math.min(t, opening / 2)
    return outputToSource(clip, Math.floor(t))!.source
  })

  if (lang) {
    const dir = await mkdtemp(join(tmpdir(), 'fc-ocr-'))
    const targetW = Math.min(960, p.width)
    const targetH = Math.max(32, Math.round((p.height * targetW) / p.width / 2) * 2)
    try {
      const detections: OcrDetection[] = []
      for (const [i, at] of stamps.entries()) {
        const frame = join(dir, `f-${i}.png`)
        await run(
          'ffmpeg',
          [
            '-v',
            'error',
            '-nostdin',
            ...restrict,
            '-ss',
            String(at / SECOND),
            '-i',
            source,
            '-frames:v',
            '1',
            '-vf',
            `scale=${targetW}:${targetH}`,
            frame,
          ],
          { timeout: 15000 },
        )
        const { stdout } = await run(
          'tesseract',
          [frame, 'stdout', '-l', lang, '--psm', '11', '-c', 'tessedit_create_tsv=1'],
          {
            timeout: 15000,
            maxBuffer: 2_000_000,
            env: tessEnv,
          },
        )
        detections.push(...parseTesseractTsv(stdout, targetW, targetH, at))
      }
      return summarizeOcr(detections, clip, 'tesseract', langs, lang)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  // Always-available fallback when Tesseract or suitable language packs are absent.
  const detections: OcrDetection[] = []
  for (const at of stamps) {
    const probeResult = await detectEmbeddedText(source, at, clip.end, true)
    if (probeResult.suspect && probeResult.region) {
      const addBand = (region: 'top' | 'bottom', edge: number) => {
        const ratio = edge / Math.max(1, probeResult.midEdge + 1)
        const confidence = Number(Math.min(0.62, 0.35 + Math.min(0.27, ratio * 0.08)).toFixed(3))
        detections.push({
          at,
          region,
          bounds:
            region === 'top'
              ? { x: 0.06, y: 0.02, w: 0.88, h: 0.2 }
              : { x: 0.06, y: 0.68, w: 0.88, h: 0.26 },
          text: null,
          confidence,
          uncertain: true,
          reason: 'edge_density_band',
        })
      }
      if (probeResult.region === 'top' || probeResult.region === 'both')
        addBand('top', probeResult.topEdge)
      if (probeResult.region === 'bottom' || probeResult.region === 'both')
        addBand('bottom', probeResult.bottomEdge)
    }
  }
  return summarizeOcr(detections, clip, 'heuristic', langs, null)
}
