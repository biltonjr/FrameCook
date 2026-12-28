import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, symlink, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { application } from '../src/server/app.ts'
import { motionReady, composition } from '../src/server/graphics.ts'
import { renderScene, checkoutScene } from '../src/server/scenes.ts'

test('scene sources reject links, traversal and recursive workspaces', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'fc-src-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  const project = join(home, 'edit')
  await mkdir(project)
  await symlink('/etc/hosts', join(project, 'index.html'))
  await assert.rejects(renderScene(home, project, {}), /UNSAFE_SCENE_FILE/)
  await assert.rejects(renderScene(home, home, {}), /USE_DEDICATED_SCENE_DIRECTORY/)
  await assert.rejects(checkoutScene(home, '../bad', project))
})

test(
  'agent edits a native HyperFrames project, reuses it and replaces one pinned layer',
  { skip: !motionReady() },
  async (t) => {
    const home = await mkdtemp(join(tmpdir(), 'fc-scenes-'))
    const { app, store } = application(home, 0)
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(async () => {
      server.close()
      store.db.close()
      await rm(home, { recursive: true, force: true })
    })
    const address = server.address()
    assert(address && typeof address === 'object')
    const env = { ...process.env, PORT: String(address.port), FRAMECOOK_HOME: home }
    async function fc(...args: string[]) {
      const { stdout } = await promisify(execFile)(
        process.execPath,
        ['--import', 'tsx', 'src/cli.ts', ...args],
        { env },
      )
      return JSON.parse(stdout)
    }
    const id = randomUUID()
    const p = store.create({
      id,
      name: 'Studio',
      version: 1,
      width: 320,
      height: 180,
      duration: 2000000,
      cues: [],
      clips: [
        { title: 'Demo', start: 0, end: 2000000, x: 50, style: 'off', position: 22, hook: 'A' },
      ],
    })
    const dir = join(home, 'native')
    await mkdir(join(dir, 'assets'), { recursive: true })
    await writeFile(
      join(dir, 'index.html'),
      composition(
        '<link rel="stylesheet" href="assets/title.css"><script>window.drawFrame=()=>{}</script>',
        320,
        180,
        12,
        {},
      ),
    )
    const css = 'main{background:#1395ee}'
    await writeFile(join(dir, 'assets/title.css'), css)
    const apply = (folder: string, v: number) =>
      fc('motion-render', folder, '--attach=' + id + ':' + v + ':0:label')
    const first = await apply(dir, 1)
    assert.equal(first.version, 2)
    assert.equal(first.duration, 400000)
    assert.equal(first.cached, false)
    assert.equal(store.read(id).clips[0].layers![0].scene, first.scene)
    await assert.rejects(apply(dir, 1), /CONFLICT/)
    const fork = join(home, 'fork')
    await fc('motion-source', first.scene, fork)
    assert.equal(await readFile(join(fork, 'assets/title.css'), 'utf8'), css)
    await assert.rejects(fc('motion-source', first.scene, fork), /EEXIST/)
    const again = await apply(fork, 2)
    assert.equal(again.cached, true)
    assert.equal(again.version, 2)
    await writeFile(join(fork, 'assets/title.css'), 'main{background:#ff5544}')
    const b = await apply(fork, 2)
    assert.equal(b.version, 3)
    assert.notEqual(b.scene, first.scene)
    assert.notEqual(b.id, first.id)
    assert.equal(store.read(id, 2).clips[0].layers![0].asset, first.id)
    assert.equal(store.read(id).clips[0].hook, p.clips[0].hook)
    assert.equal(store.read(id).clips[0].layers!.length, 1)
  },
)
