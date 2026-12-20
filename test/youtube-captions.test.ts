import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { youtubeCaptions } from '../src/youtube-captions.ts'

test('request an exact subtitle track without media, automatic fallback or project writes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fc-track-'))
  const tool = join(root, 'fake')
  const id = 'ABC_de-1234'
  try {
    const get = (lang = 'es', auto = false) => youtubeCaptions(id, lang, auto, root, tool)
    await assert.rejects(youtubeCaptions('--playlist', 'es', false, root, tool), /INVALID_TRACK/)
    for (const lang of ['es.*', 'all', 'es,en', '../es'])
      await assert.rejects(get(lang), /INVALID_TRACK/)
    await assert.rejects(get(), /YT_DLP_MISSING/)
    await writeFile(
      tool,
      `#!/usr/bin/env node
const args=process.argv.slice(2)
const fs=require('node:fs')
fs.writeFileSync('args',JSON.stringify(args))
if(args.includes('es')){
if(args.includes('--write-auto-subs')) fs.writeFileSync('track.es.srt','1\\n00:00:00,000 --> 00:00:01,000\\nUno dos')
else fs.writeFileSync('track.es.vtt','WEBVTT\\n\\n00:00:00.000 --> 00:00:01.000\\nUno <00:00:00.500>dos')
}`,
      { mode: 0o700 },
    )
    const manual = await get()
    assert.equal(manual.wordTimed, 1)
    const args = JSON.parse(await readFile(join(manual.file, '..', 'args'), 'utf8'))
    for (const flag of [
      '--ignore-config',
      '--no-plugin-dirs',
      '--skip-download',
      '--no-playlist',
      '--write-subs',
    ])
      assert.ok(args.includes(flag))
    assert.ok(!args.includes('--write-auto-subs'))
    assert.equal(args.at(-1), 'https://www.youtube.com/watch?v=' + id)
    assert.equal((await get('es', true)).wordTimed, 0)
    await assert.rejects(get('fr'), /TRACK_UNAVAILABLE/)
    assert.equal((await readdir(join(root, 'captions'))).length, 2)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
