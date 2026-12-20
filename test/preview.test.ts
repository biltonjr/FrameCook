import { captionPatch, captionPresets } from '../src/caption-presets.ts'
import { subtitles } from '../src/server/media.ts'
import { applyLook, lookOf } from '../src/looks.ts'
import { edit } from '../src/server/store.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { CaptionPreview, CalloutPreview } from '../src/web/subtitles.tsx'
import type { Edit } from '../src/model.ts'
import { renderSpans } from '../src/segments.ts'
import { pictureFrame } from '../src/web/picture.tsx'

test('live framing follows render spans through reordered cuts and changing layouts', () => {
  const clip: Edit = {
    start: 0,
    end: 9e6,
    title: 'Demo',
    hook: '',
    position: 30,
    style: 'off',
    layout: 'fit',
    x: 50,
    zoom: 110,
    zoomBeats: [{ at: 1e6, duration: 1e6, amount: 10, mode: 'snap' }],
    segments: [
      { start: 6e6, end: 9e6 },
      { start: 0, end: 3e6 },
    ],
    shots: [
      { at: 1e6, layout: 'split', x: 15, splitX: 80 },
      { at: 4e6, layout: 'fill', x: 30 },
      { at: 8e6, smooth: true, x: 61 },
    ],
  }
  const spans = renderSpans(clip)
  const frame = (at: number) => pictureFrame({ width: 1920, height: 1080 }, clip, spans, at)
  assert.equal(frame(7e6).style.objectPosition, '45.5% center')
  assert.equal(frame(7e6).style.transform, 'scale(1.1)')
  assert.equal(frame(0).layout, 'fit')
  assert.equal(parseFloat(frame(0).style.height!) * 19.2, 608)
  assert.equal(frame(1e6).layout, 'split')
  assert.equal(frame(1e6).splitX, 80)
  assert.equal(frame(1e6).style.transform, undefined)
  assert.match(frame(1.4e6).style.transform!, /scale\(1\.1\)/)
  const photoClip: Edit = {
    ...clip,
    layout: 'split-photo',
    panelImage: 'a'.repeat(64),
    segments: undefined,
    shots: undefined,
    start: 0,
    end: 5e6,
    hook: '',
  }
  const photo = pictureFrame({ width: 1920, height: 1080 }, photoClip, renderSpans(photoClip), 1e6)
  assert.equal(photo.layout, 'split-photo')
  assert.equal(photo.style.top, '0%')
  assert.equal(photo.style.height, '50%')
  assert.equal(photo.style.objectFit, 'cover')
  assert.match(photo.style.objectPosition!, /^50% 50%$/)
  assert.match(photo.style.transform!, /^scale\(/)
  const banded = pictureFrame(
    { width: 1920, height: 1080 },
    { ...photoClip, captionBand: true },
    renderSpans({ ...photoClip, captionBand: true }),
    0,
  )
  assert.equal(banded.style.height, '50%')
})

test('preview shows simultaneous cards and timed karaoke on the output clock', () => {
  const clip: Edit = {
    start: 5e6,
    end: 7e6,
    title: 'Demo',
    hook: '',
    x: 50,
    position: 31,
    style: 'karaoke',
    captionTheme: 'pill',
    wordWindow: 1,
    captionMotion: 'keys',
    keywords: ['second'],
    callouts: [
      { at: 5e6, duration: 1e6, position: 'top', style: 'stat', text: '42', subtext: 'points' },
      { at: 5.5e6, duration: 1e6, position: 'middle', style: 'alert', text: 'Record' },
    ],
  }
  const cues = [{ start: 0, end: 1e6, text: 'First second', wordStarts: [0, 504000] }]
  const cards = renderToStaticMarkup(createElement(CalloutPreview, { clip, outAt: 500000 }))
  assert.match(cards, /42<.*points<.*Record</)
  const caption = (outAt: number) =>
    renderToStaticMarkup(createElement(CaptionPreview, { clip, cues, outAt }))
  assert.match(caption(500000), /theme-pill.*font-size:0.96em.*SECOND/)
  assert.equal(caption(1e6), '')
  const boxHtml = renderToStaticMarkup(
    createElement(CaptionPreview, {
      clip: {
        ...clip,
        captionTheme: 'highlight',
        captionFont: 'modern',
        keywordColor: '#ff4d4d',
        wordWindow: 2,
      },
      cues,
      outAt: 500000,
    }),
  )
  assert.match(
    boxHtml,
    /theme-highlight.*Open Sans.*First.*active-pill.*background:#ff4d4d.*SECOND/,
  )
})

test('each spoken preset highlights only the active word and never reveals a third word', () => {
  const cues = [
    { start: 0, end: 2e6, text: 'Uno dos tres cuatro', wordStarts: [0, 500000, 1000000, 1500000] },
  ]
  for (const preset of captionPresets) {
    const clip = edit.parse({
      title: 'Test',
      hook: 'Demo',
      x: 50,
      position: 20,
      start: 0,
      end: 2e6,
      ...captionPatch(preset),
    })
    assert.equal(applyLook(clip, lookOf(clip)).highlightColor, preset.highlightColor)
    const html = renderToStaticMarkup(createElement(CaptionPreview, { clip, cues, outAt: 1200000 }))
    assert.match(html, /dos.*active-pill.*tres/)
    assert.ok(html.includes('background:' + preset.highlightColor))
    assert.doesNotMatch(html, /Uno|cuatro/)
    const ass = subtitles(clip, cues)
    const color = preset.highlightColor.slice(1).match(/../g)!.reverse().join('').toUpperCase()
    assert.ok(
      ass
        .split('\n')
        .find((l) => l.startsWith('Style: CaptionBox,'))!
        .includes('&H00' + color),
    )
    const lines = ass
      .split('\n')
      .filter((l) => l.startsWith('Dialogue:') && l.includes('0:00:01.00,0:00:01.50'))
    assert.equal(lines.length, 2)
    assert.ok(
      lines.every(
        (l) =>
          l.includes('dos') && l.includes('tres') && !l.includes('cuatro') && !l.includes('Uno'),
      ),
    )
  }
})
