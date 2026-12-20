import { spot } from '../src/spotting.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { review, story } from '../src/review.ts'
const clip = {
  title: 'Answer',
  start: 1.2e6,
  end: 2.9e6,
  x: 50,
  style: 'karaoke' as const,
  position: 20,
  hook: 'Why?',
}
test('surface context, split phrases and competing cuts without revising the source', () => {
  const p = {
    name: 'Test',
    id: 'source',
    version: 1,
    width: 1280,
    height: 720,
    duration: 4e6,
    clips: [clip, { ...clip, start: 2e6, end: 4e6 }],
    cues: ['Before', 'Opening', 'Closing', 'After'].map((text, i) => ({
      start: i * 1e6,
      end: (i + 1) * 1e6,
      text,
    })),
  }
  const evidence = review(p, 0)
  assert.deepEqual(evidence.flags, ['PARTIAL_FIRST_CUE', 'PARTIAL_LAST_CUE'])
  assert.equal(evidence.before[0].text, 'Before')
  assert.equal(evidence.after[0].text, 'After')
  assert.equal(evidence.related[0].overlap, 900000)
  assert.equal(evidence.related[0].repeatedHook, true)
  assert.throws(() => review(p, 3), /INVALID_CLIP/)
  const hidden = review({ ...p, clips: [clip, { ...clip, hookStyle: 'off' }] }, 1)
  assert.equal(hidden.hook, '')
  assert.equal(hidden.related[0].repeatedHook, false)
  assert.equal(p.cues[1].start, 1e6)
})

test('review reports timing provenance and rapid highlights on the clip clock', () => {
  const p = {
    id: 'test',
    name: 'Review',
    version: 2,
    width: 320,
    height: 180,
    duration: 4e6,
    clips: [{ ...clip, wordWindow: 2 as const }],
    cues: [
      { start: 1.2e6, end: 2.9e6, text: 'Wait a moment', wordStarts: [1.2e6, 2.35e6, 2.41e6] },
    ],
  }
  const evidence = review(p, 0)
  assert.equal(evidence.estimatedWordTiming, false)
  assert.equal(evidence.timing?.marked, 3)
  assert.deepEqual(
    evidence.timing?.checks.map((c) => [c.start, c.reason]),
    [
      [0, 'LONG_HIGHLIGHT'],
      [1150000, 'BRIEF_HIGHLIGHT'],
    ],
  )
  assert.equal(review({ ...p, clips: [{ ...clip, style: 'white' }] }, 0).timing, null)
})

test('review reports overlay declarations and invalidates stale hashes', () => {
  const first = '1'.repeat(64)
  const second = '2'.repeat(64)
  const campaign = {
    name: 'Fixed',
    briefDate: '2026-01-01',
    minSeconds: 1,
    maxSeconds: 5,
    requireTitle: true,
    requireCaptions: false,
    requireLogo: true,
    audio: 'optional' as const,
    mood: 'neutral' as const,
    notes: '',
  }
  const base = {
    id: 'test',
    name: 'Review',
    version: 1,
    width: 320,
    height: 180,
    duration: 4e6,
    cues: [{ start: 1.2e6, end: 2.9e6, text: 'Spoken line' }],
  }
  const verified = review(
    {
      ...base,
      campaign,
      clips: [
        {
          ...clip,
          hook: '',
          overlay: first,
          overlayDeclaration: { overlay: first, role: 'both' },
        },
      ],
    },
    0,
  )
  assert.deepEqual(verified.campaignChecks, [])
  assert.deepEqual(verified.overlay, { id: first, status: 'verified', role: 'both' })
  const stale = review(
    {
      ...base,
      campaign,
      clips: [
        {
          ...clip,
          hook: '',
          overlay: second,
          overlayDeclaration: { overlay: first, role: 'both' },
        },
      ],
    },
    0,
  )
  assert.ok(stale.flags.includes('OVERLAY_UNVERIFIED'))
  assert.deepEqual(stale.campaignChecks, ['TITLE', 'LOGO', 'OVERLAY_UNVERIFIED'])
  assert.deepEqual(stale.overlay, { id: second, status: 'stale', declaredFor: first })
})

test('review separates video checks from publication copy checks and flags clickable mentions', () => {
  const p = {
    id: 'test',
    name: 'Copy review',
    version: 1,
    width: 320,
    height: 180,
    duration: 4e6,
    cues: [{ start: 1.2e6, end: 2.9e6, text: 'Spoken line' }],
    campaign: {
      name: 'Series',
      briefDate: '2026-01-01',
      minSeconds: 1,
      maxSeconds: 5,
      requireTitle: true,
      requireCaptions: true,
      requireLogo: false,
      audio: 'optional' as const,
      mood: 'neutral' as const,
      notes: '',
      postRules: {
        titlePrefix: 'Speaker',
        allowedVerbs: ['shows'],
        finalMention: '@speaker',
      },
    },
    clips: [
      {
        ...clip,
        post: { title: 'Out of template title', description: '', hashtags: '' },
      },
    ],
  }
  const bad = review(p, 0)
  assert.deepEqual(bad.campaignChecks, [])
  assert.deepEqual(bad.postChecks, ['POST_TITLE_PREFIX', 'POST_TITLE_VERB', 'POST_FINAL_MENTION'])
  assert.deepEqual(bad.postManualChecks, ['VERIFY_MENTION_CLICKABLE'])
  const good = review(
    {
      ...p,
      clips: [
        {
          ...clip,
          post: { title: 'Speaker shows the setup', description: '', hashtags: '#demo @speaker' },
        },
      ],
    },
    0,
  )
  assert.deepEqual(good.campaignChecks, [])
  assert.deepEqual(good.postChecks, [])
  assert.deepEqual(good.postManualChecks, ['VERIFY_MENTION_CLICKABLE'])
  assert.equal(good.platformPosts.shorts.mode, 'split')
  assert.equal(good.platformPosts.shorts.title, 'Speaker shows the setup')
  assert.deepEqual(good.platformPosts.shorts.campaignChecks, [])
  assert.deepEqual(good.timingProvenance, { vtt: 0, aligned: 0, estimated: 1, manual: 0 })
  assert.equal(good.gaps.length, 0)
})

test('plan projects silent and spoken beats, layers and suppressed effects in cut order', () => {
  const p: import('../src/model.ts').Project = {
    id: 'demo',
    name: 'demo',
    version: 1,
    width: 320,
    height: 180,
    duration: 6e6,
    cues: [{ start: 0, end: 1e6, text: 'Done' }],
    clips: [
      {
        ...clip,
        start: 0,
        end: 6e6,
        position: 32,
        hookDuration: 1e6,
        segments: [
          { start: 4e6, end: 6e6 },
          { start: 0, end: 2e6 },
        ],
        direction: {
          intent: 'Show the score',
          check: 'Keep digits visible',
          steps: [
            {
              role: 'setup',
              visual: { at: 4.1e6, description: 'Score changes' },
              why: 'See the win',
            },
            { role: 'payoff', cue: 0, quote: 'Done', why: 'Hear the reaction' },
          ],
        },
        callouts: [
          { at: 4e6, duration: 1e6, style: 'alert', position: 'top', text: 'Score' },
          { at: 5e6, duration: 1e6, style: 'alert', position: 'top', text: 'Result' },
          { at: 0, duration: 1e6, style: 'lower', position: 'bottom', text: 'Speaker' },
        ],
        inserts: [
          { at: 0, asset: 'a'.repeat(64), duration: 1e6, offset: 0 },
          { at: 4e6, asset: 'b'.repeat(64), duration: 1e6, offset: 0, mode: 'card' },
        ],
        zoomBeats: [
          { at: 0, duration: 1e6, amount: 5 },
          { at: 5.8e6, duration: 1e6, amount: 4 },
        ],
      },
    ],
  }
  const { plan } = review(p, 0)
  assert.deepEqual(
    plan.beats.map((b) => [b.sourceUs, b.outputUs]),
    [
      [4.1e6, 100000],
      [0, 2e6],
    ],
  )
  assert.equal(plan.events.find((e) => e.kind === 'zoom')?.outputUs, 2e6)
  assert.ok(plan.warnings.some((w) => w.code === 'BUSY_FRAME' && w.outputUs === 0))
  assert.ok(plan.warnings.some((w) => w.code === 'COVERED_ZOOM' && w.outputUs === 2e6))
  assert.ok(plan.warnings.some((w) => w.code === 'INACTIVE_ZOOM' && w.outputUs === 1.8e6))
  assert.ok(plan.warnings.some((w) => w.layers.includes('captions') && w.outputUs === 2e6))
  assert.ok(!plan.warnings.some((w) => w.outputUs === 1e6))
})

function directedCut(): import('../src/model.ts').Project {
  return {
    name: 'Test',
    id: 'source',
    version: 1,
    width: 320,
    height: 180,
    duration: 8e6,
    cues: [{ start: 0, end: 4e6, text: 'Cuesta solo diez euros', wordStarts: [0, 1e6, 2e6, 3e6] }],
    clips: [
      {
        ...clip,
        start: 0,
        end: 8e6,
        segments: [
          { start: 6e6, end: 8e6 },
          { start: 0, end: 4e6, speed: 2 },
        ],
        direction: {
          intent: 'Let the viewer guess the price',
          check: 'Can they see the tag too early?',
          steps: [
            { role: 'setup', visual: { at: 6.5e6, description: 'Box' }, why: 'Identify the item' },
            { role: 'payoff', cue: 0, quote: 'solo diez euros', focus: 1, why: 'Reveal price' },
          ],
        },
      },
    ],
  }
}

test('locate read-ahead at the first visible caption, including retimed and reordered dialogue', () => {
  const p = directedCut()
  const c = p.clips[0]
  const result = story(review(p, 0))
  assert.equal(result.beats[1].outputUs, 3e6)
  assert.deepEqual(result.warnings, [
    { beatIndex: 1, code: 'CAPTION_READ_AHEAD', layers: ['payoff', 'captions'], outputUs: 2e6 },
  ])
  for (const wordWindow of [1, 2] as const) {
    c.wordWindow = wordWindow
    assert.deepEqual(story(review(p, 0)).warnings, [])
  }
  c.style = 'white'
  assert.deepEqual(story(review(p, 0)).warnings, result.warnings)
  c.style = 'off'
  assert.deepEqual(story(review(p, 0)).warnings, [])
  c.style = 'gold'
  c.direction!.steps[1].disabled = true
  assert.deepEqual(story(review(p, 0)).warnings, [])
})

test('warn on hidden visual evidence and dialogue replacements anywhere within a quote', () => {
  const p = directedCut()
  const c = p.clips[0]
  c.inserts = [{ at: 6e6, duration: 1e6, offset: 0, asset: 'a'.repeat(64) }]
  c.sourceAudio = [{ at: 2.5e6, start: 5e6, end: 5.25e6 }]
  assert.deepEqual(
    story(review(p, 0)).warnings.map((w) => [w.code, w.outputUs, w.beatIndex]),
    [
      ['COVERED_VISUAL_BEAT', 500000, 0],
      ['CHECK_QUOTE_AUDIO', 2.5e6, 1],
    ],
  )
  c.inserts[0].mode = 'card'
  c.sourceAudio[0].at = 2.25e6
  assert.deepEqual(
    story(review(p, 0)).warnings.map((w) => w.code),
    ['CAPTION_READ_AHEAD'],
  )
  c.inserts[0].mode = 'full'
  c.inserts[0].duration = 500000
  c.direction!.steps[1].quote = 'Not spoken'
  const result = story(review(p, 0))
  assert.equal(result.beats[1].issue, 'QUOTE_MISMATCH')
  assert.deepEqual(result.warnings, [])
})

test('review reports the actual accent spans on the playback clock', async () => {
  const { direct } = await import('../src/direction.ts')
  const { mixAccents, sampleRate } = await import('../src/sound.ts')
  const p = directedCut()
  const c = p.clips[0]
  c.hookSound = 'hit'
  c.hookSoundAt = 'open'
  c.hookLevel = -18
  c.segments![0].joinSound = 'air'
  c.direction!.steps[1].sound = 'riser'
  c.wordLevel = -23
  const pcm = mixAccents(direct(c, p.cues).edit, p.cues)
  const sounds = review(p, 0).plan.events.filter((e) => e.kind === 'sound')
  assert.deepEqual(
    sounds.map((e) => [e.origin, e.effect, 'peakDb' in e && e.peakDb, e.outputUs, e.endUs]),
    [
      ['hook', 'hit', -18, 0, 380000],
      ['join', 'air', -18, 1900000, 2100000],
      ['focus', 'riser', -23, 2520000, 3070000],
    ],
  )
  assert.deepEqual(
    sounds.map((e) => [e.outputUs, e.endUs]),
    pcm.map((e) => [e.offset, e.offset + e.samples.length].map((n) => (n * 1e6) / sampleRate)),
  )
  c.direction!.steps[1].disabled = true
  assert.equal(review(p, 0).plan.events.filter((e) => e.kind === 'sound').length, 2)
})

test('the scheduled sound stops at the end of the cut', () => {
  const p = directedCut()
  p.clips = [{ ...clip, start: 0, end: 500000, hookSound: 'boom', hookSoundAt: 'open' }]
  assert.equal(review(p, 0).plan.events.find((e) => e.kind === 'sound')?.endUs, 500000)
})

test('spot a tail inside a retimed quote even when the focus itself is clear', () => {
  const p = directedCut()
  const c = p.clips[0]
  c.segments![0].joinTransition = 'zoom'
  c.segments![0].joinSound = 'air'
  c.audioClips = [
    { id: 'early', asset: 'a'.repeat(64), at: 2e6, offset: 0, duration: 500000 },
    {
      id: 'tail',
      asset: 'b'.repeat(64),
      at: 900000,
      anchor: 'source',
      offset: 0,
      duration: 550000,
      gain: -14,
    },
  ]
  c.music = {
    enabled: true,
    track: 'test',
    start: 1e6,
    end: 3.5e6,
    gain: 0,
    duck: 6,
    fadeIn: 0,
    fadeOut: 0,
  }
  const sheet = spot(p, 0)
  assert.deepEqual(sheet.joins[0].picture, ['hook:classic', 'join:zoom'])
  assert.deepEqual(sheet.joins[0].soundIndices, [0, 1])
  assert.deepEqual(
    sheet.sounds.map((s) => s.overlaps),
    [[], [0], [1]],
  )
  assert.equal(sheet.sounds[2].outputUs, 2450000)
  assert.ok('gainDb' in sheet.sounds[2] && sheet.sounds[2].gainDb === -14)
  const payoff = sheet.beats[1]
  assert.deepEqual(payoff.soundIndices, [])
  assert.deepEqual(payoff.quoteSpan, { outputStart: 2500000, outputEnd: 4e6, soundIndices: [2] })
  assert.deepEqual(payoff.bed, { trackUs: 1.5e6, gain: 10 ** (-6 / 20) })
  c.direction!.steps[0].disabled = true
  p.cues = []
  const unknown = spot(p, 0)
  assert.equal(unknown.joins[0].bed?.gain, null)
  assert.ok(unknown.beats[1].issue)
  assert.ok(unknown.beats.every((b) => b.soundIndices === undefined))
})

test('caption checks measure what the renderer shows on the output clock', () => {
  const base = {
    ...clip,
    start: 0,
    end: 4e6,
    wordWindow: 2 as const,
    captionTheme: 'highlight' as const,
  }
  const p = {
    id: 'test',
    name: 'Demo',
    version: 1,
    width: 320,
    height: 180,
    duration: 4e6,
    cues: [
      { start: 0, end: 2e6, text: 'One two three four five' },
      { start: 2e6, end: 4e6, text: 'They never expected to find an answer' },
    ],
  }
  const check = (c: import('../src/model.ts').Edit) => review({ ...p, clips: [c] }, 0).captionCheck
  const staticReport = check({ ...base, style: 'white' })!
  assert.equal(staticReport.maxVisibleWords, 7)
  assert.equal(staticReport.activeBackground, false)
  assert.deepEqual(
    staticReport.warnings.map((w) => [w.code, w.start, w.count]),
    [
      ['CAPTION_WINDOW_IGNORED', 2e6, 2],
      ['INACTIVE_HIGHLIGHT', 2e6, 2],
      ['DENSE_CAPTION', 2e6, 2],
    ],
  )
  const dynamic = check(base)!
  assert.equal(dynamic.maxVisibleWords, 2)
  assert.equal(dynamic.activeBackground, true)
  assert.deepEqual(
    dynamic.warnings.map((w) => w.code),
    ['ESTIMATED_ONSETS'],
  )
  assert.equal(check({ ...base, style: 'off' }), null)
  const sped = check({ ...base, segments: [{ start: 2e6, end: 4e6, speed: 2 }] })!
  assert.equal(sped.warnings.find((w) => w.code === 'FAST_CAPTION')?.end, 1e6)
})
