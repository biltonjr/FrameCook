import React from 'react'
import {
  Composition,
  registerRoot,
  useCurrentFrame,
  delayRender,
  continueRender,
  cancelRender,
} from 'remotion'
import '../node_modules/@fontsource-variable/manrope/index.css'
import { AnimatedTitle } from '../src/title.tsx'
import { fps, stripHeight } from '../src/graphics.ts'

const ready = delayRender('Load the local typeface')
document.fonts
  .load('800 80px "Manrope Variable"', 'FrameCook ¿Árbol?')
  .then(() => {
    if (!document.fonts.check('800 80px "Manrope Variable"')) throw Error('MISSING_FONT')
    continueRender(ready)
  })
  .catch(cancelRender)

function Title({ plan }) {
  return <AnimatedTitle frame={useCurrentFrame()} plan={plan} />
}
registerRoot(() => (
  <Composition
    id="FrameCookHook"
    component={Title}
    width={1080}
    height={stripHeight}
    fps={fps}
    durationInFrames={fps * 5}
    calculateMetadata={({ props }) => ({ durationInFrames: props.plan.frames })}
  />
))
