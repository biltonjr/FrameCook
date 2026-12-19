import { z } from 'zod'
import { clipCallouts } from './callouts.ts'
import type { Cue } from './captions.ts'
import type { Edit, Publication } from './model.ts'

const spelling = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .transform((s) => s.normalize('NFC').replace(/\s+/g, ' '))
export const vocabularySchema = z
  .array(z.object({ term: spelling, variants: z.array(spelling).max(8).optional() }).strict())
  .max(32)
  .refine((entries) => {
    const seen = new Set<string>()
    for (const { term, variants } of entries)
      for (const form of [term, ...(variants ?? [])]) {
        const key = form.toLowerCase()
        if (seen.has(key)) return false
        seen.add(key)
      }
    return true
  })

export type Vocabulary = z.infer<typeof vocabularySchema>

// Match literal spellings, longest first. Report the first location per spelling and field.
export function checkVocabulary(entries: Vocabulary, clip: Edit, hook: string, track: Cue[]) {
  if (!entries.length) return []
  const terms = new Map<string, string>()
  for (const { term, variants } of entries)
    for (const form of [term, ...(variants ?? [])]) terms.set(form.toLowerCase(), term)
  const alternatives = [...terms.keys()]
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const pattern = new RegExp(
    '(?<![\\p{L}\\p{M}\\p{N}_])(?:' + alternatives.join('|') + ')(?![\\p{L}\\p{M}\\p{N}_])',
    'giu',
  )
  const issues = new Map<
    string,
    { field: string; found: string; expected: string; outputUs?: number; count: number }
  >()
  function inspect(field: string, text?: string, outputUs?: number) {
    if (!text) return
    for (const [found] of text.normalize('NFC').replace(/\s+/g, ' ').matchAll(pattern)) {
      const expected = terms.get(found.toLowerCase())
      if (!expected || found === expected) continue
      const key = field + ':' + found
      const previous = issues.get(key)
      if (previous) previous.count++
      else
        issues.set(key, {
          field,
          found,
          expected,
          ...(outputUs !== undefined && { outputUs }),
          count: 1,
        })
    }
  }
  inspect('hook', hook, 0)
  if (hook) inspect('badge', clip.graphics?.badge, 0)
  for (const item of clipCallouts(clip)) {
    inspect('callout', item.text, item.outStart)
    inspect('callout', item.subtext, item.outStart)
  }
  for (const cue of track) inspect('transcript', cue.text, cue.start)
  function copy(field: string, post: Partial<Publication>) {
    inspect(field + '.title', post.title)
    inspect(field + '.description', post.description)
    inspect(field + '.hashtags', post.hashtags)
  }
  copy('post', clip.post ?? { title: clip.title })
  for (const [platform, post] of Object.entries(clip.post?.platforms ?? {}))
    copy('post.' + platform, post)
  return [...issues.values()]
}
