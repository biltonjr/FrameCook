import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { postChecksFor } from '../src/campaign.ts'
import {
  basePost,
  cleanPlatformOverrides,
  formatPlatformPost,
  tailorAllPosts,
  tailorClipPosts,
} from '../src/post.ts'
import { batch, postRules } from '../src/server/batch.ts'
import { Store } from '../src/server/store.ts'

test('tailors base publication copy for TikTok, Instagram Reels and YouTube Shorts', () => {
  const post = {
    title: 'Host explains the hidden margin rule',
    description: 'From the podcast Q&A @host',
    hashtags: '#finance #clips',
  }
  const all = tailorAllPosts(post)
  assert.equal(all.tiktok.mode, 'single')
  assert.equal(
    all.tiktok.body,
    'Host explains the hidden margin rule\nFrom the podcast Q&A @host\n\n#finance #clips',
  )
  assert.equal(all.tiktok.fileText, all.tiktok.body + '\n')
  assert.equal(all.tiktok.chars.bodyLimit, 4000)
  assert.equal(all.tiktok.hashtagCount, 2)
  assert.equal(all.tiktok.overFold, false)
  assert.deepEqual(all.tiktok.warnings, [])

  assert.equal(all.reels.mode, 'single')
  assert.equal(
    all.reels.body,
    'Host explains the hidden margin rule\n\nFrom the podcast Q&A @host\n\n#finance #clips',
  )
  assert.equal(all.reels.chars.bodyLimit, 2200)
  assert.deepEqual(all.reels.warnings, [])

  assert.equal(all.shorts.mode, 'split')
  assert.equal(all.shorts.title, 'Host explains the hidden margin rule')
  assert.equal(all.shorts.body, 'From the podcast Q&A @host\n\n#finance #clips')
  assert.equal(
    all.shorts.fileText,
    'Title:\nHost explains the hidden margin rule\n\nDescription:\nFrom the podcast Q&A @host\n\n#finance #clips\n',
  )
  assert.equal(all.shorts.chars.titleLimit, 100)
  assert.equal(all.shorts.chars.bodyLimit, 5000)
  assert.deepEqual(all.shorts.warnings, [])
})

test('flags platform length limits, opening fold and excess hashtags without mutating text', () => {
  const longTitle = 'A'.repeat(130)
  const manyTags = Array.from({ length: 16 }, (_, i) => `#tag${i + 1}`).join(' ')
  const post = {
    title: longTitle,
    description: 'B'.repeat(2150),
    hashtags: manyTags,
  }
  const shorts = formatPlatformPost(post, 'shorts')
  assert.equal(shorts.title, longTitle)
  assert(shorts.warnings.includes('TITLE_TOO_LONG'))
  assert(shorts.warnings.includes('TOO_MANY_HASHTAGS'))

  const reels = formatPlatformPost(post, 'reels')
  assert.equal(reels.overFold, true)
  assert(reels.warnings.includes('CAPTION_TOO_LONG'))
  assert(!reels.warnings.includes('TOO_MANY_HASHTAGS'))

  const tiktok = formatPlatformPost(post, 'tiktok')
  assert.equal(tiktok.overFold, true)
  assert(tiktok.warnings.includes('TOO_MANY_HASHTAGS'))
  assert(!tiktok.warnings.includes('CAPTION_TOO_LONG'))

  const tooManyReelsTags = formatPlatformPost(
    {
      title: 'Short',
      description: '',
      hashtags: Array.from({ length: 31 }, (_, i) => `#t${i}`).join(' '),
    },
    'reels',
  )
  assert(tooManyReelsTags.warnings.includes('TOO_MANY_HASHTAGS'))
})

test('applies sparse and explicit per-platform overrides and validates campaign rules per platform', () => {
  const longTitle =
    'Host explains the complete quarterly pricing framework for independent creators in depth right now!!'
  assert(longTitle.length < 105)
  const over100 = longTitle + ' extra context'
  assert(over100.length > 100)
  const post = {
    title: over100,
    description: 'From Interview @host',
    hashtags: '#demo #pricing',
    platforms: {
      shorts: { title: 'Host explains the quarterly pricing rule' },
      tiktok: { description: 'From Interview @host', hashtags: '#demo' },
    },
  }
  const all = tailorAllPosts(post)
  assert.equal(all.shorts.customized, true)
  assert.equal(all.shorts.title, 'Host explains the quarterly pricing rule')
  assert.equal(all.shorts.description, 'From Interview @host')
  assert.equal(all.shorts.hashtags, '#demo #pricing')
  assert.deepEqual(all.shorts.warnings, [])

  assert.equal(all.tiktok.customized, true)
  assert.equal(all.tiktok.title, over100)
  assert.equal(all.tiktok.hashtags, '#demo')
  assert.equal(all.reels.customized, false)

  const rules = {
    titlePrefix: 'Host',
    allowedVerbs: ['explains'],
    source: 'Interview',
    hashtags: ['#demo'],
    finalMention: '@host',
  }
  assert.deepEqual(postChecksFor(rules, all.shorts), [])
  assert.deepEqual(postChecksFor(rules, all.tiktok), [])

  const brokenShorts = formatPlatformPost(
    {
      ...post,
      platforms: { shorts: { title: 'Generic short title', hashtags: '' } },
    },
    'shorts',
  )
  assert.deepEqual(postChecksFor(rules, brokenShorts), [
    'POST_TITLE_PREFIX',
    'POST_TITLE_VERB',
    'POST_HASHTAGS',
  ])
  assert.equal(cleanPlatformOverrides({ shorts: {} }), undefined)
  assert.deepEqual(basePost({ title: 'Clip 1', hook: 'Hook line' }), {
    title: 'Clip 1',
    description: 'Hook line',
    hashtags: '',
  })
})

test('persists platform overrides in Store while preserving render reuse in batch()', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'fc-post-'))
  const store = new Store(join(temp, 'db.sqlite'))
  try {
    const clip = {
      title: 'Clip',
      start: 0,
      end: 1e6,
      hook: 'Hook',
      position: 20,
      x: 50,
      style: 'off' as const,
    }
    store.create({
      id: 'post-demo',
      version: 1,
      name: 'Demo',
      duration: 2e6,
      width: 320,
      height: 180,
      cues: [],
      clips: [clip],
    })
    const job = store.record({ ...store.enqueue('post-demo', 1, 0), status: 'done' })
    const updated = store.change('post-demo', {
      version: 1,
      clips: [
        {
          ...clip,
          post: {
            title: 'A'.repeat(115),
            description: 'Details',
            hashtags: '#clip',
            platforms: {
              shorts: { title: 'Short title for Shorts' },
            },
          },
        },
      ],
    })
    assert.equal(updated.clips[0].post?.platforms?.shorts?.title, 'Short title for Shorts')
    assert.equal(batch(store, 'post-demo').rows[0].job, job.id)
  } finally {
    store.db.close()
    await rm(temp, { recursive: true, force: true })
  }
})

test('strict title templates enforce position and placement on each platform independently', () => {
  const rules = postRules.parse({
    strictTitle: true,
    titlePrefix: 'Alex',
    allowedVerbs: ['enseña', 'habla de'],
    source: 'podcast Demo',
    finalMention: '@alex',
    hashtags: ['#demo'],
  })
  const post = {
    title: 'Alex critica a quien enseña marketing',
    description: 'en podcast Demo @alex',
    hashtags: '#demo',
  }
  const bad = ['POST_TITLE_VERB', 'POST_SOURCE', 'POST_FINAL_MENTION']
  assert.deepEqual(postChecksFor({ ...rules, strictTitle: false }, post), [])
  assert.deepEqual(postChecksFor(rules, post), bad)
  const title = 'Alex enseña marketing en podcast Demo @alex'
  const all = tailorClipPosts(
    { title, hook: '', post: { ...post, platforms: { shorts: { title } } } },
    rules,
  )
  assert.deepEqual(all.shorts.campaignChecks, [])
  assert.deepEqual(all.tiktok.campaignChecks, bad)
  assert.deepEqual(tailorClipPosts({ title, hook: '' }, rules).shorts.campaignChecks, [
    'POST_TITLE',
    'POST_HASHTAGS',
  ])
  assert.deepEqual(
    postChecksFor(rules, {
      ...post,
      title: 'Alex habla de marketing en podcast Demo @alex',
      description: 'More details',
    }),
    [],
  )
  assert.deepEqual(postChecksFor(rules, { ...post, title: title + ' hoy' }), ['POST_FINAL_MENTION'])
  assert.deepEqual(
    postChecksFor({ strictTitle: true, allowedVerbs: ['enseña'] }, { ...post, title: 'Enseñamos' }),
    ['POST_TITLE_VERB'],
  )
})
