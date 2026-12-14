import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { Edit, Project } from '../src/model.ts'
import { parseTesseractTsv, sanitizeOcrText, summarizeOcr } from '../src/ocr.ts'
import { inspectOnScreenText, pickOcrLanguage, tesseractLanguages } from '../src/server/ocr.ts'

const clip: Edit = {
  title: 'OCR clip',
  start: 0,
  end: 2e6,
  x: 50,
  style: 'karaoke',
  position: 20,
  hook: 'Watch the HUD',
  hookTop: 10,
}

test('parseTesseractTsv groups words, sanitizes untrusted text and flags low confidence and collisions', () => {
  assert.equal(sanitizeOcrText('  LEVEL\u0007\n 42 \t '), 'LEVEL 42')
  const tsv = [
    'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
    '5\t1\t1\t1\t1\t1\t100\t220\t120\t48\t91\tLEVEL',
    '5\t1\t1\t1\t1\t2\t230\t220\t60\t48\t87\t42',
    '5\t1\t2\t1\t1\t1\t120\t1460\t200\t54\t52\tBurned',
    '5\t1\t2\t1\t1\t2\t330\t1460\t220\t54\t48\tcaption',
    '5\t1\t3\t1\t1\t1\t10\t10\t8\t8\t12\t~',
  ].join('\n')

  const parsed = parseTesseractTsv(tsv, 1080, 1920, 500000)
  assert.equal(parsed.length, 2)
  assert.equal(parsed[0].text, 'LEVEL 42')
  assert.equal(parsed[0].region, 'top')
  assert.equal(parsed[0].uncertain, false)
  assert.equal(parsed[0].reason, 'ocr_text')
  assert.equal(parsed[1].text, 'Burned caption')
  assert.equal(parsed[1].region, 'bottom')
  assert.equal(parsed[1].uncertain, true)
  assert.equal(parsed[1].reason, 'low_confidence_ocr')

  const report = summarizeOcr(parsed, clip, 'tesseract', ['eng'], 'eng')
  assert.equal(report.untrusted, true)
  assert.equal(report.summary.hasOnScreenText, true)
  assert.equal(report.summary.uncertainCount, 1)
  assert.ok(report.summary.collisionRisks.includes('OPENING_TITLE_COLLISION'))
  assert.ok(report.summary.collisionRisks.includes('CAPTION_BAND_COLLISION'))

  assert.equal(pickOcrLanguage(['eng', 'spa'], undefined), 'spa+eng')
  assert.equal(pickOcrLanguage(['afr'], undefined), null)
  assert.equal(pickOcrLanguage(['afr'], 'afr'), 'afr')
  assert.equal(pickOcrLanguage(['afr'], 'afr;rm -rf /'), null)
})

test('sparse OCR rejects isolated background marks and preserves a one-digit score', () => {
  const rows = ['|', 'Ñ', 'u_', '7'].map(
    (word, i) => `5\t1\t${i}\t1\t1\t1\t10\t10\t8\t8\t82\t${word}`,
  )
  const parsed = parseTesseractTsv(['header', ...rows].join('\n'), 100, 100, 0)
  assert.deepEqual(
    parsed.map((d) => d.text),
    ['7'],
  )
})

test('inspectOnScreenText flags burned-in text with heuristic fallback and reads text when Tesseract language is configured', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-ocr-test-'))
  try {
    const clean = join(dir, 'clean.mp4')
    const burned = join(dir, 'burned.mp4')
    const ass = join(dir, 'burn.ass')
    await writeFile(
      ass,
      [
        '[Script Info]',
        'ScriptType: v4.00+',
        'PlayResX: 640',
        'PlayResY: 360',
        '[V4+ Styles]',
        'Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding',
        'Style: Sub,DejaVu Sans,44,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,3,0,2,20,20,24,1',
        '[Events]',
        'Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text',
        'Dialogue: 0,0:00:00.00,0:00:02.00,Sub,,0,0,0,,SCORE 9840',
      ].join('\n'),
    )
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=#141a24:s=640x360:r=20:d=2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      clean,
    ])
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-i',
        clean,
        '-vf',
        'ass=burn.ass',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        burned,
      ],
      { cwd: dir },
    )
    const project: Project = {
      id: 'ocr-proj',
      version: 1,
      name: 'OCR',
      duration: 2e6,
      width: 640,
      height: 360,
      cues: [],
      clips: [clip],
    }

    const cleanRes = await inspectOnScreenText(clean, project, clip, { disableTesseract: true })
    assert.equal(cleanRes.engine, 'heuristic')
    assert.equal(cleanRes.summary.hasOnScreenText, false)

    const burnedHeuristic = await inspectOnScreenText(burned, project, clip, {
      disableTesseract: true,
    })
    assert.equal(burnedHeuristic.engine, 'heuristic')
    assert.equal(burnedHeuristic.summary.hasOnScreenText, true)
    assert.ok(burnedHeuristic.summary.regions.includes('bottom'))
    assert.ok(burnedHeuristic.summary.collisionRisks.includes('CAPTION_BAND_COLLISION'))

    const langs = tesseractLanguages()
    if (langs.length) {
      const tessRes = await inspectOnScreenText(burned, project, clip, {
        count: 1,
        language: langs.includes('eng') ? 'eng' : langs[0],
      })
      assert.equal(tessRes.engine, 'tesseract')
      assert.equal(tessRes.summary.hasOnScreenText, true)
      assert.ok(
        tessRes.detections.some((d) => d.text && /9840|SCORE/i.test(d.text)),
        `expected Tesseract to read SCORE 9840, got ${JSON.stringify(tessRes.detections)}`,
      )
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('title collision follows output order, speed and exclusive ends', () => {
  const cut = {
    ...clip,
    end: 10e6,
    hookDuration: 1e6,
    segments: [
      { start: 8e6, end: 10e6, speed: 2 },
      { start: 0, end: 2e6 },
    ],
  }
  const top = (at: number) =>
    summarizeOcr(
      [
        {
          at,
          region: 'top',
          bounds: { x: 0, y: 0.12, w: 1, h: 0.1 },
          text: 'HUD',
          reason: 'ocr_text',
          confidence: 1,
          uncertain: false,
        },
      ],
      cut,
      'tesseract',
      [],
      null,
    )
  assert.ok(top(9e6).summary.collisionRisks.includes('OPENING_TITLE_COLLISION'))
  assert.equal(top(9e6).detections[0].outputUs, 500000)
  assert.ok(!top(0).summary.collisionRisks.includes('OPENING_TITLE_COLLISION'))
  assert.deepEqual(top(5e6).detections, [])
})
