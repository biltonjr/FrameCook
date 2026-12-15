import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { panelHeight, panelWidth } from '../src/panels.ts'
import { panelFile, importPanel, listPanels, loadPanel } from '../src/server/panels.ts'
import { application } from '../src/server/app.ts'

function makeImage(path: string, args: string[]) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...args, '-frames:v', '1', path])
}

test('private bottom panels normalize to 1080x960 and reject tampering or non-images', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fc-panels-'))
  try {
    const png = join(root, 'ice.png')
    makeImage(png, [
      '-f',
      'lavfi',
      '-i',
      'color=green:s=400x300,drawbox=x=0:y=0:w=80:h=300:c=red:t=fill',
    ])
    const first = await importPanel(root, png, '  Ice lake  ')
    assert.equal(first.name, 'Ice lake')
    assert.equal(first.width, panelWidth)
    assert.equal(first.height, panelHeight)
    assert.match(first.id, /^[a-f0-9]{64}$/)
    const bytes = await loadPanel(root, first.id)
    assert.equal(bytes.readUInt32BE(16), panelWidth)
    assert.equal(bytes.readUInt32BE(20), panelHeight)
    assert.deepEqual(await listPanels(root), [first])
    // Re-importing identical pixels is idempotent and keeps a single copy.
    const again = await importPanel(root, png, 'Other name')
    assert.equal(again.id, first.id)
    assert.equal((await listPanels(root)).length, 1)

    const jpg = join(root, 'lake.jpg')
    makeImage(jpg, ['-f', 'lavfi', '-i', 'color=blue:s=1600x900'])
    const jpegPanel = await importPanel(root, jpg, 'Wide lake')
    assert.notEqual(jpegPanel.id, first.id)
    assert.equal((await listPanels(root)).length, 2)

    const webp = join(root, 'lake.webp')
    makeImage(webp, ['-f', 'lavfi', '-i', 'color=yellow:s=800x1200'])
    const webpPanel = await importPanel(root, webp, 'Tall lake')
    assert.match(webpPanel.id, /^[a-f0-9]{64}$/)

    const video = join(root, 'clip.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'color=red:s=320x240:r=25:d=1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      video,
    ])
    await assert.rejects(importPanel(root, video, 'Video'), /INVALID_MEDIA/)
    await assert.rejects(loadPanel(root, 'f'.repeat(64)), /MISSING_PANEL_IMAGE/)
    await writeFile(panelFile(root, first.id), 'tampered')
    await assert.rejects(loadPanel(root, first.id), /CHANGED_PANEL_IMAGE/)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('panel API lists, serves and uploads normalized bottom panels', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fc-panels-api-'))
  const { app, store } = application(root, 0)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const address = server.address()
    assert.ok(address && typeof address === 'object')
    const base = 'http://127.0.0.1:' + address.port + '/api/'
    const png = join(root, 'lake.png')
    makeImage(png, ['-f', 'lavfi', '-i', 'color=0x66ccff:s=640x480'])
    const body = new FormData()
    body.append('media', await (await import('node:fs')).openAsBlob(png), 'lake.png')
    body.append('name', 'Lago helado')
    const uploaded = await fetch(base + 'panels', { method: 'POST', body })
    assert.equal(uploaded.status, 201)
    const panel = await uploaded.json()
    assert.equal(panel.name, 'Lago helado')
    assert.equal(panel.width, 1080)
    assert.equal(panel.height, 960)
    const list = await (await fetch(base + 'panels')).json()
    assert.deepEqual(list, [panel])
    const served = await fetch(base + 'panels/' + panel.id)
    assert.equal(served.status, 200)
    assert.equal(served.headers.get('content-type'), 'image/png')
    const bytes = Buffer.from(await served.arrayBuffer())
    assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a')
    assert.equal((await fetch(base + 'panels/' + 'f'.repeat(64))).status, 400)
    assert.equal((await fetch(base + 'panels/not-a-hash')).status, 400)
  } finally {
    server.close()
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})
