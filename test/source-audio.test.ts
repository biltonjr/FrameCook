import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import type { Edit, Project } from '../src/model.ts'
import { audioSegments, clipCues } from '../src/segments.ts'
import { wordHits } from '../src/emphasis.ts'
import { render } from '../src/server/media.ts'
import { validate } from '../src/server/store.ts'
import { review } from '../src/review.ts'

const clip: Edit = {
  title: 'Dialogue',
  x: 50,
  style: 'white',
  position: 22,
  hook: '',
  start: 0,
  end: 2e6,
  segments: [
    { start: 0, end: 500000 },
    { start: 1e6, end: 2e6 },
  ],
  sourceAudio: [{ at: 0, start: 2e6, end: 3e6 }],
}
const project: Project = {
  id: 'audio',
  version: 1,
  name: 'Audio',
  duration: 3e6,
  width: 160,
  height: 90,
  clips: [clip],
  cues: [
    { start: 0, end: 500000, text: 'Displaced' },
    { start: 1500000, end: 2e6, text: 'Story' },
    { start: 2e6, end: 3e6, text: 'New voice', wordStarts: [2e6, 2500000] },
  ],
}

test('source dialogue spans picture cuts, survives picture trims and resumes at picture speed', () => {
  validate(project)
  assert.deepEqual(
    wordHits(clip, project.cues).map((hit) => [hit.key, hit.at, hit.outAt]),
    [
      ['new', 0, 0],
      ['voice', 1000000, 500000],
      ['story', 1500000, 1000000],
    ],
  )
  const line = { start: 0, end: 1e6, text: 'New voice', wordStarts: [0, 500000] }
  assert.deepEqual(review(project, 0).opening, [line, { start: 1e6, end: 1500000, text: 'Story' }])
  const trim = {
    ...clip,
    segments: [
      { start: 200000, end: 500000 },
      { start: 500000, end: 2e6, speed: 1.5 },
    ],
  }
  assert.deepEqual(clipCues(trim, project.cues)[0], line)
  assert.deepEqual(audioSegments(trim)[1], {
    index: 1,
    start: 1550000,
    end: 2e6,
    outStart: 1e6,
    outEnd: 1300000,
    speed: 1.5,
  })
  assert.deepEqual(clipCues({ ...clip, sourceAudio: undefined }, project.cues)[0], project.cues[0])
  for (const sourceAudio of [
    [{ at: 0, start: 2e6, end: 4e6 }],
    [{ at: 1e6, start: 0, end: 1e6 }],
    [...clip.sourceAudio!, { at: 900000, start: 0, end: 200000 }],
  ])
    assert.throws(
      () => validate({ ...project, clips: [{ ...clip, sourceAudio }] }),
      /INVALID_RANGE/,
    )
})

test('export replaces dialogue without doubling and realigns the SRT and audio at the join', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fc-dialogue-'))
  try {
    const src = join(dir, 'original.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=size=160x90:rate=30:duration=3,drawtext=text=%{n}:fontsize=20',
      '-f',
      'lavfi',
      '-i',
      'sine=f=400:d=2[a];sine=f=900:d=1[b];[a][b]concat=n=2:v=0:a=1',
      '-threads',
      '2',
      src,
    ])
    await render(src, dir, clip, project.cues, () => {}, dir)
    const srt = await readFile(join(dir, 'clip.srt'), 'utf8')
    assert.doesNotMatch(srt, /Displaced/)
    assert.match(srt, /00:00:00,000 --> 00:00:01,000\nNew voice/)
    assert.match(srt, /00:00:01,000 --> 00:00:01,500\nStory/)
    const pcm = execFileSync('ffmpeg', [
      '-v',
      'error',
      '-i',
      join(dir, 'clip.mp4'),
      '-ac',
      '1',
      '-ar',
      '8000',
      '-f',
      'f32le',
      '-',
    ])
    const samples = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4)
    function level(at: number, hz: number) {
      let x = 0,
        y = 0
      samples.slice(at * 8000, (at + 0.2) * 8000).forEach((v, i) => {
        x += v * Math.sin((i * hz * Math.PI) / 4000)
        y += v * Math.cos((i * hz * Math.PI) / 4000)
      })
      return Math.hypot(x, y)
    }
    for (const at of [0.15, 0.65, 1.15]) {
      assert.ok(level(at, at < 1 ? 900 : 400) > 30)
      assert.ok(level(at, at < 1 ? 400 : 900) < 3)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
