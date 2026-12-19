import { z } from 'zod'
import { clipCallouts } from './callouts.ts'
import type { Cue } from './captions.ts'
import type { Edit, Publication } from './model.ts'

const normalize = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ')
const spelling = z.string().trim().min(1).max(64).transform(normalize)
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

function spellings(forms: Iterable<string>, flags: string) {
  const alternatives = [...forms]
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(
    '(?<![\\p{L}\\p{M}\\p{N}_])(?:' + alternatives.join('|') + ')(?![\\p{L}\\p{M}\\p{N}_])',
    flags,
  )
}

// Only expand an exact vocabulary query. Never reinterpret a free-form phrase as a brand.
export function vocabularyQuery(entries: Vocabulary | undefined, focus: string) {
  if (!entries?.length || !focus.trim()) return
  const key = normalize(focus.trim()).toLowerCase()
  for (const { term, variants } of entries) {
    const forms = [term, ...(variants ?? [])]
    if (forms.some((form) => form.toLowerCase() === key)) {
      const pattern = spellings(forms, 'iu')
      return (text: string) => pattern.test(normalize(text))
    }
  }
}

// Match literal spellings, longest first. Report the first location per spelling and field.
export function checkVocabulary(entries: Vocabulary, clip: Edit, hook: string, track: Cue[]) {
  if (!entries.length) return []
  const terms = new Map<string, string>()
  for (const { term, variants } of entries)
    for (const form of [term, ...(variants ?? [])]) terms.set(form.toLowerCase(), term)
  const pattern = spellings(terms.keys(), 'giu')
  const issues = new Map<
    string,
    { field: string; found: string; expected: string; outputUs?: number; count: number }
  >()
  function inspect(field: string, text?: string, outputUs?: number) {
    if (!text) return
    for (const [found] of normalize(text).matchAll(pattern)) {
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
