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
const panelPng = join(temp, 'Panel.png')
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
    'testsrc2=size=320x180:duration=6',
    '-f',
    'lavfi',
    '-i',
    'sine=duration=6',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    file,
  ])
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=0x66ccff:s=320x240',
    '-frames:v',
    '1',
    panelPng,
  ])
  await writeFile(
    srt,
    '1\n00:00:00,000 --> 00:00:01,500\nHola mundo\n\n2\n00:00:01,500 --> 00:00:03,000\nContinuamos\n\n3\n00:00:03,000 --> 00:00:05,000\nTermina el ejemplo con una respuesta.\n',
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
  // Uncaptioned media can be scouted before importing the transcript.
  await page.locator('.batch-open').click()
  const silentBatch = page.locator('.batch')
  await silentBatch.getByRole('button', { name: 'Buscar momentos' }).click()
  await silentBatch.locator('.finder button').click()
  await silentBatch.getByText(/Tramo sin subtítulos/).waitFor()
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    assert.ok(await silentBatch.evaluate((el) => el.scrollWidth <= el.clientWidth))
  }
  await page.keyboard.press('Escape')
  await page.locator('input[accept=".vtt,.srt"]').setInputFiles(srt)
  await page.locator('.importer .new').click()
  await page.getByText('Hola mundo', { exact: true }).first().waitFor()
  await page.waitForFunction(() => document.querySelector('video').readyState >= 2)
  const originalID = await page.evaluate(() => localStorage.getItem('last'))
  await page.locator('.cue .edit').first().click()
  await page.locator('.cue textarea').fill('Una frase corregida')
  await page.locator('.cue .edit').first().click()
  const spoken = page.locator('.spoken-presets')
  await page.locator('.caption .active-pill').waitFor()
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await spoken.getByText('Tide').click()
    assert.equal(
      await page.locator('.caption .active-pill').evaluate((el) => el.style.backgroundColor),
      'rgb(115, 228, 211)',
    )
    assert.ok(await spoken.evaluate((el) => el.scrollWidth <= el.clientWidth))
    await page.getByRole('button', { name: 'Blanco' }).click()
    await page.getByText(/Frases completas/).waitFor()
    await spoken.getByText('Sun').click()
    assert.equal(await page.locator('.window .chosen').innerText(), '2')
  }
  await page.getByRole('button', { name: 'Karaoke' }).click()
  await page.getByRole('button', { name: 'Franja inferior' }).click()
  const windowButtons = page.locator('.window button')
  await windowButtons.first().click()
  assert.equal(await page.locator('.caption').innerText(), 'Una')
  await windowButtons.nth(1).click()
  await page.getByRole('button', { name: 'Guardar estilo' }).click()
  await windowButtons.last().click()
  await page.getByRole('button', { name: 'Blanco' }).click()
  await spoken.getByText('Ink').click()
  await page.getByRole('button', { name: 'Usar mi estilo' }).click()
  assert.equal(await spoken.locator('.chosen').innerText(), 'Sun')
  assert.equal(await page.locator('.looks .chosen').innerText(), 'Karaoke')
  assert.equal(await page.locator('.window .chosen').innerText(), '2')
  const emphasis = page.locator('.emphasis')
  await emphasis.getByText('Claves', { exact: true }).click()
  await emphasis.locator('select').selectOption({ label: 'frase' })
  assert.equal(await page.locator('.caption').innerText(), 'Una FRASE')
  await emphasis.getByText('frase', { exact: true }).click()
  await emphasis.getByText('Fijo', { exact: true }).click()
  const opening = page.locator('.opening')
  const style = (name) => opening.getByRole('button', { name, exact: true })
  await opening.locator('textarea').fill('¿Hay demanda?\nMira el mercado')
  await page.locator('.hook.classic').waitFor()
  await style('Cartela').click()
  await page.locator('.hook.card').waitFor()
  await style('Sin título').click()
  assert.equal(await page.locator('.hook').count(), 0)
  await style('Dos tiempos').click()
  await style('HyperFrames').click()
  await page.locator('.graphic-preview svg').waitFor()
  await style('Impacto').click()
  await opening.locator('.accent-field select').selectOption('3')
  await page.locator('.graphic-preview').getByText('EL', { exact: true }).waitFor()
  await style('#88bcff').click()
  assert.equal(await style('#88bcff').getAttribute('aria-pressed'), 'true')
  const library = page.locator('.style-library')
  await library.locator('summary').click()
  await library.locator('#look-name').fill('Interview')
  await library.getByRole('button', { name: 'Guardar', exact: true }).click()
  await library.locator('select').selectOption({ label: 'Gaming' })
  await library.getByLabel('Edición completa').check()
  await library.getByText('Aplicar al clip').click()
  assert.equal(await style('Aire').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.window .chosen').innerText(), '1')
  await library.getByText('Deshacer estilo').click()
  assert.equal(await page.locator('.window .chosen').innerText(), '2')
  assert.equal(await style('#88bcff').getAttribute('aria-pressed'), 'true')
  await library.locator('summary').click()
  await style('Editorial').click()
  const frameSlider = opening.locator('#hook-frame')
  await frameSlider.press('Home')
  await style('Fotograma siguiente').click()
  await page.waitForTimeout(150)
  assert.equal(await frameSlider.inputValue(), '1')
  await style('Fotograma anterior').click()
  await style('Básico').click()
  await style('Subir').click()
  assert.equal(await page.locator('.hook').evaluate((el) => parseFloat(el.style.top) > 5), true)
  assert.equal(await page.locator('.hook').innerText(), '¿Hay demanda?')
  await opening.locator('input').first().press('ArrowLeft')
  await style('Fijo').click()
  await page.locator('#hook-top').press('End')
  assert.equal(await page.locator('.hook').evaluate((e) => e.style.top), '50%')
  await style('Restablecer').click()
  await style('Pulso').click()
  await style('Toque').click()
  const punches = page.locator('.punches')
  await punches.getByRole('button', { name: 'Zoom aquí' }).click()
  await page.locator('.zoom-span').waitFor()
  assert.equal(
    await page
      .locator('video')
      .first()
      .evaluate((v) => v.style.transform),
    'scale(1.06)',
  )
  await punches.locator('input').first().press('ArrowRight')
  const copy = page.locator('.copy-editor')
  await copy.locator('summary').click()
  await copy.locator('input').fill('A new post')
  await copy.locator('textarea').first().fill('A description')
  await copy.locator('textarea').last().fill('#demo')
  await copy.locator('.platform-tabs').getByRole('tab', { name: 'Shorts' }).click()
  await copy.getByRole('button', { name: 'Copiar título' }).waitFor()
  await copy.getByRole('button', { name: 'Copiar descripción' }).waitFor()
  await copy.locator('.platform-tabs').getByRole('tab', { name: 'Reels' }).click()
  await copy.getByRole('button', { name: 'Copiar texto' }).waitFor()
  assert.ok(await copy.evaluate((el) => el.scrollWidth <= el.clientWidth))
  const music = page.locator('.music')
  const tone = join(temp, 'Keys.wav')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=880:duration=2',
    tone,
  ])
  await music.locator('details summary').last().click()
  await music.locator('input[type=file]').setInputFiles(tone)
  const tracks = music.locator('select').first()
  await tracks.selectOption({ index: 1 })
  await music.getByRole('button', { name: 'Sin música' }).click()
  await music.getByRole('button', { name: 'Con música' }).click()
  await music.getByRole('slider', { name: 'Bajar al hablar' }).press('ArrowRight')
  await page.getByTitle('Volver al inicio').click()
  const custom = page.locator('.audioclips-panel').filter({ hasText: 'Audio personalizado' })
  await custom.locator('summary').click()
  await custom.locator('input[type=file]').setInputFiles(tone)
  await custom.getByText('Colocar aquí').click()
  for (const panel of [music, custom]) {
    const curve = panel.locator('.gain-curve')
    await curve.locator('summary').click()
    await curve.getByText('+ Punto aquí', { exact: false }).click()
    await curve.getByRole('slider').press('ArrowLeft')
    assert.equal(await curve.locator('output').innerText(), '-1 dB')
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      assert.ok(await curve.evaluate((el) => el.scrollWidth <= el.clientWidth))
    }
    if (panel === custom) await curve.getByRole('button', { name: /Quitar punto/ }).click()
  }
  await custom.getByRole('button', { name: /Quitar audio/ }).click()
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
  await music.locator('.gain-curve summary').click()
  assert.equal(await music.locator('.gain-point output').innerText(), '-1 dB')
  assert.equal(await punches.locator('input').first().inputValue(), '7')
  await punches.getByRole('button', { name: 'Quitar acercamiento' }).click()
  assert.equal(await page.locator('.zoom-span').count(), 0)
  await punches.getByRole('button', { name: 'Zoom aquí' }).click()
  await page.getByTitle('Volver al inicio').click()
  assert.equal(await page.locator('.window .chosen').innerText(), '2')
  assert.equal(await page.locator('.caption').innerText(), 'Una')
  assert.equal(await style('Pulso').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.hook').evaluate((el) => el.style.transform), 'scale(0.9)')
  await page.locator('.play').click()
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0.1)
  await page.locator('.play').click()
  assert.equal(
    await opening
      .locator('.hook-choices .chosen')
      .innerText()
      .then((v) => v.endsWith('Dos tiempos')),
    true,
  )
  assert.equal(await opening.locator('input').first().inputValue(), '2.9')
  assert.equal(await style('Toque').getAttribute('aria-pressed'), 'true')
  assert.equal(await music.getByRole('slider', { name: 'Bajar al hablar' }).inputValue(), '9')
  await style('Probar inicio').click()
  await page.waitForFunction(() => {
    const a = document.querySelector('audio')
    return !a.paused && a.currentTime > 0.08 && a.volume < 0.09
  })
  await page.locator('.hook.accent').waitFor()
  assert.equal(await page.locator('.hook').innerText(), 'Mira el mercado')
  await page.waitForFunction(() => {
    const v = document.querySelector('video')
    return v.paused && Math.abs(v.currentTime - 5) < 0.03
  })
  assert.equal(await page.locator('.hook').count(), 0)
  await page.locator('header .primary').click()
  await page.locator('.drawer').waitFor()
  let bootLoads = 0
  const trackLoad = (req) => {
    if (req.method() === 'GET' && new URL(req.url()).pathname === '/api/projects/' + originalID)
      bootLoads++
  }
  page.on('request', trackLoad)
  await page.reload()
  await page.locator('.exports').click()
  await page.locator('.drawer').waitFor()
  const exportLink = page.locator('.links a').first()
  await exportLink.waitFor({ timeout: 60000 })
  page.off('request', trackLoad)
  assert.equal(bootLoads, 1)
  const result = await page.request.get(await exportLink.evaluate((a) => a.href))
  assert.equal(result.status(), 200)
  assert.ok((await result.body()).length > 1000)
  await page.keyboard.press('Escape')
  const batch = page.locator('.batch')
  await page.locator('.batch-open').click()
  await batch.locator('.brief > summary').click()
  await batch.getByLabel('Campaña', { exact: true }).fill('Sample')
  await batch.getByLabel('Marca', { exact: true }).check()
  await batch.getByRole('button', { name: 'Guardar perfil' }).click()
  await batch.getByText('Revisar marca').first().waitFor()
  await page.waitForFunction(() => document.querySelector('.batch video')?.readyState >= 1)
  assert.equal(
    await batch.locator('video').evaluate((v) => getComputedStyle(v).objectFit),
    'contain',
  )
  assert.equal(await copy.locator('input').inputValue(), 'A new post')
  await batch.getByRole('button', { name: 'Analizar MP4' }).click()
  await batch.locator('.meters').waitFor()
  await batch.locator('.watch select').selectOption('changes')
  await batch.locator('.watch textarea').fill('Check the mark')
  await batch.getByRole('button', { name: 'Guardar revisión' }).click()
  await batch.getByText('Revisión guardada').waitFor()
  await batch.locator('.cut.current input').check()
  await batch.locator('.pack').click()
  await batch.locator('.receipt a').waitFor()
  const zip = await page.request.get(await batch.locator('.receipt a').evaluate((el) => el.href))
  assert.equal(zip.status(), 200)
  assert((await zip.body()).includes('post.txt'))
  await batch.locator('.enqueue').click()
  await batch.getByText('Ver progreso en Exportaciones.').waitFor()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 820 })
  await page.locator('.batch-open').click()
  await batch.locator('.archives summary').click()
  assert.equal(await batch.locator('.archives a').count(), 1)
  await batch.locator('.watch textarea').waitFor()
  assert.equal(await batch.locator('.watch textarea').inputValue(), 'Check the mark')
  await batch.locator('.brief > summary').click()
  assert(await batch.evaluate((v) => v.scrollWidth <= v.clientWidth))
  await page.keyboard.press('Escape')
  await page.locator('.lang').click()
  await page.getByText('Transcript', { exact: true }).waitFor()
  await style('Card').click()
  await style('Fade').click()
  assert.equal(await page.locator('.hook').evaluate((el) => parseFloat(el.style.opacity) < 1), true)
  await page.locator('.hook.card').waitFor()
  await style('Replay opening').click()
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0.05)
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth), true)
  await page.locator('.spoken summary').click()
  await page.locator('.spoken select').first().selectOption('1500000')
  await page.getByRole('button', { name: 'Create version B' }).click()
  await page.waitForFunction(() => document.querySelector('.phrase').textContent === 'Continuamos')
  assert.equal(await page.locator('.hook').count(), 0)
  assert.equal(await page.locator('.phrase').nth(1).textContent(), 'Una frase corregida')
  assert.equal(await page.evaluate(() => document.body.scrollWidth <= innerWidth), true)
  await page.locator('.batch-open').click()
  await batch.getByRole('button', { name: 'Find moments' }).click()
  await batch.getByLabel('Combine scene cuts, visual motion and audio energy').check()
  await batch.locator('.finder input[type=search]').fill('ejemplo')
  await batch.locator('.finder button').click()
  await batch.locator('.passage-text .payoff').waitFor()
  await batch.locator('.passage input').first().check()
  await batch.getByLabel('Clip name').fill('Test selection')
  await batch.getByLabel('Opening title').fill('What changed?')
  await batch.getByRole('button', { name: 'Play cut' }).click()
  await page.waitForFunction(() => document.querySelector('.audition video').currentTime > 0.1)
  assert(await batch.evaluate((v) => v.scrollWidth <= v.clientWidth))
  await batch.locator('.production button').click()
  await batch.locator('.cut').filter({ hasText: 'Test selection' }).waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await opening.locator('textarea').inputValue(), 'What changed?')
  await page.getByTitle('New clip from playhead').click()
  await library.locator('summary').click()
  await library.locator('select').selectOption({ label: 'Interview' })
  page.once('dialog', (dialog) => dialog.accept())
  await library.getByText('To batch (2)').click()
  await page.locator('.picker select').selectOption('0')
  assert.equal(await opening.locator('textarea').inputValue(), 'What changed?')
  assert.equal(await style('#88bcff').getAttribute('aria-pressed'), 'true')
  assert.equal(await opening.locator('.accent-field select').inputValue(), '')
  assert.ok(await library.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await library.getByText('Undo style').click()
  assert.equal(await style('Basic').getAttribute('aria-pressed'), 'true')
  await page.locator('.looks').getByText('Karaoke').click()
  await emphasis.locator('select').selectOption({ label: 'ejemplo' })
  await emphasis.locator('.key-zooms').click()
  await page.locator('.zoom-detail').first().waitFor()
  assert.ok(await emphasis.locator('.key-zooms').isDisabled())
  await emphasis.locator('.word-sounds select').selectOption('auto')
  await emphasis.locator('.word-sounds button').first().click()
  await emphasis.locator('.word-sounds input').press('ArrowRight')
  assert.equal(await emphasis.locator('.word-sounds input').inputValue(), '-28')
  const inserts = page.locator('.inserts')
  await inserts.locator('input[type=file]').setInputFiles(file)
  await inserts.locator('.insert-add').click()
  await page.locator('.insert-preview').waitFor()
  assert.ok(
    await page.locator('.insert-preview').evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const picture = el.parentElement.getBoundingClientRect()
      return rect.top === picture.top && rect.height === picture.height
    }),
  )
  assert.ok(await inserts.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await inserts.getByRole('button', { name: 'Remove insert' }).click()
  assert.equal(await page.locator('.insert-preview').count(), 0)
  const director = await browser.newPage({ viewport: { width: 390, height: 820 } })
  director.on('pageerror', (e) => errors.push(e.message))
  await director.addInitScript((id) => localStorage.setItem('last', id), originalID)
  await director.goto('http://127.0.0.1:3299')
  const panel = director.locator('.direction-panel')
  await panel.locator('summary').click()
  const source = await (
    await director.request.get(
      new URL(await panel.locator('a').getAttribute('href'), director.url()).href,
    )
  ).json()
  assert.equal(source.source, originalID)
  const plan = {
    source: source.source,
    version: source.version,
    name: 'Direction',
    clips: [
      {
        start: 0,
        end: 5e6,
        title: 'Proposal',
        direction: {
          intent: 'Show the answer',
          check: 'Keep the question',
          steps: [
            { role: 'setup', cue: 0, quote: 'Una frase corregida', why: 'Opening' },
            {
              role: 'payoff',
              cue: 1,
              quote: 'Continuamos',
              why: 'Transition',
              zoom: 4,
              emphasis: true,
              sound: 'tap',
            },
          ],
        },
      },
    ],
  }
  await panel.locator('input[type=file]').setInputFiles({
    name: 'proposal.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(plan)),
  })
  await panel.locator('.cue-play').last().click()
  await director.waitForFunction(() => document.querySelector('video').currentTime > 0.75)
  assert.notEqual(await director.evaluate(() => localStorage.getItem('last')), originalID)
  assert.equal(await director.locator('.direction-tick').count(), 2)
  assert.equal(await director.locator('.zoom-span').count(), 1)
  await panel.locator('input[type=checkbox]').uncheck()
  assert.equal(await director.locator('.zoom-span').count(), 0)
  assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await director.close()
  const overlayA = join(temp, 'overlay-a.png')
  const overlayB = join(temp, 'overlay-b.png')
  for (const [png, color] of [
    [overlayA, 'red@0.25'],
    [overlayB, 'blue@0.25'],
  ])
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=' + color + ':s=1080x1920,format=rgba',
      '-frames:v',
      '1',
      '-threads',
      '1',
      png,
    ])
  const regOverlay = (png) =>
    JSON.parse(
      execFileSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', 'overlay', png], {
        env: { ...process.env, FRAMECOOK_HOME: join(temp, '.framecook') },
        encoding: 'utf8',
      }),
    ).overlay
  const hashA = regOverlay(overlayA)
  const hashB = regOverlay(overlayB)
  const overlayPage = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  overlayPage.on('pageerror', (e) => errors.push(e.message))
  await overlayPage.addInitScript((id) => localStorage.setItem('last', id), originalID)
  await overlayPage.goto('http://127.0.0.1:3299')
  const proj = await (
    await overlayPage.request.get('http://127.0.0.1:3299/api/projects/' + originalID)
  ).json()
  await overlayPage.request.patch('http://127.0.0.1:3299/api/projects/' + originalID, {
    data: {
      version: proj.version,
      campaign: { ...proj.campaign, requireTitle: true, requireLogo: true },
      clips: [{ ...proj.clips[0], hook: '', overlay: hashA }],
    },
  })
  await overlayPage.reload()
  const layer = overlayPage.locator('.overlay-layer')
  await layer.waitFor()
  await layer.getByRole('button', { name: 'Marca', exact: true }).click()
  await overlayPage.locator('.save').click()
  await overlayPage.waitForFunction(() => document.querySelector('.save').disabled)
  await overlayPage.locator('.batch-open').click()
  await overlayPage.locator('.batch').getByText('Falta cartel').first().waitFor()
  await overlayPage.keyboard.press('Escape')
  await layer.getByRole('button', { name: 'Ambos', exact: true }).click()
  await overlayPage.locator('.save').click()
  await overlayPage.waitForFunction(() => document.querySelector('.save').disabled)
  await overlayPage.locator('.batch-open').click()
  await overlayPage.locator('.batch .cut').first().waitFor()
  assert.equal(await overlayPage.locator('.batch .cut strong').count(), 0)
  await overlayPage.keyboard.press('Escape')
  const latest = await (
    await overlayPage.request.get('http://127.0.0.1:3299/api/projects/' + originalID)
  ).json()
  await overlayPage.request.patch('http://127.0.0.1:3299/api/projects/' + originalID, {
    data: {
      version: latest.version,
      clips: [{ ...latest.clips[0], overlay: hashB }],
    },
  })
  await overlayPage.reload()
  await layer.getByText('La capa cambió. Confirma de nuevo qué contiene.').waitFor()
  await overlayPage.locator('.lang').click()
  await layer.getByText('Overlay changed. Confirm its contents again.').waitFor()
  await overlayPage.setViewportSize({ width: 390, height: 820 })
  assert.ok(await layer.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.equal(
    await overlayPage.evaluate(() => document.body.scrollWidth <= window.innerWidth),
    true,
  )
  await overlayPage.locator('.batch-open').click()
  const overlayBatch = overlayPage.locator('.batch')
  await overlayBatch.getByText('Verify overlay').first().waitFor()
  await overlayBatch.locator('.brief > summary').click()
  await overlayBatch.locator('.post-rules summary').click()
  await overlayBatch.getByLabel('Post title prefix').fill('Host')
  await overlayBatch.getByLabel('Allowed verbs').fill('explains, shows')
  await overlayBatch.getByLabel('Required source').fill('Interview')
  await overlayBatch.getByLabel('Required hashtags').fill('demo')
  await overlayBatch.getByLabel('Final mention').fill('host')
  await overlayBatch.getByLabel('Strict title template').check()
  assert.ok(await overlayBatch.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await overlayBatch.getByRole('button', { name: 'Save profile' }).click()
  await overlayBatch.locator('.cut .copy-flags').first().waitFor()
  await overlayBatch.getByText('Verify on the platform that @host is clickable.').waitFor()
  await overlayPage.keyboard.press('Escape')
  await overlayPage.setViewportSize({ width: 1280, height: 800 })
  await layer.getByRole('button', { name: 'Both', exact: true }).click()
  const overlayCopy = overlayPage.locator('.copy-editor')
  await overlayCopy.locator('summary').click()
  await overlayCopy.locator('.copy-flags').waitFor()
  await overlayCopy.locator('input').fill('Host explains the setup')
  await overlayCopy.locator('textarea').first().fill('From Interview @host')
  await overlayCopy.locator('textarea').last().fill('#demo')
  await overlayCopy.locator('.copy-flags').waitFor()
  await overlayCopy.locator('input').fill('Host explains the setup in Interview @host')
  assert.equal(await overlayCopy.locator('.copy-flags').count(), 0)
  await overlayPage.locator('.save').click()
  await overlayPage.waitForFunction(() => document.querySelector('.save').disabled)
  await overlayPage.locator('.batch-open').click()
  await overlayBatch.locator('.cut').first().waitFor()
  assert.equal(await overlayBatch.locator('.cut strong').count(), 0)
  assert.equal(await overlayBatch.locator('.cut .copy-flags').count(), 0)
  await overlayPage.keyboard.press('Escape')
  // Non-linear segment assembly: split at cue 2, reorder teaser to start, audition join, verify mobile.
  await overlayPage.locator('.phrase').nth(1).click()
  await overlayPage.locator('.seg-split').click()
  await overlayPage.locator('.seg-row').nth(1).waitFor()
  await overlayPage.getByRole('button', { name: 'Move segment up 2' }).click()
  assert.equal(await overlayPage.locator('.seg-order').count(), 2)
  assert.equal(await overlayPage.locator('.preview-mode').getAttribute('aria-pressed'), 'true')
  await overlayPage.locator('.seg-join').first().click()
  await overlayPage.waitForFunction(
    () => document.querySelector('.preview.composed video')?.paused === false,
  )
  assert.equal(
    await overlayPage
      .locator('.preview img, .preview .caption, .preview .hook, .preview canvas')
      .count(),
    0,
  )
  await overlayPage.locator('.play').click()
  await overlayPage.locator('.preview-mode').click()
  await overlayPage.locator('.preview.composed').waitFor({ state: 'detached' })
  await overlayPage.setViewportSize({ width: 390, height: 820 })
  assert.ok(
    await overlayPage.locator('.segments-panel').evaluate((el) => el.scrollWidth <= el.clientWidth),
  )
  await overlayPage.locator('.save').click()
  await overlayPage.waitForFunction(() => document.querySelector('.save').disabled)
  // Layout framing modes (Fit + blur, Split) and platform safe-area guides on desktop + mobile.
  await overlayPage.locator('.layout-choices').getByRole('button', { name: 'Fit + blur' }).click()
  await overlayPage.locator('.picture.fit-view canvas.bg-blur').waitFor()
  assert.equal(await overlayPage.locator('.picture video').count(), 1)
  await overlayPage.locator('.layout-choices').getByRole('button', { name: 'Split', exact: true }).click()
  await overlayPage.locator('.picture.split-view canvas.split-bottom').waitFor()
  assert.ok(
    await overlayPage.locator('.picture.split-view').evaluate((el) => {
      const top = el.querySelector('.source-video').getBoundingClientRect()
      const bottom = el.querySelector('.split-bottom').getBoundingClientRect()
      return top.bottom === bottom.top && top.height === bottom.height
    }),
  )
  await overlayPage.locator('.layout-choices').getByRole('button', { name: 'Split + image' }).click()
  await overlayPage.locator('.split-photo-panel').waitFor()
  await overlayPage.locator('.split-photo-panel input[type=file]').setInputFiles(panelPng)
  await overlayPage.locator('.picture.split-photo-view img.split-photo').waitFor()
  await overlayPage.waitForFunction(() => {
    const img = document.querySelector('.picture.split-photo-view img.split-photo')
    return img && img.complete && img.naturalWidth > 0
  })
  assert.ok(
    await overlayPage.locator('.picture.split-photo-view').evaluate((el) => {
      const top = el.querySelector('.source-video').getBoundingClientRect()
      const bottom = el.querySelector('.split-photo').getBoundingClientRect()
      return (
        Math.abs(top.bottom - bottom.top) < 1 &&
        Math.abs(top.height - bottom.height) < 1 &&
        Math.abs(top.width - bottom.width) < 1
      )
    }),
  )
  await overlayPage
    .locator('.layout-choices')
    .getByRole('button', { name: 'Split', exact: true })
    .click()
  await overlayPage.locator('.safe-choices').getByRole('button', { name: 'TikTok' }).click()
  await overlayPage.locator('.safe-guide').waitFor()
  assert.equal(
    await overlayPage.evaluate(() => document.body.scrollWidth <= window.innerWidth),
    true,
  )
  await overlayPage.locator('.save').click()
  await overlayPage.waitForFunction(() => document.querySelector('.save').disabled)
  // Verifiable subtitles: provenance badge, loop button, per-word nudge -> Manual, burned-in text check.
  await overlayPage.locator('.cue .provenance').first().waitFor()
  await overlayPage.locator('.cue .edit').first().click()
  await overlayPage.locator('.loop-btn').click()
  await overlayPage.locator('.loop-btn').click()
  await overlayPage.locator('.word-nudge button').first().click()
  await overlayPage.locator('.cue .provenance.manual').first().waitFor()
  await overlayPage.locator('.cue .edit').first().click()
  await overlayPage.locator('.scan-text').click()
  await overlayPage
    .locator('.embedded-check')
    .getByText(/burned-in text/i)
    .waitFor()
  await overlayPage.locator('.save').click()
  await overlayPage.waitForFunction(() => document.querySelector('.save').disabled)
  // A/B comparator tab inside Batch + Hook Lab single-variable variant creation (desktop + mobile layout check).
  await overlayPage.locator('.batch-open').click()
  await overlayBatch.getByRole('button', { name: 'Compare A/B' }).click()
  await overlayBatch.locator('.compare-empty, .compare-panel').first().waitFor()
  await overlayBatch.getByLabel('Hook template').selectOption('kinetic')
  await overlayBatch.getByText('Enable the opening title to test this variant.').waitFor()
  await overlayBatch.getByLabel('Hook template').selectOption('')
  await overlayBatch.getByLabel('Alternative hook').fill('Alternative hook B?')
  await overlayBatch.getByLabel('Hook sound').selectOption('ding')
  await overlayBatch.getByText('Change only the hook or only the sound.').waitFor()
  assert.ok(await overlayBatch.locator('.lab-create').isDisabled())
  await overlayBatch.getByLabel('Hook sound').selectOption('')
  await overlayBatch.locator('.lab-create').click()
  await overlayBatch.locator('.cut').nth(1).waitFor()
  assert.ok(await overlayBatch.evaluate((el) => el.scrollWidth <= el.clientWidth))
  // Manual outcome logging tab in Batch (desktop + mobile layout check).
  await overlayBatch.getByRole('button', { name: 'Outcomes' }).click()
  await overlayBatch.locator('.outcomes-panel input[type=url]').fill('https://example.com/post/1')
  await overlayBatch.getByLabel('Views 24h').fill('900')
  await overlayBatch.getByRole('button', { name: 'Save outcome' }).click()
  await overlayBatch.locator('.outcome-row').first().waitFor()
  assert.ok(await overlayBatch.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await overlayPage.keyboard.press('Escape')
  // Laptop edit proxy toggle in clipbar.
  await overlayPage.locator('.proxy-toggle').click()
  await overlayPage.waitForFunction(
    () => document.querySelector('.proxy-toggle')?.getAttribute('aria-pressed') === 'true',
  )
  await overlayPage.locator('.proxy-toggle').click()
  // Platform-tailored post drafts: >100-char Shorts warning, per-platform override, reload persistence on mobile + desktop.
  await overlayCopy
    .locator('input')
    .first()
    .fill('Host explains ' + 'details '.repeat(14).trim())
  await overlayCopy.locator('.platform-tabs').getByRole('tab', { name: 'Shorts' }).click()
  await overlayCopy
    .locator('.platform-warn')
    .getByText('Title exceeds 100 characters on Shorts')
    .waitFor()
  await overlayCopy.locator('.platform-customize').click()
  await overlayCopy
    .locator('.platform-override input')
    .fill('Host explains the short setup in Interview @host')
  assert.equal(await overlayCopy.locator('.platform-warn').count(), 0)
  assert.ok(await overlayCopy.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.equal(
    await overlayPage.evaluate(() => document.body.scrollWidth <= window.innerWidth),
    true,
  )
  await overlayPage.locator('.save').click()
  await overlayPage.waitForFunction(() => document.querySelector('.save').disabled)
  await overlayPage.setViewportSize({ width: 1280, height: 800 })
  await overlayPage.reload()
  await overlayCopy.locator('summary').click()
  await overlayCopy.locator('.platform-tabs').getByRole('tab', { name: 'Shorts' }).click()
  assert.equal(
    await overlayCopy.locator('.platform-override input').inputValue(),
    'Host explains the short setup in Interview @host',
  )
  assert.ok(await overlayCopy.evaluate((el) => el.scrollWidth <= el.clientWidth))
  // Voice polish, expanded SFX and one-click pause tightener on desktop + mobile.
  await overlayPage.locator('.voice-polish').getByRole('button', { name: 'Punch' }).click()
  assert.equal(
    await overlayPage
      .locator('.voice-polish')
      .getByRole('button', { name: 'Punch' })
      .getAttribute('aria-pressed'),
    'true',
  )
  await overlayPage.locator('.opening').getByRole('button', { name: 'Whoosh', exact: true }).click()
  await overlayPage.locator('.save').click()
  await overlayPage.waitForFunction(() => document.querySelector('.save').disabled)
  await overlayPage.locator('.seg-tighten').click()
  await overlayPage.locator('.seg-note, .seg-proposal').first().waitFor()
  // Per-shot dynamic layout switch: keep opening as Split, switch a later shot to Vertical.
  await overlayPage.locator('.phrase').nth(2).click()
  await overlayPage.getByRole('button', { name: 'New shot' }).click()
  await overlayPage.locator('.layout-choices').getByRole('button', { name: 'Vertical' }).click()
  assert.equal(await overlayPage.locator('.picture.split-view').count(), 0)
  await overlayPage.locator('.shot-pills button').first().click()
  await overlayPage.locator('.picture.split-view').waitFor()
  // Viral caption theme, top retention bar and mid-clip callout preview on desktop + mobile.
  await overlayPage.locator('.theme-choices').getByRole('button', { name: 'Pill' }).click()
  await overlayPage.locator('.caption.theme-pill').waitFor()
  await overlayPage.locator('.progress-toggle input').check()
  await overlayPage.locator('.retention-bar').waitFor()
  const callouts = overlayPage.locator('.callouts-panel')
  await callouts.locator('summary').click()
  await callouts.getByLabel('Headline').fill('$40M')
  await callouts.getByLabel('Subtext (optional)').fill('in 48h')
  await callouts.locator('.callout-add').click()
  await overlayPage.locator('.callout-card.callout-stat').waitFor()
  await overlayPage.locator('.save').click()
  await overlayPage.waitForFunction(() => document.querySelector('.save').disabled)
  await overlayPage.setViewportSize({ width: 390, height: 820 })
  assert.ok(await callouts.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.equal(
    await overlayPage.evaluate(() => document.body.scrollWidth <= window.innerWidth),
    true,
  )
  await overlayPage.close()
  const montage = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  montage.on('pageerror', (e) => errors.push(e.message))
  await montage.addInitScript((id) => {
    localStorage.setItem('last', id)
    localStorage.setItem('lang', 'en')
  }, originalID)
  await montage.goto('http://127.0.0.1:3299')
  await montage.locator('.monitor').waitFor()
  const form = montage.locator('.montage')
  for (const variant of [false, true]) {
    const layers = montage.locator('.layers-panel')
    await layers.locator('summary').click()
    await layers.getByRole('button', { name: 'Motion', exact: true }).click()
    assert.equal(await layers.getByLabel(/Duration/).getAttribute('min'), '0.2')
    assert.ok(await layers.evaluate((el) => el.scrollWidth <= el.clientWidth))
    await layers.locator('summary').click()
    await montage.locator('button.project').click()
    await form.locator('summary').click()
    if (!variant) {
      await form.getByLabel('In (s)').fill('0')
      await form.getByLabel('Out (s)').fill('0.8')
      await form.getByText('+ Shot').click()
      await form.getByText('+ Voice').click()
      await form.getByLabel('Mute').first().check()
      await form.getByLabel('Move up').last().click()
    } else {
      await form.getByLabel('Focus X %').first().fill('25')
      await form.getByText('Create variant').waitFor()
      await form.getByLabel('End X %').first().fill('85')
      await form.getByLabel('Speed ×').first().fill('0.5')
      await form.getByLabel('Saved edits').selectOption('shots')
      await form.getByText('Create variant').waitFor()
    }
    assert.ok(await form.evaluate((el) => el.scrollWidth <= el.clientWidth))
    const response = montage.waitForResponse((res) => res.url().endsWith('/api/montages'))
    await form.locator('.assemble').click()
    const result = await (await response).json()
    assert.equal(
      result.project?.duration,
      variant ? 2800000 : 1800000,
      JSON.stringify(result.error),
    )
    if (variant) {
      assert.equal(result.project.montage.from.retime, 'shots')
      assert.equal(result.project.montage.picture[0].endX, 85)
      assert.equal(result.project.clips[0].end, 2800000)
    }
    assert.equal(result.cache.hits, variant ? 1 : 0)
    await form.waitFor({ state: 'detached' })
    await montage.setViewportSize({ width: 390, height: 820 })
  }
  await montage.close()
  assert.deepEqual(errors, [])
  console.log(
    'Passed import, correction, playback, music, background export, campaign review, download and mobile layout.',
  )
} finally {
  await browser?.close()
  if (server.exitCode === null) {
    server.kill('SIGTERM')
    await once(server, 'exit')
  }
  await rm(temp, { recursive: true, force: true })
}
