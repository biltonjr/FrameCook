import assert from 'node:assert/strict'
import test from 'node:test'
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
})
