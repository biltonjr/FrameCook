import { buildInsights, type InsightsFilter, type OutcomeRecord } from '../insights.ts'
import type { Project } from '../model.ts'
import type { Store } from './store.ts'

export function libraryInsights(store: Store, filter: InsightsFilter = {}) {
  const outcomes = store.listAllOutcomes()
  const revCache = new Map<string, Project | undefined>()
  const records: OutcomeRecord[] = outcomes.map((outcome) => {
    const key = `${outcome.project}:${outcome.version}`
    if (!revCache.has(key)) {
      revCache.set(key, store.readOptional(outcome.project, outcome.version))
    }
    const rev = revCache.get(key)
    return {
      outcome,
      projectName: rev?.name,
      clip: rev?.clips[outcome.clip],
    }
  })
  return buildInsights(records, filter)
}
