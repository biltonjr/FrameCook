// Run after npm run build with node --import tsx test/studio-openings.mjs
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { application } from '../src/server/app.ts'

const root = await mkdtemp(join(tmpdir(), 'fc-openings-'))
const { app, store } = application(root, 0)
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
let browser
try {
  const id = 'pilot'
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=160x90:duration=5',
    '-f',
    'lavfi',
    '-i',
    'sine=duration=5',
    '-threads',
    '2',
    '-f',
    'mp4',
    join(root, id + '.video'),
  ])
  store.create({
    id,
    name: 'Pilot',
    version: 1,
    width: 160,
    height: 90,
    duration: 5e6,
    cues: [
      { text: 'First', start: 0, end: 1e6 },
      { text: 'Story', start: 1e6, end: 2e6 },
      { text: 'Alternative', start: 3e6, end: 4e6 },
    ],
    clips: [{ start: 0, end: 2e6, title: 'A', style: 'white', position: 20, x: 50, hook: '' }],
  })
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1360, height: 850 } })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  const audio = page.locator('.source-audio')
  await audio.locator('summary').click()
  await audio.getByText('Reemplazar desde el cabezal').click()
  await audio.getByRole('searchbox').fill('altern')
  await audio.getByText('Alternative').click()
  await audio.getByText('Aplicar audio').click()
  await page.locator('.save').click()
  await page.waitForFunction(() => document.querySelector('.save').disabled)
  assert.deepEqual(store.read(id).clips[0].sourceAudio, [{ at: 0, start: 3e6, end: 4e6 }])
  await page.reload()
  await page.setViewportSize({ width: 390, height: 844 })
  await audio.locator('summary').click()
  await audio.getByTitle('Editar tramo').click()
  assert.equal(await audio.getByLabel('Desde (s)').inputValue(), '3')
  assert.ok(await audio.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await audio.getByText('Resincronizar').click()
  assert.equal(await audio.locator('.seg-entry').count(), 0)
  await page.reload()
  assert.deepEqual(errors, [])
  console.log('Source dialogue OK')
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
  store.db.close()
  await rm(root, { recursive: true, force: true })
}
