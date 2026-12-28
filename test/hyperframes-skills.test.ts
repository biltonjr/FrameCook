import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'

const run = promisify(execFile)

test('only motion discovers guides from the selected local package, even offline', async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'fc guides-')))
  t.after(() => rm(root, { recursive: true, force: true }))
  const pkg = join(root, 'package')
  const entry = join(pkg, 'bin', 'hyperframes.mjs')
  const manifest = join(pkg, 'package.json')
  const bin = { hyperframes: './bin/hyperframes.mjs' }
  const marker = join(root, 'executed')
  await mkdir(dirname(entry), { recursive: true })
  await writeFile(entry, '#!/bin/sh\ntouch "$MARKER"\n', { mode: 0o755 })
  await symlink(entry, join(root, 'hyperframes'))
  const files: Record<string, string> = {}
  for (const name of ['hyperframes', 'hyperframes-cli', 'media-use', 'unrelated']) {
    const file = join(pkg, 'dist', 'skills', name, 'SKILL.md')
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, 'Private guide contents')
    if (name !== 'unrelated') files[name] = file
  }

  async function report(topic: string, override = '') {
    const { stdout } = await run(
      process.execPath,
      ['--import', 'tsx', 'src/cli.ts', 'capabilities', topic],
      {
        env: {
          ...process.env,
          PORT: '0',
          PATH: [root, process.env.PATH].join(delimiter),
          FRAMECOOK_HYPERFRAMES: override,
          MARKER: marker,
        },
      },
    )
    assert.ok(!stdout.includes('Private guide contents'))
    return JSON.parse(stdout)
  }

  await writeFile(manifest, JSON.stringify({ name: 'hyperframes', version: '1.0.0', bin }))
  const first = await report('motion')
  assert.equal(first.runtime, null)
  assert.deepEqual(first.localSkills, { version: '1.0.0', files })
  assert.equal((await report('creative')).localSkills, undefined)
  assert.equal((await report('motion', join(root, 'missing'))).localSkills, null)

  // A package upgrade can change which guides ship with the renderer.
  await writeFile(manifest, JSON.stringify({ name: 'hyperframes', version: '2.0.0', bin }))
  await rm(files['media-use'])
  await rm(files['hyperframes-cli'])
  await symlink(manifest, files['hyperframes-cli'])
  assert.deepEqual((await report('motion', entry)).localSkills, {
    version: '2.0.0',
    files: { hyperframes: files.hyperframes },
  })
  await writeFile(manifest, JSON.stringify({ name: 'another-package', version: '1.0.0', bin }))
  assert.equal((await report('motion')).localSkills, null)
  assert.ok(!existsSync(marker))
})
