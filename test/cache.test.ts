import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdir, mkdtemp, writeFile, utimes, symlink, rm, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mediaCache } from '../src/server/cache.ts'

test('prune oldest reproducible intermediates across groups only while idle', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'fc-cache-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const key = 'a'.repeat(64)
  for (const dir of ['cache/montage', 'cache/segments', 'graphics'])
    await mkdir(join(root, dir), { recursive: true })
  const old = join(root, 'cache/segments', key + '.mkv')
  const fresh = join(root, 'cache/montage', key + '.mp4')
  const media = join(root, 'graphics', 'custom.mov')
  for (const path of [old, fresh, media]) await writeFile(path, 'test')
  await symlink(media, join(root, 'graphics', key + '.mov'))
  await utimes(old, 1, 1)
  const cache = mediaCache(root, 100)
  await cache.use(async () => {
    assert.throws(() => cache.trim(0), /CACHE_BUSY/)
  })
  await cache.report()
  assert.deepEqual(await cache.trim(4), { bytes: 4, files: 1, removed: 1, freedBytes: 4 })
  assert.equal(await readFile(fresh, 'utf8'), 'test')
  assert.equal((await cache.trim(0)).files, 0)
  assert.equal(await readFile(media, 'utf8'), 'test')
})
