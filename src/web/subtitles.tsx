import {
  calloutMarginV,
  calloutMetrics,
  calloutPositions,
  calloutSubSize,
  captionFontSpec,
  captionSize,
  clipCallouts,
} from '../callouts.ts'
import { highlights, type Cue } from '../captions.ts'
import type { Playback } from '../direction.ts'
import { wordEffect, wordScale } from '../emphasis.ts'
import { captionColor, readableOn } from '../graphics.ts'

// ASS sizes the full ascent + descent. CSS sizes the em square. Use the DejaVu
// bold face metrics and express the result relative to the 1080px output width.
function fontSize(size: number, serif: boolean) {
  return (size * 2048) / (serif ? 2406 : 2384) / 10.8 + 'cqw'
}

const centisecond = (us: number) => Math.round(us / 10000) * 10000

type Props = { clip: Playback; outAt: number }
export function CaptionPreview({ clip, cues, outAt }: Props & { cues: Cue[] }) {
  if (clip.style === 'off') return null
  const visible = (s: { start: number; end: number }) =>
    centisecond(s.start) <= outAt && outAt < centisecond(s.end)
  const cue = cues.find(visible)
  if (!cue?.text.trim()) return null
  const theme = clip.captionTheme ?? 'classic'
  const font = captionFontSpec(clip.captionFont, theme)
  const accent = (theme === 'highlight' && clip.highlightColor) || captionColor(clip)
  const span = clip.style === 'karaoke' ? highlights(cue, clip.wordWindow).find(visible) : undefined
  const effect = span && wordEffect(clip, span)
  return (
    <b
      className={'caption ' + clip.style + ' theme-' + theme}
      style={{
        bottom: Math.round(clip.position * 19.2) / 19.2 + '%',
        fontSize: fontSize(captionSize(clip), font.serif),
        fontFamily: font.css,
        color: clip.style === 'gold' ? accent : '#fff',
      }}
    >
      <span className="caption-line">
        {span && effect
          ? span.words.map((word, i) => {
              const active = i === span.active
              const wordAccent = effect.marked && clip.keywordColor ? clip.keywordColor : accent
              return (
                <span key={i} className={active ? 'gold' : 'white'}>
                  {i ? ' ' : ''}
                  {active ? (
                    <span
                      className={theme === 'highlight' ? 'active-pill' : undefined}
                      style={{
                        color: theme === 'highlight' ? readableOn(wordAccent) : wordAccent,
                        background: theme === 'highlight' ? wordAccent : undefined,
                        fontSize: effect.animate
                          ? wordScale(effect, outAt - centisecond(span.start)) + 'em'
                          : undefined,
                      }}
                    >
                      {effect.text}
                    </span>
                  ) : (
                    word
                  )}
                </span>
              )
            })
          : cue.text}
      </span>
    </b>
  )
}

export function CalloutPreview({ clip, outAt }: Props) {
  const active = clipCallouts(clip).filter(
    (c) => centisecond(c.outStart) <= outAt && outAt < centisecond(c.outEnd),
  )
  if (!active.length) return null
  return calloutPositions.map((position) => {
    const items = active.filter((item) => item.position === position)
    if (!items.length) return null
    return (
      <div
        key={position}
        className="callout-group"
        style={{ top: calloutMarginV(position) / 19.2 + '%' }}
      >
        {items.map((item, index) => {
          const isLower = item.style === 'lower'
          const accent = captionColor(clip)
          const progress = Math.min(
            1,
            (outAt - centisecond(item.outStart)) / (isLower ? 180000 : 160000),
          )
          const serif = item.style === 'quote'
          return (
            <div
              key={index}
              className={'callout-card callout-' + item.style}
              style={
                isLower
                  ? {
                      transform: 'translateX(' + -3.7 * (1 - progress) + 'cqw)',
                      opacity: 0.35 + 0.65 * Math.min(1, progress * 1.3),
                    }
                  : { transform: 'scale(' + (0.86 + 0.14 * progress) + ')' }
              }
            >
              {[item.text, item.subtext].map(
                (text, line) =>
                  text && (
                    <div
                      key={line}
                      style={{
                        fontSize: fontSize(
                          line ? (isLower ? 34 : calloutSubSize) : calloutMetrics[item.style].size,
                          serif,
                        ),
                      }}
                    >
                      <span
                        style={{
                          background: item.style === 'stat' ? accent : undefined,
                          color: isLower && line ? accent : undefined,
                          borderLeftColor: isLower ? accent : undefined,
                        }}
                      >
                        {text}
                      </span>
                    </div>
                  ),
              )}
            </div>
          )
        })}
      </div>
    )
  })
}
