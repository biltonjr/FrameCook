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
const paper = '#fafaf7'

// The preview and the offline renderer sample the same SVG at an absolute frame.
// No CSS transitions, frame history or network requests determine its appearance.
export function AnimatedTitle({ plan, frame }: { plan: GraphicPlan; frame: number }) {
  const phrase = plan.phrases.find((s) => s.from <= frame && frame < s.to)
  if (!phrase) return null
  const { color, template, pace, badge } = plan
  const impact = template === 'impact',
    editorial = template === 'editorial',
    headline = template === 'headline',
    kinetic = template === 'kinetic'
  const words = phrase.words.map((w) => (impact ? w.toUpperCase() : w))
  const { size, lines, width: wid, height } = layoutWords(words.map(width), template)
  const age = frame - phrase.from,
    duration = phrase.to - phrase.from
  const end = clamp((duration - age) / Math.min(4, duration * 0.15))
  const entry = Math.max(2, Math.min(8 / pace, duration * 0.31))
  const step = Math.min(
    (impact || kinetic ? 2.8 : 4.8) / pace,
    (duration * 0.4) / Math.max(1, words.length - 1),
  )
  const left = (1080 - wid) / 2
  const plate = phrase.card || editorial || headline
  const backdrop = ease((age + 2) / entry)
  const focusColor = readableOn(color)
  const badgeText = badge ? badge.toUpperCase() : ''
  const badgeOffset = badgeText ? 60 : 0
  const badgeSize = 28
  const badgeTextWidth = badgeText ? Math.min(760, Math.ceil(width(badgeText) * badgeSize)) : 0
  const badgeWidth = badgeTextWidth + 44
  const badgeX = editorial ? left - 35 : (1080 - badgeWidth) / 2
  const badgeProgress = ease((age + 2) / Math.min(5, entry))
  const headlineDark = headline && phrase.card
  const headlinePadX = 38
  const headlinePadY = 28
  const headlineWidth = wid + headlinePadX * 2
  const headlineHeight = height + headlinePadY + 14
  const headlineScale = 0.92 + 0.08 * backdrop
  const headlineShift = 18 * (1 - backdrop)
  return (
    <svg
      viewBox={'0 0 1080 ' + stripHeight}
      width="100%"
      height="100%"
      aria-label={(badgeText ? badgeText + ': ' : '') + phrase.words.join(' ')}
      style={{ display: 'block', overflow: 'hidden' }}
    >
      <g opacity={end} transform={'translate(0 ' + stripInset + ')'}>
        {badgeText && (
          <g opacity={badgeProgress} transform={'translate(0 ' + 12 * (1 - badgeProgress) + ')'}>
            <rect
              x={badgeX}
              y={4}
              width={badgeWidth}
              height={46}
              rx={editorial || impact ? 10 : 23}
              fill="#090c11"
              fillOpacity={0.38}
            />
            <rect
              x={badgeX}
              y={0}
              width={badgeWidth}
              height={46}
              rx={editorial || impact ? 10 : 23}
              fill={color}
              stroke={headline ? 'none' : ink}
              strokeWidth={headline ? 0 : 4}
            />
            <text
              x={badgeX + badgeWidth / 2}
              y={32}
              textAnchor="middle"
              textLength={badgeTextWidth}
              lengthAdjust="spacingAndGlyphs"
              fontFamily={family}
              fontSize={badgeSize}
              fontWeight={800}
              fill={focusColor}
            >
              {badgeText}
            </text>
          </g>
        )}
        <g transform={'translate(0 ' + badgeOffset + ')'}>
          {headline ? (
            <g
              opacity={backdrop}
              transform={
                'translate(540 ' +
                (headlineHeight / 2 + headlineShift) +
                ') scale(' +
                headlineScale +
                ') translate(-540 ' +
                -headlineHeight / 2 +
                ')'
              }
            >
              <rect
                x={left - headlinePadX}
                y={8}
                width={headlineWidth}
                height={headlineHeight}
                rx={22}
                fill="#090c11"
                fillOpacity={0.42}
              />
              <rect
                x={left - headlinePadX}
                y={0}
                width={headlineWidth}
                height={headlineHeight}
                rx={22}
                fill={headlineDark ? ink : paper}
                stroke={headlineDark ? color : 'rgba(16,20,26,0.14)'}
                strokeWidth={headlineDark ? 3 : 2}
              />
              <rect
                x={left - headlinePadX + 24}
                y={0}
                width={headlineWidth - 48}
                height={8}
                rx={4}
                fill={color}
              />
              {lines.map((line, row) => {
                const x = (1080 - line.width) / 2
                const y = size * (0.98 + 1.22 * row) + 22
                return (
                  <g key={row} transform={'translate(' + x + ' ' + y + ')'}>
                    {line.tokens.map(({ index, x: tx, w }) => {
                      const selected = index === phrase.focus
                      const local = (age + 1 - step * index) / entry
                      const progress = ease(local)
                      const dy = size * 0.2 * (1 - progress)
                      return (
                        <g
                          key={index}
                          opacity={progress}
                          transform={'translate(' + (tx + w / 2) + ' ' + dy + ')'}
                        >
                          {selected && (
                            <rect
                              x={-w / 2 - size * 0.12}
                              y={-size * 0.94}
                              width={w + size * 0.24}
                              height={size * 1.18}
                              rx={size * 0.16}
                              fill={color}
                            />
                          )}
                          <text
                            textAnchor="middle"
                            textLength={w}
                            lengthAdjust="spacingAndGlyphs"
                            fontFamily={family}
                            fontSize={size}
                            fontWeight={800}
                            fill={selected ? focusColor : headlineDark ? '#ffffff' : ink}
                          >
                            {words[index]}
                          </text>
                        </g>
                      )
                    })}
                  </g>
                )
              })}
            </g>
          ) : (
            <>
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
                const y =
                  size *
                    (impact ? 1.03 + 1.32 * row : kinetic ? 0.98 + 1.28 * row : 0.91 + 1.18 * row) +
                  (plate ? 10 : 0)
                const lineProgress = ease(
                  (age + 1 - row * Math.min(4 / pace, duration * 0.15)) / entry,
                )
                return (
                  <g key={row} transform={'translate(' + x + ' ' + y + ')'}>
                    {line.tokens.map(({ index, x: tx, w }) => {
                      const selected = index === phrase.focus
                      const local = (age + 1 - step * index) / entry
                      const progress = editorial ? lineProgress : ease(local)
                      const bounce = Math.sin(Math.PI * clamp(local)) * (1 - progress * 0.45)
                      const scale = editorial
                        ? 1
                        : kinetic
                          ? (selected ? 0.68 : 0.76) +
                            (selected ? 0.34 : 0.24) * progress +
                            (selected ? 0.22 : 0.14) * bounce
                          : impact
                            ? 0.74 + 0.26 * progress + 0.16 * bounce
                            : 0.88 + 0.12 * progress + 0.065 * bounce
                      const dy = editorial
                        ? 0
                        : kinetic
                          ? size * ((1 - progress) * 0.35 - bounce * 0.12)
                          : size * ((1 - progress) * 0.4 - bounce * 0.1)
                      const dx = editorial ? -42 * (1 - progress) : impact ? 62 * (1 - progress) : 0
                      const stroke = !plate && !((impact || kinetic) && selected)
                      const fill =
                        editorial && phrase.card
                          ? focusColor
                          : (impact || kinetic) && selected
                            ? focusColor
                            : selected
                              ? color
                              : '#fff'
                      const draw = ease((local - 0.46) * 0.75)
                      const tilt = kinetic && selected ? ' rotate(-2.5)' : ''
                      const skew = impact ? ' skewX(-10)' : ''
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
                            ')' +
                            skew +
                            tilt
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
                          {kinetic && selected && (
                            <>
                              <rect
                                x={-w / 2 - size * 0.16}
                                y={-size * 0.96 + 6}
                                width={w + size * 0.32}
                                height={size * 1.24}
                                rx={size * 0.22}
                                fill="#090c11"
                                fillOpacity={0.42}
                              />
                              <rect
                                x={-w / 2 - size * 0.16}
                                y={-size * 0.96}
                                width={w + size * 0.32}
                                height={size * 1.24}
                                rx={size * 0.22}
                                fill={color}
                                stroke={ink}
                                strokeWidth={6}
                              />
                            </>
                          )}
                          {kinetic && !selected && !plate && (
                            <text
                              y={6}
                              textAnchor="middle"
                              textLength={w}
                              lengthAdjust="spacingAndGlyphs"
                              fontFamily={family}
                              fontSize={size}
                              fontWeight={800}
                              fill="#090c11"
                              fillOpacity={0.45}
                              stroke="#090c11"
                              strokeOpacity={0.45}
                              strokeWidth={size * 0.13}
                              strokeLinejoin="round"
                              paintOrder="stroke fill"
                            >
                              {words[index]}
                            </text>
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
                            strokeWidth={size * (kinetic ? 0.13 : 0.116)}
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
            </>
          )}
        </g>
      </g>
    </svg>
  )
}
