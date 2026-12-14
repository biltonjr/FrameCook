import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { buildInsights, type OutcomeRecord } from '../src/insights.ts'
import type { Edit, Project } from '../src/model.ts'
import type { Outcome } from '../src/outcomes.ts'
import { libraryInsights } from '../src/server/insights.ts'
import { Store } from '../src/server/store.ts'

function mkOutcome(partial: Partial<Outcome> & Pick<Outcome, 'id' | 'project'>): Outcome {
  return {
    version: 1,
    clip: 0,
    url: '',
    campaign: 'Demo Campaign',
    platform: 'tiktok',
    publishedDate: '2026-12-10',
    approval: 'approved',
    approvalSource: 'mcp',
    rejectionReason: '',
    views24h: null,
    views72h: null,
    retentionPct: null,
    notes: '',
    recordedAt: '2026-12-14T12:00:00.000Z',
    ...partial,
  }
}

test('buildInsights handles empty libraries, preserves missing fields and flags sparse samples', () => {
  const empty = buildInsights([])
  assert.equal(empty.empty, true)
  assert.equal(empty.overall.totalOutcomes, 0)
  assert.equal(empty.overall.sparse, true)
  assert.deepEqual(empty.hypotheses, [])
  assert.ok(empty.guardrails.includes('HYPOTHESES_NOT_RULES'))

  // Two viral outliers must still stay sparse (n < 3) with null medians and zero audience hypotheses.
  const sparseRecords: OutcomeRecord[] = [
    {
      outcome: mkOutcome({
        id: 'o1',
        project: 'p1',
        niche: 'gaming',
        views24h: 500_000,
        views72h: 900_000,
        retentionPct: 92,
      }),
    },
    {
      outcome: mkOutcome({
        id: 'o2',
        project: 'p2',
        approval: 'rejected',
        rejectionReason: 'Missing brand mark',
        // Missing creator, niche, retention and views must stay null / counted as missing.
      }),
    },
  ]
  const rep = buildInsights(sparseRecords)
  assert.equal(rep.empty, false)
  assert.equal(rep.overall.projectsWithOutcomes, 2)
  assert.equal(rep.overall.sparse, true)
  assert.equal(rep.overall.sparseAudience, true)
  assert.equal(rep.overall.audience.medians.views24h, null)
  assert.equal(rep.overall.audience.medians.retentionPct, null)
  assert.equal(rep.overall.audience.withRetention, 1)
  assert.equal(rep.overall.audience.missingRetention, 1)
  assert.equal(rep.overall.missingFields.creator, 2)
  assert.equal(rep.overall.missingFields.niche, 1)
  assert.equal(rep.overall.review.approved, 1)
  assert.equal(rep.overall.review.rejected, 1)
  assert.equal(rep.overall.review.approvalRatePct, 50)
  assert.equal(rep.hypotheses.length, 0)
  assert.ok(rep.byNiche.some((b) => b.key === 'unclassified' && b.review.total === 1))
  assert.ok(rep.byCreator.some((b) => b.key === 'unassigned' && b.review.total === 2))
})

test('libraryInsights connects creator, niche, platform, revision and auto-detected A/B variables across projects', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-insights-'))
  try {
    const store = new Store(join(dir, 'library.db'))
    const baseClip: Edit = {
      title: 'Base hook',
      start: 0,
      end: 10_000_000,
      x: 50,
      style: 'karaoke',
      position: 22,
      hook: 'Why did it fail?',
      graphics: { template: 'marker', color: '#ffd364', pace: 1, matchCaptions: true },
    }
    const headlineClip: Edit = {
      ...baseClip,
      title: 'Headline variant',
      graphics: {
        template: 'headline',
        color: '#ff5c5c',
        pace: 1.1,
        matchCaptions: true,
        badge: 'TIBET · 4600M',
      },
    }
    const gamingBase: Edit = {
      title: 'Clutch clip',
      start: 0,
      end: 8_000_000,
      x: 50,
      layout: 'split',
      splitX: 50,
      splitRatio: 32,
      style: 'karaoke',
      position: 22,
      hook: 'Wait for the counter',
      graphics: { template: 'kinetic', color: '#ffd364', pace: 1.3, matchCaptions: true },
    }
    const gamingHookB: Edit = {
      ...gamingBase,
      title: 'Clutch clip B',
      hook: 'Watch the last second',
    }

    const pVlog: Project = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      version: 1,
      name: 'Vlog episode 1',
      duration: 20_000_000,
      width: 1920,
      height: 1080,
      cues: [],
      clips: [baseClip, headlineClip],
    }
    const pGame: Project = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      version: 1,
      name: 'Gaming stream 1',
      duration: 20_000_000,
      width: 1920,
      height: 1080,
      cues: [],
      clips: [gamingBase, gamingHookB],
    }
    store.create(pVlog)
    store.create(pGame)

    // Pair 1 (Vlog · TikTok): auto-detected single-variable `hook` pair via diffVariants
    store.saveOutcome(pVlog.id, {
      version: 1,
      clip: 0,
      campaign: 'Vlog Camp',
      creator: 'Alex Rivera',
      niche: 'vlog',
      platform: 'tiktok',
      publishedDate: '2026-12-01',
      approval: 'approved',
      approvalSource: 'mcp',
      variantLabel: 'marker',
      views24h: 1200,
      views72h: 2400,
      retentionPct: 44,
    })
    store.saveOutcome(pVlog.id, {
      version: 1,
      clip: 1,
      campaign: 'Vlog Camp',
      creator: 'Alex Rivera',
      niche: 'vlog',
      platform: 'tiktok',
      publishedDate: '2026-12-02',
      approval: 'approved',
      approvalSource: 'mcp',
      variantLabel: 'headline + badge',
      views24h: 3400,
      views72h: 7200,
      retentionPct: 62,
    })
    // 3rd Vlog TikTok post (makes vlog + tiktok non-sparse with 3 retention records)
    store.saveOutcome(pVlog.id, {
      version: 1,
      clip: 1,
      campaign: 'Vlog Camp',
      creator: 'alex rivera', // tests case-insensitive creator normalization
      niche: 'vlog',
      platform: 'tiktok',
      publishedDate: '2026-12-03',
      approval: 'approved',
      approvalSource: 'manual',
      views24h: 2800,
      views72h: 5500,
      retentionPct: 58,
    })

    // Pair 2 (Gaming · Shorts): auto-detected single-variable `hook` pair + 2 compliance rejections
    store.saveOutcome(pGame.id, {
      version: 1,
      clip: 0,
      campaign: 'Gaming Camp',
      creator: 'Nova Plays',
      niche: 'gaming',
      platform: 'shorts',
      publishedDate: '2026-12-04',
      approval: 'approved',
      approvalSource: 'mcp',
      views24h: 1500,
      views72h: 2500,
      retentionPct: 38,
    })
    store.saveOutcome(pGame.id, {
      version: 1,
      clip: 1,
      campaign: 'Gaming Camp',
      creator: 'Nova Plays',
      niche: 'gaming',
      platform: 'shorts',
      publishedDate: '2026-12-05',
      approval: 'approved',
      approvalSource: 'mcp',
      views24h: 2900,
      views72h: 5000,
      retentionPct: 51,
    })
    // Two rejected gaming submissions with NO audience metrics (never published)
    store.saveOutcome(pGame.id, {
      version: 1,
      clip: 0,
      campaign: 'Gaming Camp',
      creator: 'Nova Plays',
      niche: 'gaming',
      platform: 'shorts',
      publishedDate: '2026-12-06',
      approval: 'rejected',
      approvalSource: 'mcp',
      rejectionReason: 'Logo missing from top corner',
    })
    store.saveOutcome(pGame.id, {
      version: 1,
      clip: 1,
      campaign: 'Gaming Camp',
      creator: 'Nova Plays',
      niche: 'gaming',
      platform: 'shorts',
      publishedDate: '2026-12-07',
      approval: 'rejected',
      approvalSource: 'mcp',
      rejectionReason: 'logo missing from top corner',
    })

    const report = libraryInsights(store)
    assert.equal(report.empty, false)
    assert.equal(report.overall.projectsWithOutcomes, 2)
    assert.equal(report.overall.totalOutcomes, 7)
    assert.equal(report.overall.sparse, false)

    // Review decisions vs audience metrics stay strictly separated
    assert.equal(report.overall.review.approved, 5)
    assert.equal(report.overall.review.rejected, 2)
    assert.equal(report.overall.audience.withRetention, 5)
    assert.equal(report.overall.audience.missingRetention, 2)
    assert.equal(report.overall.audience.medians.retentionPct, 51)

    // Creators merged case-insensitively without losing display name
    assert.equal(report.byCreator.length, 2)
    const alex = report.byCreator.find((c) => c.key === 'alex rivera')!
    assert.equal(alex.review.total, 3)
    assert.equal(alex.audience.medians.retentionPct, 58)

    // Gaming has 4 outcomes total, but ONLY 2 with retention -> audience median MUST remain null!
    const gaming = report.byNiche.find((n) => n.key === 'gaming')!
    assert.equal(gaming.review.total, 4)
    assert.equal(gaming.review.rejected, 2)
    assert.equal(gaming.audience.withRetention, 2)
    assert.equal(gaming.audience.medians.retentionPct, null)
    assert.equal(gaming.sparseAudience, true)

    // Revision snapshot captures exact hook templates from stored project revisions
    assert.ok(report.byHookTemplate.some((h) => h.key === 'headline' && h.review.total === 2))
    assert.ok(report.byHookTemplate.some((h) => h.key === 'kinetic' && h.review.total === 4))

    // Controlled single-variable A/B pairs auto-detected across both projects without double-counting reposts
    const completeHookPairs = report.controlledPairs.filter(
      (p) => p.variable === 'hook' && !p.incomplete,
    )
    assert.equal(completeHookPairs.length, 2)
    assert.ok(completeHookPairs.some((p) => p.retentionDeltaPp === 18))
    assert.ok(completeHookPairs.some((p) => p.retentionDeltaPp === 13))

    // Supported non-sparse hypotheses emitted with creative guardrail
    assert.ok(
      report.hypotheses.some((h) => h.kind === 'review_risk' && h.scope.campaign === 'Gaming Camp'),
    )
    assert.ok(
      report.hypotheses.some((h) => h.kind === 'audience_signal' && h.scope.niche === 'vlog'),
    )
    assert.ok(report.hypotheses.some((h) => h.kind === 'ab_signal' && h.scope.variable === 'hook'))
    // Gaming audience must NOT emit an audience_signal hypothesis (only 2 retention points!)
    assert.equal(
      report.hypotheses.some((h) => h.kind === 'audience_signal' && h.scope.niche === 'gaming'),
      false,
    )
    assert.ok(report.hypotheses.every((h) => h.creativeNote === 'HYPOTHESIS_ONLY_EXPLORE_FREELY'))

    // Filtering narrows cleanly without losing A/B detection
    const vlogOnly = libraryInsights(store, { niche: 'vlog', platform: 'tiktok' })
    assert.equal(vlogOnly.overall.totalOutcomes, 3)
    assert.equal(vlogOnly.overall.projectsWithOutcomes, 1)
    assert.equal(vlogOnly.byNiche.length, 1)
    assert.equal(vlogOnly.byNiche[0].key, 'vlog')

    store.db.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
