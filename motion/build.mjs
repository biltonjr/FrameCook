import { bundle } from '@remotion/bundler'
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
const outDir = resolve('dist')
await rm(outDir, { recursive: true, force: true })
await bundle({ entryPoint: resolve('index.jsx'), outDir, publicDir: null, gitSource: null })
const hash = createHash('sha256')
for (const path of (await readdir(outDir, { recursive: true, withFileTypes: true }))
  .filter((e) => e.isFile())
  .map((e) => resolve(e.parentPath, e.name))
  .sort()) {
  hash.update(await readFile(path))
}
await writeFile(resolve(outDir, 'build.txt'), hash.digest('hex'))
