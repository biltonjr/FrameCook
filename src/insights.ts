import { diffVariants } from './compare.ts'
import { hookSpans } from './hooks.ts'
import { hasVisibleLayers } from './layers.ts'
import type { Edit } from './model.ts'
import type { Outcome, OutcomeNiche, OutcomePlatform, OutcomeTestedVariable } from './outcomes.ts'
import { hasSpeedChanges } from './segments.ts'

export const minSampleSize = 3
export const minControlledPairs = 2

export interface OutcomeRecord {
  outcome: Outcome
  projectName?: string
  clip?: Edit
}

export interface InsightsFilter {
  creator?: string
  niche?: OutcomeNiche
  platform?: OutcomePlatform
  campaign?: string
  testedVariable?: OutcomeTestedVariable
}

export interface ReviewStats {
  total: number
  approved: number
  rejected: number
  pending: number
  decided: number
  approvalRatePct: number | null
  byApprovalSource: { mcp: number; manual: number }
  topRejectionReasons: { reason: string; count: number }[]
}

export interface AudienceStats {
  withViews24h: number
  withViews72h: number
  withRetention: number
  missingViews24h: number
  missingViews72h: number
  missingRetention: number
  medians: {
    views24h: number | null
    views72h: number | null
    retentionPct: number | null
  }
}

export interface BucketStats {
  key: string
  label: string
  sparse: boolean
  sparseAudience: boolean
  review: ReviewStats
  audience: AudienceStats
}

export interface PairSide {
  id: string
  version: number
  clip: number
  label: string
  approval: Outcome['approval']
  views24h: number | null
  views72h: number | null
  retentionPct: number | null
}

export interface ControlledPair {
  project: string
  platform: OutcomePlatform
  variable: OutcomeTestedVariable
  detection: 'diff' | 'experiment'
  experimentId?: string
  a: PairSide
  b: PairSide
  retentionDeltaPp: number | null
  views72hRatio: number | null
  incomplete: boolean
}

export interface Hypothesis {
  kind: 'review_risk' | 'audience_signal' | 'ab_signal'
  scope: {
    creator?: string
    niche?: string
    platform?: string
    campaign?: string
    variable?: string
  }
  statement: string
  support: {
    sampleSize: number
    metricCount: number
    sparse: false
  }
  creativeNote: 'HYPOTHESIS_ONLY_EXPLORE_FREELY'
}

export interface EnrichedOutcome {
  outcome: Outcome
  projectName?: string
  clip?: Edit
  hookTemplate: string | null
  hasBadge: boolean | null
  hasLayers: boolean | null
  hasSpeed: boolean | null
  resolvedVariable: OutcomeTestedVariable | null
}

function median(values: number[]): number | null {
  if (values.length < minSampleSize) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const val = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return Math.round(val * 100) / 100
}

function normKey(s: string) {
  return s.normalize('NFC').trim().toLowerCase()
}

function summarizeReview(items: Outcome[]): ReviewStats {
  const approved = items.filter((i) => i.approval === 'approved').length
  const rejected = items.filter((i) => i.approval === 'rejected').length
  const pending = items.filter((i) => i.approval === 'pending').length
  const decided = approved + rejected
  const reasonMap = new Map<string, { label: string; count: number }>()
  for (const item of items) {
    if (item.approval !== 'rejected') continue
    const clean = item.rejectionReason.trim()
    if (!clean) continue
    const k = normKey(clean)
    const prev = reasonMap.get(k)
    if (prev) prev.count++
    else reasonMap.set(k, { label: clean, count: 1 })
  }
  const topRejectionReasons = [...reasonMap.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 5)
    .map(({ label, count }) => ({ reason: label, count }))
  return {
    total: items.length,
    approved,
    rejected,
    pending,
    decided,
    approvalRatePct: decided > 0 ? Math.round((approved / decided) * 1000) / 10 : null,
    byApprovalSource: {
      mcp: items.filter((i) => i.approvalSource === 'mcp').length,
      manual: items.filter((i) => i.approvalSource === 'manual').length,
    },
    topRejectionReasons,
  }
}

function summarizeAudience(items: Outcome[]): AudienceStats {
  const v24 = items.flatMap((i) => (typeof i.views24h === 'number' ? [i.views24h] : []))
  const v72 = items.flatMap((i) => (typeof i.views72h === 'number' ? [i.views72h] : []))
  const ret = items.flatMap((i) => (typeof i.retentionPct === 'number' ? [i.retentionPct] : []))
  return {
    withViews24h: v24.length,
    withViews72h: v72.length,
    withRetention: ret.length,
    missingViews24h: items.length - v24.length,
    missingViews72h: items.length - v72.length,
    missingRetention: items.length - ret.length,
    medians: {
      views24h: median(v24),
      views72h: median(v72),
      retentionPct: median(ret),
    },
  }
}

function makeBucket(key: string, label: string, items: Outcome[]): BucketStats {
  const review = summarizeReview(items)
  const audience = summarizeAudience(items)
  return {
    key,
    label,
    sparse: items.length < minSampleSize,
    sparseAudience:
      audience.withRetention < minSampleSize &&
      audience.withViews72h < minSampleSize &&
      audience.withViews24h < minSampleSize,
    review,
    audience,
  }
}

function groupBy(
  rows: EnrichedOutcome[],
  pick: (r: EnrichedOutcome) => { key: string; label: string },
): BucketStats[] {
  const map = new Map<string, { label: string; items: Outcome[] }>()
  for (const row of rows) {
    const { key, label } = pick(row)
    const entry = map.get(key)
    if (entry) entry.items.push(row.outcome)
    else map.set(key, { label, items: [row.outcome] })
  }
  return [...map.entries()]
    .map(([key, { label, items }]) => makeBucket(key, label, items))
    .sort((a, b) => b.review.total - a.review.total || a.label.localeCompare(b.label))
}

function clipHookTemplate(clip: Edit | undefined): string | null {
  if (!clip) return null
  if (!hookSpans(clip).length) return 'none'
  return clip.graphics?.template ?? clip.hookStyle ?? 'classic'
}

function sideSummary(row: EnrichedOutcome): PairSide {
  const o = row.outcome
  return {
    id: o.id,
    version: o.version,
    clip: o.clip,
    label: o.variantLabel ?? row.clip?.title ?? `v${o.version}#${o.clip + 1}`,
    approval: o.approval,
    views24h: typeof o.views24h === 'number' ? o.views24h : null,
    views72h: typeof o.views72h === 'number' ? o.views72h : null,
    retentionPct: typeof o.retentionPct === 'number' ? o.retentionPct : null,
  }
}

function detectControlledPairs(rows: EnrichedOutcome[]): ControlledPair[] {
  const byLogicalPair = new Map<string, ControlledPair>()

  // Compare outcomes chronologically (oldest first) so A is baseline and B is challenger.
  const ordered = [...rows].reverse()
  for (let i = 0; i < ordered.length; i++) {
    for (let j = i + 1; j < ordered.length; j++) {
      const ra = ordered[i]
      const rb = ordered[j]
      const oa = ra.outcome
      const ob = rb.outcome
      if (oa.project !== ob.project || oa.platform !== ob.platform) continue
      if (oa.version === ob.version && oa.clip === ob.clip) continue

      let variable: OutcomeTestedVariable | null = null
      let detection: 'diff' | 'experiment' | null = null
      if (ra.clip && rb.clip) {
        const diff = diffVariants(ra.clip, rb.clip)
        if (diff.samePassage && diff.singleVariable) {
          variable = diff.changedVariables[0]
          detection = 'diff'
        }
      }
      if (!variable && oa.experimentId && oa.experimentId === ob.experimentId) {
        const explicit =
          ob.testedVariable && ob.testedVariable !== 'none'
            ? ob.testedVariable
            : oa.testedVariable && oa.testedVariable !== 'none'
              ? oa.testedVariable
              : 'multiple'
        variable = explicit
        detection = 'experiment'
      }
      if (!variable || !detection) continue

      // Fill resolvedVariable when the user did not supply an explicit variable tag.
      if (!ra.resolvedVariable) ra.resolvedVariable = variable
      if (!rb.resolvedVariable) rb.resolvedVariable = variable

      const sideAKey = `${oa.version}:${oa.clip}`
      const sideBKey = `${ob.version}:${ob.clip}`
      const canonicalSides =
        sideAKey < sideBKey ? `${sideAKey}|${sideBKey}` : `${sideBKey}|${sideAKey}`
      const logicalKey = `${oa.project}:${oa.platform}:${canonicalSides}`

      const a = sideSummary(ra)
      const b = sideSummary(rb)
      const retentionDeltaPp =
        a.retentionPct !== null && b.retentionPct !== null
          ? Math.round((b.retentionPct - a.retentionPct) * 100) / 100
          : null
      const views72hRatio =
        a.views72h !== null && b.views72h !== null && a.views72h > 0
          ? Math.round((b.views72h / a.views72h) * 100) / 100
          : null
      const candidate: ControlledPair = {
        project: oa.project,
        platform: oa.platform,
        variable,
        detection,
        ...(oa.experimentId && oa.experimentId === ob.experimentId
          ? { experimentId: oa.experimentId }
          : {}),
        a,
        b,
        retentionDeltaPp,
        views72hRatio,
        incomplete: retentionDeltaPp === null && views72hRatio === null,
      }
      // Avoid double-counting repeated logs of the same (project, platform, clip A vs clip B) test.
      // Prefer a pair with retention data over an incomplete pair.
      const prev = byLogicalPair.get(logicalKey)
      if (
        !prev ||
        (prev.retentionDeltaPp === null && candidate.retentionDeltaPp !== null) ||
        (prev.incomplete && !candidate.incomplete)
      ) {
        byLogicalPair.set(logicalKey, candidate)
      }
    }
  }
  return [...byLogicalPair.values()]
}

function buildHypotheses(
  rows: EnrichedOutcome[],
  byNiche: BucketStats[],
  byPlatform: BucketStats[],
  controlledPairs: ControlledPair[],
): Hypothesis[] {
  const out: Hypothesis[] = []

  // 1. Campaign compliance memory: flag recurring rejection reasons (>=2 occurrences) per campaign.
  const byCampaign = groupBy(rows, (r) => ({
    key: normKey(r.outcome.campaign),
    label: r.outcome.campaign.trim(),
  }))
  for (const b of byCampaign) {
    const top = b.review.topRejectionReasons[0]
    if (top && top.count >= 2) {
      out.push({
        kind: 'review_risk',
        scope: { campaign: b.label },
        statement: `In "${b.label}", ${top.count} of ${b.review.rejected} rejections cited "${top.reason}". Check brief requirements and safe-area sheets before delivery; this tracks compliance only, not viewer retention.`,
        support: { sampleSize: b.review.total, metricCount: b.review.decided, sparse: false },
        creativeNote: 'HYPOTHESIS_ONLY_EXPLORE_FREELY',
      })
    }
  }

  // 2. Non-sparse audience baselines per niche (requires >=3 retention observations).
  for (const b of byNiche) {
    if (b.key === 'unclassified' || b.audience.withRetention < minSampleSize) continue
    out.push({
      kind: 'audience_signal',
      scope: { niche: b.key },
      statement: `Observed median retention for "${b.label}" is ${b.audience.medians.retentionPct}% across ${b.audience.withRetention} posts with retention logged (${b.audience.missingRetention} missing). Treat as a baseline hypothesis, not a style lock.`,
      support: {
        sampleSize: b.review.total,
        metricCount: b.audience.withRetention,
        sparse: false,
      },
      creativeNote: 'HYPOTHESIS_ONLY_EXPLORE_FREELY',
    })
  }

  // 3. Non-sparse platform retention baselines (when multiple platforms have >=3 retention records).
  const solidPlatforms = byPlatform.filter((b) => b.audience.withRetention >= minSampleSize)
  if (solidPlatforms.length >= 2) {
    const sorted = [...solidPlatforms].sort(
      (a, b) => (b.audience.medians.retentionPct ?? 0) - (a.audience.medians.retentionPct ?? 0),
    )
    const high = sorted[0]
    const low = sorted.at(-1)!
    const gap =
      Math.round(
        ((high.audience.medians.retentionPct ?? 0) - (low.audience.medians.retentionPct ?? 0)) * 10,
      ) / 10
    if (gap >= 5) {
      out.push({
        kind: 'audience_signal',
        scope: { platform: high.key },
        statement: `Median retention on ${high.label} (${high.audience.medians.retentionPct}%, n=${high.audience.withRetention}) currently leads ${low.label} (${low.audience.medians.retentionPct}%, n=${low.audience.withRetention}) by ${gap} pp. Test platform-native pacing rather than assuming cross-platform transfer.`,
        support: {
          sampleSize: high.review.total + low.review.total,
          metricCount: high.audience.withRetention + low.audience.withRetention,
          sparse: false,
        },
        creativeNote: 'HYPOTHESIS_ONLY_EXPLORE_FREELY',
      })
    }
  }

  // 4. Controlled A/B variable signals (>=2 complete retention pairs for the same variable).
  const pairsByVar = new Map<string, ControlledPair[]>()
  for (const p of controlledPairs) {
    if (p.retentionDeltaPp === null) continue
    pairsByVar.set(p.variable, [...(pairsByVar.get(p.variable) ?? []), p])
  }
  for (const [variable, list] of pairsByVar.entries()) {
    if (list.length < minControlledPairs) continue
    const absDeltas = list.map((p) => Math.abs(p.retentionDeltaPp!)).sort((a, b) => a - b)
    const medAbs = absDeltas[Math.floor(absDeltas.length / 2)]
    if (medAbs < 3) continue
    out.push({
      kind: 'ab_signal',
      scope: { variable },
      statement: `Across ${list.length} controlled "${variable}" A/B pairs with retention logged, challenger vs baseline shifted retention by a median magnitude of ${medAbs} pp. Worth continuing focused single-variable tests while keeping creative exploration open.`,
      support: {
        sampleSize: list.length * 2,
        metricCount: list.length,
        sparse: false,
      },
      creativeNote: 'HYPOTHESIS_ONLY_EXPLORE_FREELY',
    })
  }

  return out
}

export function buildInsights(records: OutcomeRecord[], filter: InsightsFilter = {}) {
  const enriched: EnrichedOutcome[] = records.map(({ outcome, projectName, clip }) => ({
    outcome,
    projectName,
    clip,
    hookTemplate: clipHookTemplate(clip),
    hasBadge: clip ? !!clip.graphics?.badge : null,
    hasLayers: clip ? hasVisibleLayers(clip) : null,
    hasSpeed: clip ? hasSpeedChanges(clip) : null,
    resolvedVariable: outcome.testedVariable ?? null,
  }))

  // Detect A/B pairs across all records first so auto-detected variables participate in filtering.
  const allPairs = detectControlledPairs(enriched)

  const filtered = enriched.filter((r) => {
    const o = r.outcome
    if (filter.platform && o.platform !== filter.platform) return false
    if (filter.niche && o.niche !== filter.niche) return false
    if (filter.creator && normKey(o.creator ?? '') !== normKey(filter.creator)) return false
    if (filter.campaign && normKey(o.campaign) !== normKey(filter.campaign)) return false
    if (filter.testedVariable && r.resolvedVariable !== filter.testedVariable) return false
    return true
  })

  const filteredIds = new Set(filtered.map((r) => r.outcome.id))
  const controlledPairs = allPairs.filter((p) => filteredIds.has(p.a.id) && filteredIds.has(p.b.id))

  const items = filtered.map((r) => r.outcome)
  const overallReview = summarizeReview(items)
  const overallAudience = summarizeAudience(items)
  const projectsWithOutcomes = new Set(items.map((o) => o.project)).size

  const byPlatform = groupBy(filtered, (r) => ({
    key: r.outcome.platform,
    label: r.outcome.platform,
  }))
  const byNiche = groupBy(filtered, (r) => ({
    key: r.outcome.niche ?? 'unclassified',
    label: r.outcome.niche ?? 'unclassified',
  }))
  const byCreator = groupBy(filtered, (r) =>
    r.outcome.creator
      ? { key: normKey(r.outcome.creator), label: r.outcome.creator.trim() }
      : { key: 'unassigned', label: 'unassigned' },
  )
  const byTestedVariable = groupBy(filtered, (r) => ({
    key: r.resolvedVariable ?? 'untagged',
    label: r.resolvedVariable ?? 'untagged',
  }))
  const byHookTemplate = groupBy(filtered, (r) => ({
    key: r.hookTemplate ?? 'unknown',
    label: r.hookTemplate ?? 'unknown',
  }))

  const hypotheses = buildHypotheses(filtered, byNiche, byPlatform, controlledPairs)

  return {
    empty: items.length === 0,
    minSampleSize,
    filters: filter,
    guardrails: [
      'HYPOTHESES_NOT_RULES',
      'SEPARATE_CAMPAIGN_REVIEW_FROM_RETENTION',
      'PRESERVE_MISSING_DATA',
      'FLAG_SPARSE_SAMPLES',
    ] as const,
    overall: {
      projectsWithOutcomes,
      totalOutcomes: items.length,
      sparse: items.length < minSampleSize,
      sparseAudience:
        overallAudience.withRetention < minSampleSize &&
        overallAudience.withViews72h < minSampleSize &&
        overallAudience.withViews24h < minSampleSize,
      review: overallReview,
      audience: overallAudience,
      missingFields: {
        creator: items.filter((o) => !o.creator).length,
        niche: items.filter((o) => !o.niche).length,
        testedVariable: filtered.filter((r) => !r.resolvedVariable || r.resolvedVariable === 'none')
          .length,
        views24h: overallAudience.missingViews24h,
        views72h: overallAudience.missingViews72h,
        retentionPct: overallAudience.missingRetention,
      },
    },
    byPlatform,
    byNiche,
    byCreator,
    byTestedVariable,
    byHookTemplate,
    controlledPairs,
    hypotheses,
  }
}

export type InsightsReport = ReturnType<typeof buildInsights>
