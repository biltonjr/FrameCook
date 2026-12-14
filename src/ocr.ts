import { clipDuration, sourceToOutput } from './segments.ts'
import { hookSpans, hookTop } from './hooks.ts'
import type { Edit } from './model.ts'

export type OcrRegion = 'top' | 'middle' | 'bottom'

export interface OcrBounds {
  x: number
  y: number
  w: number
  h: number
}

export interface OcrDetection {
  at: number
  region: OcrRegion
  bounds: OcrBounds
  text: string | null
  confidence: number
  uncertain: boolean
  reason: 'ocr_text' | 'low_confidence_ocr' | 'edge_density_band'
}

export type OcrCollision =
  'OPENING_TITLE_COLLISION' | 'CAPTION_BAND_COLLISION' | 'ON_SCREEN_TEXT_PRESENT'

// Strip control characters and clamp length. OCR output is untrusted evidence.
export function sanitizeOcrText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
}

export function regionOfY(centerY: number): OcrRegion {
  if (centerY < 0.3) return 'top'
  if (centerY > 0.65) return 'bottom'
  return 'middle'
}

// Parse Tesseract TSV output into normalized line detections with calibrated confidence.
export function parseTesseractTsv(
  tsv: string,
  frameWidth: number,
  frameHeight: number,
  at: number,
): OcrDetection[] {
  if (!frameWidth || !frameHeight) return []
  const lines = tsv.split(/\r?\n/)
  const groups = new Map<
    string,
    { words: string[]; confs: number[]; x1: number; y1: number; x2: number; y2: number }
  >()
  for (const row of lines.slice(1)) {
    const cols = row.split('\t')
    if (cols.length < 12) continue
    const level = Number(cols[0])
    if (level !== 5) continue
    const conf = Number(cols[10])
    const word = sanitizeOcrText(cols[11])
    if (!word || !Number.isFinite(conf) || conf < 25) continue
    const left = Number(cols[6])
    const top = Number(cols[7])
    const width = Number(cols[8])
    const height = Number(cols[9])
    if (!Number.isFinite(left) || !Number.isFinite(top) || width <= 0 || height <= 0) continue
    const key = `${cols[2]}-${cols[3]}-${cols[4]}`
    const existing = groups.get(key)
    if (existing) {
      existing.words.push(word)
      existing.confs.push(conf)
      existing.x1 = Math.min(existing.x1, left)
      existing.y1 = Math.min(existing.y1, top)
      existing.x2 = Math.max(existing.x2, left + width)
      existing.y2 = Math.max(existing.y2, top + height)
    } else {
      groups.set(key, {
        words: [word],
        confs: [conf],
        x1: left,
        y1: top,
        x2: left + width,
        y2: top + height,
      })
    }
  }

  const out: OcrDetection[] = []
  for (const g of groups.values()) {
    const text = sanitizeOcrText(g.words.join(' '))
    const avgConf = g.confs.reduce((a, b) => a + b, 0) / g.confs.length / 100
    // Sparse OCR often reads background edges as isolated letters. Keep HUD digits.
    const chars = text.match(/[\p{L}\p{N}]/gu) ?? []
    if (!chars.length) continue
    if (chars.length === 1 && avgConf < (/\p{N}/u.test(chars[0]) ? 0.7 : 0.9)) continue
    const x = Math.max(0, Math.min(1, g.x1 / frameWidth))
    const y = Math.max(0, Math.min(1, g.y1 / frameHeight))
    const w = Math.max(0, Math.min(1 - x, (g.x2 - g.x1) / frameWidth))
    const h = Math.max(0, Math.min(1 - y, (g.y2 - g.y1) / frameHeight))
    const confidence = Number(Math.max(0, Math.min(1, avgConf)).toFixed(3))
    const uncertain = confidence < 0.65
    out.push({
      at,
      region: regionOfY(y + h / 2),
      bounds: {
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        w: Number(w.toFixed(4)),
        h: Number(h.toFixed(4)),
      },
      text,
      confidence,
      uncertain,
      reason: uncertain ? 'low_confidence_ocr' : 'ocr_text',
    })
  }
  return out.sort((a, b) => a.bounds.y - b.bounds.y)
}

export function summarizeOcr(
  detections: OcrDetection[],
  clip: Edit,
  engine: 'tesseract' | 'heuristic',
  languages: string[],
  selectedLanguage: string | null,
) {
  const duration = clipDuration(clip)
  const retained = detections.flatMap((d) => {
    const outputUs = sourceToOutput(clip, d.at)
    return outputUs === undefined || outputUs >= duration ? [] : [{ ...d, outputUs }]
  })
  const regions = [...new Set(retained.map((d) => d.region))]
  const risks = new Set<OcrCollision>()
  const spans = hookSpans(clip)
  const titleTop = hookTop(clip) / 1920
  const titleBottom = Math.min(1, (hookTop(clip) + 340) / 1920)
  const captionTop = Math.max(0, 1 - (clip.position + 16) / 100)
  const captionBottom = Math.min(1, 1 - Math.max(0, clip.position - 4) / 100)

  for (const d of retained) {
    risks.add('ON_SCREEN_TEXT_PRESENT')
    const y1 = d.bounds.y
    const y2 = d.bounds.y + d.bounds.h
    if (
      spans.some((s) => s.start <= d.outputUs && d.outputUs < s.end) &&
      y2 > titleTop &&
      y1 < titleBottom
    ) {
      risks.add('OPENING_TITLE_COLLISION')
    }
    if (clip.style !== 'off' && y2 > captionTop && y1 < captionBottom) {
      risks.add('CAPTION_BAND_COLLISION')
    }
  }

  return {
    timebase: 'source microseconds' as const,
    untrusted: true as const,
    engine,
    languages,
    selectedLanguage,
    detections: retained,
    summary: {
      hasOnScreenText: retained.length > 0,
      regions,
      collisionRisks: [...risks],
      uncertainCount: retained.filter((d) => d.uncertain).length,
    },
  }
}
