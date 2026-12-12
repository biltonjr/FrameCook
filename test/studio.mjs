import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'

const temp = await mkdtemp(join(process.cwd(), '.framecook-smoke-'))
const file = join(temp, 'Demo.mp4')
const srt = join(temp, 'Demo.srt')
const server = spawn(process.execPath, ['--import', 'tsx', 'src/server/start.ts'], {
  env: {
    ...process.env,
    PORT: '3299',
    FRAMECOOK_HOME: join(temp, '.framecook'),
    FRAMECOOK_CPU: '1',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Server stopped')
    }),
  ])
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=320x180:duration=3',
    '-f',
    'lavfi',
    '-i',
    'sine=duration=3',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    file,
  ])
  await writeFile(
    srt,
    '1\n00:00:00,000 --> 00:00:01,500\nHola mundo\n\n2\n00:00:01,500 --> 00:00:03,000\nContinuamos\n',
  )
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(15000)
  await page.goto('http://127.0.0.1:3299')
  await page.locator('.landing').waitFor()
  await page.locator('input[type=file]').first().setInputFiles(file)
  await page.locator('.monitor').waitFor()
  await page.locator('input[accept=".vtt,.srt"]').setInputFiles(srt)
  await page.locator('.importer .new').click()
  await page.getByText('Hola mundo', { exact: true }).first().waitFor()
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2)
  await page.locator('.cue .edit').first().click()
  await page.locator('.cue textarea').fill('Una frase corregida')
  await page.locator('.cue .edit').first().click()
  await page.getByRole('button', { name: 'Karaoke' }).click()
  await page.getByRole('button', { name: 'Franja inferior' }).click()
  const windowButtons = page.locator('.window button')
  await windowButtons.first().click()
  assert.equal(await page.locator('.caption').innerText(), 'Una')
  await windowButtons.nth(1).click()
  await page.getByRole('button', { name: 'Guardar estilo' }).click()
  await windowButtons.last().click()
  await page.getByRole('button', { name: 'Blanco' }).click()
  await page.getByRole('button', { name: 'Usar mi estilo' }).click()
  assert.equal(await page.locator('.looks .chosen').innerText(), 'Karaoke')
  assert.equal(await page.locator('.window .chosen').innerText(), '2')
  await page.locator('.scan').click()
  if (existsSync('.framecook-tools/yunet.onnx')) {
    await page.locator('.report .view').first().waitFor()
  } else {
    await page.getByText('Para activar el análisis', { exact: false }).waitFor()
  }
  await page.locator('.save').click()
  await page.waitForFunction(
    () => document.querySelector('.save').disabled && !document.querySelector('fieldset').disabled,
  )
  await page.reload()
  await page.locator('.phrase').first().waitFor()
  assert.equal(await page.locator('.phrase').first().textContent(), 'Una frase corregida')
  await page.locator('.caption .gold').first().waitFor()
  await page.locator('.preview.band').waitFor()
  assert.equal(await page.locator('.window .chosen').innerText(), '2')
  assert.equal(await page.locator('.caption').innerText(), 'Una')
  await page.locator('.play').click()
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0.1)
  await page.locator('.play').click()
  await page.locator('header .primary').click()
  await page.locator('.drawer').waitFor()
  await page.reload()
  await page.locator('.exports').click()
  const exportLink = page.locator('.links a').first()
  await exportLink.waitFor({ timeout: 60000 })
  const result = await page.request.get(await exportLink.evaluate((a) => a.href))
  assert.equal(result.status(), 200)
  assert.ok((await result.body()).length > 1000)
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 820 })
  await page.locator('.lang').click()
  await page.getByText('Transcript', { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), true)
  assert.deepEqual(errors, [])
  console.log('Passed import, correction, playback, background export, download and mobile layout.')
} finally {
  await browser?.close()
  if (server.exitCode === null) {
    server.kill('SIGTERM')
    await once(server, 'exit')
  }
  await rm(temp, { recursive: true, force: true })
}
