import { renderFrames, selectComposition } from '@remotion/renderer'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const [folder, browserExecutable] = process.argv.slice(2)
const plan = JSON.parse(await readFile(resolve(folder, 'plan.json'), 'utf8'))
const conf = {
  serveUrl: resolve(import.meta.dirname, 'dist'),
  browserExecutable,
  inputProps: { plan },
}
const composition = await selectComposition({ ...conf, id: 'FrameCookHook' })
await renderFrames({
  ...conf,
  composition,
  outputDir: null,
  imageFormat: 'png',
  concurrency: 1,
  onStart: () => {},
  onFrameUpdate: () => {},
  onFrameBuffer: async (buffer, index) => {
    await writeFile(resolve(folder, 'frame-' + index + '.png'), buffer)
  },
})
