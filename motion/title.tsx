import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope/index.css'
import { AnimatedTitle } from '../src/title.tsx'
import type { GraphicPlan } from '../src/graphics.ts'

const root = createRoot(document.getElementById('title')!)
const host = window as Window & { drawFrame?: (frame: number, plan: GraphicPlan) => void }
host.drawFrame = (frame, plan) => {
  flushSync(() => root.render(<AnimatedTitle frame={frame} plan={plan} />))
}
