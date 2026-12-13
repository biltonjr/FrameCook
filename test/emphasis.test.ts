import test from 'node:test'
import assert from 'node:assert/strict'
import { highlights, within } from '../src/captions.ts'
import { wordEffect, wordHits, wordScale, suggestKeys } from '../src/emphasis.ts'
import { lookOf } from '../src/looks.ts'
import type { Edit } from '../src/model.ts'
import { subtitles } from '../src/server/media.ts'

const c: Edit = {
  title: 'A',
  hook: '¿Café?',
  x: 50,
  start: 1000000,
  end: 3500000,
  style: 'karaoke',
  wordWindow: 2,
  position: 16,
  captionMotion: 'keys',
  keywords: ['café'],
}
const track = [
  {
    text: 'Un buen café, gracias',
    start: 500000,
    end: 2800000,
    wordStarts: [500000, 1000000, 1400000, 2000000],
  },
]
test('trim, select and animate a spoken word on its original clock', () => {
  const hits = wordHits(c, track)
  assert.deepEqual(
    hits.map((h) => h.at),
    [1000000, 1400000, 2000000],
  )
  assert.equal(suggestKeys(c, track)[0], 'café')
  const cues = within(track, c.start, c.end)
  const spans = highlights(cues[0], 2)
  const effect = wordEffect(c, spans[1])
  assert.equal(effect.text, 'CAFÉ,')
  assert.equal(wordScale(effect, 74000), 1.16)
  assert.equal(wordScale(effect, 180000), 1)
  assert.equal(wordEffect(c, spans[0]).animate, false)
  assert.equal(
    wordEffect({ ...c, captionMotion: 'all' }, { ...spans[0], end: 80000 }).animate,
    false,
  )
  const events = subtitles(c, cues)
    .split('\n')
    .filter((l) => l.startsWith('Dialogue: 0'))
  assert.equal(events.length, 3)
  assert.ok(!events[0].includes('café') && !events[0].includes('CAFÉ'))
  assert.ok(events[1].includes('CAFÉ,') && events[1].includes('fscx116'))
  assert.ok(!events[2].includes('fscx'))
  assert.equal(lookOf(c).captionMotion, 'keys')
  assert.ok(!('keywords' in lookOf(c)))
})

import { keywordZooms, zoomAt } from '../src/zoom.ts'
test('reach the word on the zoom plateau and protect cuts and previous edits', () => {
  const clip = { ...c, end: 14e6 }
  const hits = [2e6, 3e6, 6e6, 7e6, 11e6].map((at) => ({ at, end: at + 400000 }))
  const beats = keywordZooms(clip, hits)
  assert.deepEqual(
    beats.map((b) => b.at),
    [1580000, 5580000, 10580000],
  )
  const done = { ...clip, zoomBeats: beats }
  assert.equal(zoomAt(done, 2e6), 106)
  assert.deepEqual(keywordZooms(done, hits), [])
  assert.deepEqual(
    keywordZooms({ ...clip, shots: [{ at: 2e6, x: 0 }], holdAt: 6e6 }, hits).map((b) => b.at),
    [2580000],
  )
  assert.deepEqual(
    keywordZooms({ ...clip, zoomBeats: [{ at: 1e6, duration: 5e6, amount: 5 }] }, [hits[2]]),
    [],
  )
})
