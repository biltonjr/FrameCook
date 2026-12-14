import { z } from 'zod'

export const outcomePlatforms = ['tiktok', 'reels', 'shorts', 'youtube', 'other'] as const
export type OutcomePlatform = (typeof outcomePlatforms)[number]

export const outcomeNiches = [
  'gaming',
  'vlog',
  'podcast',
  'education',
  'finance',
  'comedy',
  'sports',
  'other',
] as const
export type OutcomeNiche = (typeof outcomeNiches)[number]

export const outcomeTestedVariables = [
  'none',
  'hook',
  'framing',
  'music',
  'captions',
  'audio',
  'timing',
  'overlays',
  'layers',
  'callouts',
  'progressBar',
  'multiple',
] as const
export type OutcomeTestedVariable = (typeof outcomeTestedVariables)[number]

export const approvalStates = ['pending', 'approved', 'rejected'] as const
export type ApprovalState = (typeof approvalStates)[number]

export const approvalSources = ['manual', 'mcp'] as const
export type ApprovalSource = (typeof approvalSources)[number]

export const outcomeInput = z
  .object({
    version: z.number().int().positive(),
    clip: z.number().int().nonnegative(),
    url: z
      .string()
      .trim()
      .max(500)
      .refine((v) => !v || /^https?:\/\/\S+$/i.test(v))
      .default(''),
    campaign: z.string().trim().min(1).max(120),
    creator: z.string().trim().min(1).max(80).optional(),
    niche: z.enum(outcomeNiches).optional(),
    platform: z.enum(outcomePlatforms),
    publishedDate: z.iso.date(),
    testedVariable: z.enum(outcomeTestedVariables).optional(),
    variantLabel: z.string().trim().min(1).max(80).optional(),
    experimentId: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{1,60}$/)
      .optional(),
    // Campaign/MCP review fields kept separate from destination platform analytics.
    approval: z.enum(approvalStates).default('pending'),
    approvalSource: z.enum(approvalSources).default('manual'),
    rejectionReason: z.string().trim().max(400).default(''),
    // Platform dashboard analytics (entered manually from each social network).
    views24h: z.number().int().nonnegative().max(1_000_000_000).nullable().optional(),
    views72h: z.number().int().nonnegative().max(1_000_000_000).nullable().optional(),
    retentionPct: z.number().min(0).max(100).nullable().optional(),
    notes: z.string().trim().max(1000).default(''),
  })
  .strict()

export type OutcomeInput = z.infer<typeof outcomeInput>
export interface Outcome extends OutcomeInput {
  id: string
  project: string
  recordedAt: string
}

function median(values: number[]) {
  if (values.length < 3) return null
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

export function summarizeOutcomes(items: Outcome[]) {
  const v24 = items.flatMap((i) => (typeof i.views24h === 'number' ? [i.views24h] : []))
  const v72 = items.flatMap((i) => (typeof i.views72h === 'number' ? [i.views72h] : []))
  const ret = items.flatMap((i) => (typeof i.retentionPct === 'number' ? [i.retentionPct] : []))
  return {
    total: items.length,
    approved: items.filter((i) => i.approval === 'approved').length,
    rejected: items.filter((i) => i.approval === 'rejected').length,
    pending: items.filter((i) => i.approval === 'pending').length,
    byApprovalSource: {
      mcp: items.filter((i) => i.approvalSource === 'mcp').length,
      manual: items.filter((i) => i.approvalSource === 'manual').length,
    },
    // Suppress summary medians for small samples so single posts never imply causality.
    medians: {
      views24h: median(v24),
      views72h: median(v72),
      retentionPct: median(ret),
    },
    caution: 'DO_NOT_INFER_CAUSALITY_FROM_SINGLE_POST' as const,
  }
}
