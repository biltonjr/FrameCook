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
  await page.locator('.cue.included .phrase', { hasText: 'Alternative' }).waitFor()
  assert.equal(await page.locator('.cue[data-active="true"] .phrase').textContent(), 'Alternative')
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
  await page.setViewportSize({ width: 1360, height: 850 })
  await page.locator('.batch-open').click()
  const batch = page.locator('.batch')
  const compare = batch.getByRole('button', { name: 'Comparar A/B' })
  await compare.click()
  await batch.getByLabel('Reemplazar al inicio').selectOption('both')
  const fields = batch.locator('.lab-ranges input')
  for (const [i, v] of ['2', '3', '4', '5'].entries()) await fields.nth(i).fill(v)
  await batch.locator('.lab-create').click()
  await batch.locator('.cut').nth(1).waitFor()
  assert.equal(store.read(id).clips.length, 2)
  await compare.click()
  await batch
    .locator('.compare-summary')
    .getByText(/Alternativa creativa/)
    .waitFor()
  await batch.locator('.prepare-pair').click()
  const pair = batch.locator('.compare-stage video')
  await pair.nth(1).waitFor({ timeout: 30000 })
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.compare-stage video')].every((v) => v.readyState >= 2),
  )
  const times = () => pair.evaluateAll((vs) => vs.map((v) => v.currentTime))
  assert.deepEqual(await times(), [0, 0])
  await batch.getByText('Reproducir A/B').click()
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.compare-stage video')].every((v) => v.currentTime > 1.1),
  )
  await batch.getByText('Escuchar B').click()
  const muted = () => pair.evaluateAll((vs) => vs.map((v) => v.muted))
  assert.deepEqual(await muted(), [true, false])
  await batch.getByText('Silenciar ambas').click()
  assert.deepEqual(await muted(), [true, true])
  await batch.getByText('Repetir A/B').click()
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.compare-stage video')].every(
      (v) => !v.paused && v.currentTime < 0.8,
    ),
  )
  await batch.getByText('Pausar A/B').click()
  await batch.getByText('Origen compartido').click()
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.compare-stage video')].every(
      (v) => Math.abs(v.currentTime - 1) < 0.04,
    ),
  )
  await batch.getByText('Desde el inicio').click()
  await batch.locator('.prefer').nth(1).click()
  assert.ok((await batch.locator('.prefer').nth(1).getAttribute('aria-pressed')) === 'true')
  for (const width of [1360, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await batch.locator('.compare-stage').scrollIntoViewIfNeeded()
    assert.ok(await batch.evaluate((el) => el.scrollWidth <= el.clientWidth))
  }
  assert.equal(store.jobs().length, 0)
  assert.equal(store.read(id).version, 3)
  assert.equal(store.db.prepare('SELECT COUNT(*) as n FROM decisions').get().n, 0)
  assert.deepEqual(errors, [])
  console.log('Source dialogue and draft comparison OK')
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
  store.db.close()
  await rm(root, { recursive: true, force: true })
}
