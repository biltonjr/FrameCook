import React from 'react'
import { layoutWords, readableOn, stripHeight, stripInset, type GraphicPlan } from './graphics.ts'

let canvas: CanvasRenderingContext2D | null
const family = '"Manrope Variable", sans-serif'
function width(text: string) {
  canvas ??= document.createElement('canvas').getContext('2d')
  if (!canvas) throw Error('NO_CANVAS')
  canvas.font = '800 100px ' + family
  return canvas.measureText(text).width / 100
}
const clamp = (t: number) => Math.min(1, Math.max(0, t))
const ease = (t: number) => 1 - (1 - clamp(t)) ** 3
const ink = '#10141a'

// The preview and the offline renderer sample the same SVG at an absolute frame.
// No CSS transitions, frame history or network requests determine its appearance.
export function AnimatedTitle({ plan, frame }: { plan: GraphicPlan; frame: number }) {
  const phrase = plan.phrases.find((s) => s.from <= frame && frame < s.to)
  if (!phrase) return null
  const { color, template, pace } = plan
  const impact = template === 'impact',
    editorial = template === 'editorial'
  const words = phrase.words.map((w) => (impact ? w.toUpperCase() : w))
  const { size, lines, width: wid, height } = layoutWords(words.map(width), template)
  const age = frame - phrase.from,
    duration = phrase.to - phrase.from
  const end = clamp((duration - age) / Math.min(4, duration * 0.15))
  const entry = Math.max(2, Math.min(8 / pace, duration * 0.31))
  const step = Math.min((impact ? 3 : 4.8) / pace, (duration * 0.4) / Math.max(1, words.length - 1))
  const left = (1080 - wid) / 2
  const plate = phrase.card || editorial
  const backdrop = ease((age + 2) / entry)
  const focusColor = readableOn(color)
  return (
    <svg
      viewBox={'0 0 1080 ' + stripHeight}
      width="100%"
      height="100%"
      aria-label={phrase.words.join(' ')}
      style={{ display: 'block', overflow: 'hidden' }}
    >
      <g opacity={end} transform={'translate(0 ' + stripInset + ')'}>
        {plate && (
          <g opacity={backdrop}>
            <rect
              x={left - 35}
              width={(wid + 70) * backdrop}
              height={height + 22}
              rx={editorial ? 10 : 20}
              fill={editorial && phrase.card ? color : ink}
              fillOpacity={0.96}
            />
            {editorial && (
              <rect
                x={left - 35}
                width={9}
                height={(height + 22) * backdrop}
                rx={4}
                fill={phrase.card ? ink : color}
              />
            )}
          </g>
        )}
        {lines.map((line, row) => {
          const x = editorial ? left : (1080 - line.width) / 2
          const y = size * (impact ? 1.03 + 1.32 * row : 0.91 + 1.18 * row) + (plate ? 10 : 0)
          const lineProgress = ease((age + 1 - row * Math.min(4 / pace, duration * 0.15)) / entry)
          return (
            <g key={row} transform={'translate(' + x + ' ' + y + ')'}>
              {line.tokens.map(({ index, x: tx, w }) => {
                const selected = index === phrase.focus
                const local = (age + 1 - step * index) / entry
                const progress = editorial ? lineProgress : ease(local)
                const bounce = Math.sin(Math.PI * clamp(local)) * (1 - progress * 0.45)
                const scale = editorial
                  ? 1
                  : impact
                    ? 0.74 + 0.26 * progress + 0.16 * bounce
                    : 0.88 + 0.12 * progress + 0.065 * bounce
                const dy = editorial ? 0 : size * ((1 - progress) * 0.4 - bounce * 0.1)
                const dx = editorial ? -42 * (1 - progress) : impact ? 62 * (1 - progress) : 0
                const stroke = !plate && !(impact && selected)
                const fill =
                  editorial && phrase.card
                    ? focusColor
                    : impact && selected
                      ? focusColor
                      : selected
                        ? color
                        : '#fff'
                const draw = ease((local - 0.46) * 0.75)
                return (
                  <g
                    key={index}
                    opacity={progress}
                    transform={
                      'translate(' +
                      (tx + w / 2 + dx) +
                      ' ' +
                      dy +
                      ') scale(' +
                      scale +
                      ') skewX(' +
                      (impact ? -10 : 0) +
                      ')'
                    }
                  >
                    {impact && selected && (
                      <rect
                        x={-w / 2 - size * 0.12}
                        y={-size * 1.04}
                        width={w + size * 0.24}
                        height={size * 1.23}
                        rx={size * 0.07}
                        fill={color}
                        stroke={ink}
                        strokeWidth={6}
                      />
                    )}
                    <text
                      textAnchor="middle"
                      textLength={w}
                      lengthAdjust="spacingAndGlyphs"
                      fontFamily={family}
                      fontSize={size}
                      fontWeight={800}
                      fill={fill}
                      stroke={stroke ? ink : 'none'}
                      strokeWidth={size * 0.116}
                      strokeLinejoin="round"
                      paintOrder="stroke fill"
                    >
                      {words[index]}
                    </text>
                    {selected && template === 'marker' && draw > 0 && (
                      <path
                        d={
                          'M' +
                          -w / 2 +
                          ' ' +
                          size * 0.195 +
                          ' Q0 ' +
                          size * 0.04 +
                          ' ' +
                          w / 2 +
                          ' ' +
                          size * 0.16
                        }
                        pathLength={1}
                        strokeDasharray="1"
                        strokeDashoffset={1 - draw}
                        strokeLinecap="round"
                        fill="none"
                        stroke={color}
                        strokeWidth={size * 0.09}
                      />
                    )}
                  </g>
                )
              })}
            </g>
          )
        })}
      </g>
    </svg>
  )
}
