import { bundle } from '@remotion/bundler'
import { renderFrames, selectComposition } from '@remotion/renderer'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const [entryArg, workDirArg, browserExecutable, widthArg, heightArg, framesArg, propsArg] =
  process.argv.slice(2)

if (!entryArg || !workDirArg || !browserExecutable) {
  throw Error('MISSING_ARGS')
}

const entryPath = resolve(entryArg)
const workDir = resolve(workDirArg)
const width = Number(widthArg)
const height = Number(heightArg)
const durationInFrames = Number(framesArg)
const inputProps = propsArg ? JSON.parse(await readFile(resolve(propsArg), 'utf8')) : {}

if (
  !Number.isInteger(width) ||
  !Number.isInteger(height) ||
  !Number.isInteger(durationInFrames) ||
  width < 64 ||
  width > 1080 ||
  height < 64 ||
  height > 1920 ||
  durationInFrames < 6 ||
  durationInFrames > 360
) {
  throw Error('INVALID_MOTION_SPEC')
}

const motionRoot = resolve(import.meta.dirname)
const motionNodeModules = resolve(motionRoot, 'node_modules')
const rootNodeModules = resolve(motionRoot, '..', 'node_modules')
const manropeCss = resolve(rootNodeModules, '@fontsource-variable/manrope/index.css')
const monoCss = resolve(rootNodeModules, '@fontsource/ibm-plex-mono/500.css')

const wrapperPath = resolve(workDir, 'entry.jsx')
const bundleDir = resolve(workDir, 'bundle')
await mkdir(workDir, { recursive: true })

// Wrap the user's standalone React/Remotion component in a transparent 30 fps Composition.
const wrapperSource = `
import React from 'react'
import { Composition, registerRoot } from 'remotion'
import ${JSON.stringify(manropeCss)}
import ${JSON.stringify(monoCss)}
import CustomGraphic from ${JSON.stringify(entryPath)}

if (typeof document !== 'undefined') {
  const style = document.createElement('style')
  style.textContent = 'html, body, #__remotion_root { margin: 0; padding: 0; background: transparent !important; overflow: hidden; }'
  document.head.appendChild(style)
}

registerRoot(() => (
  <Composition
    id="FrameCookCustom"
    component={CustomGraphic}
    width={${width}}
    height={${height}}
    fps={30}
    durationInFrames={${durationInFrames}}
    defaultProps={${JSON.stringify(inputProps)}}
  />
))
`
await writeFile(wrapperPath, wrapperSource, 'utf8')

await bundle({
  entryPoint: wrapperPath,
  outDir: bundleDir,
  publicDir: null,
  gitSource: null,
  webpackOverride: (config) => ({
    ...config,
    resolve: {
      ...config.resolve,
      modules: [
        motionNodeModules,
        rootNodeModules,
        dirname(entryPath),
        ...(config.resolve?.modules ?? ['node_modules']),
      ],
    },
  }),
})

const conf = {
  serveUrl: bundleDir,
  browserExecutable,
  inputProps,
}
const composition = await selectComposition({ ...conf, id: 'FrameCookCustom' })
await renderFrames({
  ...conf,
  composition,
  outputDir: null,
  imageFormat: 'png',
  concurrency: 1,
  onStart: () => {},
  onFrameUpdate: () => {},
  onFrameBuffer: async (buffer, index) => {
    await writeFile(resolve(workDir, 'frame-' + index + '.png'), buffer)
  },
})
