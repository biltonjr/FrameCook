import { captionCheck } from './caption-check.ts'
import { checkVocabulary } from './vocabulary.ts'
import { editorialPlan } from './editorial.ts'
import { checks, overlayStatus, postChecks, postManualChecks } from './campaign.ts'
import { platforms, safeAreaWarnings, usesSplitPhoto } from './layout.ts'
import { tailorClipPosts } from './post.ts'
import { hookSoundTimes } from './sound.ts'
import { direct } from './direction.ts'
import { zoomSpans, suggestBeat } from './zoom.ts'
import { hookSpans } from './hooks.ts'
import { cueGaps, cueSource, highlights } from './captions.ts'
import {
  audioSegments,
  clipCues,
  clipDuration,
  clipSegments,
  overlapUs,
  samePassage,
} from './segments.ts'
import type { Project } from './model.ts'

// Provide evidence for editorial review, leaving the recommendation to a person or agent.
export function review(p: Project, index: number) {
  const original = p.clips[index]
  if (!original) throw Error('INVALID_CLIP')
  const { edit: clip, marks } = direct(original, p.cues)
  const { start, end } = clip
  const segments = clipSegments(clip)
  const duration = clipDuration(clip)
  const openingTitle = hookSpans(clip)
  const hook = openingTitle.map((s) => s.text).join(' ')
  const audio = audioSegments(clip)
  const firstSeg = audio[0],
    lastSeg = audio.at(-1)!
  const firstCues = p.cues.filter((c) => c.end > firstSeg.start && c.start < firstSeg.end)
  const lastCues = p.cues.filter((c) => c.end > lastSeg.start && c.start < lastSeg.end)
  const first = firstCues.at(0)
  const last = lastCues.at(-1)
  const track = clipCues(clip, p.cues)
  const overlay = overlayStatus(clip)
  const flags: string[] = []
  if (p.montage?.from?.retime) flags.push('CHECK_RETIMED_VARIANT')
  if (overlay.status === 'stale') flags.push('OVERLAY_UNVERIFIED')
  if (!track.length) flags.push('NO_TRANSCRIPT')
  if (usesSplitPhoto(clip) && !clip.panelImage) flags.push('MISSING_PANEL_IMAGE')
  if (first && first.start < firstSeg.start) flags.push('PARTIAL_FIRST_CUE')
  if (last && last.end > lastSeg.end) flags.push('PARTIAL_LAST_CUE')
  if (track.length && track[0].start > 1e6) flags.push('CHECK_OPENING_GAP')
  if (track.length && duration - track.at(-1)!.end > 1e6) flags.push('CHECK_ENDING_GAP')
  const cues = p.cues.filter((c) => segments.some((s) => c.end > s.start && c.start < s.end))
  const spans =
    clip.style === 'karaoke'
      ? track.flatMap((c) =>
          highlights(c, clip.wordWindow).map((s) => ({ ...s, estimated: !c.wordStarts })),
        )
      : []
  const timing = spans.length
    ? {
        timebase: 'clip microseconds',
        visibleWords: clip.wordWindow ?? 4,
        marked: spans.filter((s) => !s.estimated).length,
        estimated: spans.filter((s) => s.estimated).length,
        // Inspect very brief flashes and words held through potential pauses.
        // Both thresholds are review prompts, never automatic cuts.
        checks: spans
          .filter((s) => s.end - s.start < 100000 || s.end - s.start > 1000000)
          .map((s) => ({
            word: s.words[s.active],
            start: s.start,
            end: s.end,
            estimated: s.estimated,
            reason: s.end - s.start < 100000 ? 'BRIEF_HIGHLIGHT' : 'LONG_HIGHLIGHT',
          })),
      }
    : null
  const related = p.clips.flatMap((other, i) => {
    if (i === index) return []
    const overlap = overlapUs(clip, other).total
    const repeatedHook =
      !!hook &&
      hook.toLowerCase() ===
        hookSpans(other)
          .map((s) => s.text)
          .join(' ')
          .toLowerCase()
    if (!overlap && !repeatedHook) return []
    return [
      {
        index: i,
        title: other.title,
        overlap,
        samePassage: samePassage(clip, other, overlap),
        repeatedHook,
      },
    ]
  })
  const provenance = { vtt: 0, aligned: 0, estimated: 0, manual: 0 }
  for (const c of track) provenance[cueSource(c)]++
  const gaps = cueGaps(track, 0, duration)
  const safeWarnings = safeAreaWarnings(clip)
  const manual = postManualChecks(p)
  const tailored = tailorClipPosts(clip, p.campaign?.postRules, hook)
  const platformPosts = Object.fromEntries(
    platforms.map((plat) => {
      const { fileText: _fileText, ...summary } = tailored[plat]
      return [plat, summary]
    }),
  )
  return {
    version: p.version,
    plan: editorialPlan(clip, marks, track, p.cues),
    editorial: clip.direction
      ? { intent: clip.direction.intent, check: clip.direction.check, marks }
      : undefined,
    index,
    timebase: 'source microseconds',
    title: clip.title,
    start,
    end,
    duration,
    ...(clip.segments?.length ? { segments } : {}),
    ...(clip.sourceAudio?.length ? { audioSegments: audio } : {}),
    layout: clip.layout ?? 'fill',
    ...(clip.panelImage ? { panelImage: clip.panelImage } : {}),
    ...(clip.splitX !== undefined ? { splitX: clip.splitX } : {}),
    ...(clip.safePlatform ? { safePlatform: clip.safePlatform } : {}),
    ...(safeWarnings.length ? { safeAreaWarnings: safeWarnings } : {}),
    hook,
    openingTitle: {
      timebase: 'clip microseconds',
      style: clip.hookStyle ?? 'classic',
      graphics: clip.graphics,
      motion: clip.graphics ? clip.graphics.template : (clip.hookMotion ?? 'still'),
      soundAt: hookSoundTimes(clip)[0] ?? null,
      ...(hookSoundTimes(clip).length > 1 ? { soundTimes: hookSoundTimes(clip) } : {}),
      spans: openingTitle,
    },
    flags,
    ...(p.campaign?.vocabulary?.length && {
      vocabulary: checkVocabulary(p.campaign.vocabulary, clip, hook, track),
    }),
    campaignChecks: checks(p, index),
    postChecks: postChecks(p, index),
    ...(manual.length ? { postManualChecks: manual } : {}),
    platformPosts,
    overlay: clip.overlay
      ? {
          id: clip.overlay,
          status: overlay.status,
          ...(overlay.role ? { role: overlay.role } : {}),
          ...(overlay.status === 'stale' ? { declaredFor: clip.overlayDeclaration!.overlay } : {}),
        }
      : null,
    ...(clip.brandOverlay ? { brandOverlay: clip.brandOverlay } : {}),
    related,
    before: p.cues.filter((c) => c.end <= firstSeg.start).slice(-2),
    opening: track.slice(0, 2),
    closing: track.slice(-2),
    after: p.cues.filter((c) => c.start >= lastSeg.end).slice(0, 2),
    captionCheck: captionCheck(clip, track),
    estimatedWordTiming: clip.style === 'karaoke' && track.some((c) => !c.wordStarts),
    timingProvenance: provenance,
    gaps,
    timing,
    zoomSpans: zoomSpans(clip),
    suggestedZoom: suggestBeat(clip, cues) ?? null,
    heldImageFrom: clip.holdAt ?? null,
  }
}

// Keep actionable checks, omitting dialogue, creative plans and publication copy.
export function compactReview(r: ReturnType<typeof review>) {
  return {
    version: r.version,
    index: r.index,
    duration: r.duration,
    flags: r.flags,
    warnings: r.plan.warnings,
    campaignChecks: r.campaignChecks,
    postChecks: r.postChecks,
    postManualChecks: r.postManualChecks,
    safeAreaWarnings: r.safeAreaWarnings,
    vocabulary: r.vocabulary,
    platformChecks: Object.values(r.platformPosts)
      .filter((p) => p.warnings.length || p.campaignChecks.length || p.overFold)
      .map(({ platform, warnings, campaignChecks, overFold }) => ({
        platform,
        warnings,
        campaignChecks,
        overFold,
      })),
    captionWarnings: r.captionCheck?.warnings,
    estimatedWordTiming: r.estimatedWordTiming,
    timingChecks: r.timing?.checks.map(({ word: _word, ...check }) => check),
    gaps: r.gaps,
    related: r.related.map(({ title: _title, ...other }) => other),
  }
}

// Small handoff for comparing ideas before loading the full technical review.
// Never infer story beats from an effect, silence or transcript position.
export function story(report: ReturnType<typeof review>) {
  const { version, index, title, hook, duration, plan, opening, closing, flags, campaignChecks } =
    report
  const beats = plan.beats.map(({ effects: _effects, ...beat }) => beat)
  return {
    version,
    index,
    title,
    hook,
    duration,
    timebase:
      'microseconds, picture and audio map source to output, beats use outputUs and sourceUs',
    intent: plan.intent,
    check: plan.check,
    firstLine: opening[0]?.text ?? null,
    lastLine: closing.at(-1)?.text ?? null,
    segments: plan.segments,
    audioSegments: report.audioSegments,
    beats,
    flags,
    campaignChecks,
    warnings: plan.warnings.filter((w) => w.beatIndex !== undefined),
  }
}
