import test from 'node:test'
import assert from 'node:assert/strict'
import { levels } from '../src/audit.ts'
test('extract integrated loudness and distinguish an unavailable peak from zero', () => {
  const result = levels(
    'black_start:0 black_end:0.5\nsilence_start: 1.04\nIntegrated loudness:\n  I: -18.3 LUFS\nTrue peak:\n Peak: 0.0 dBFS',
  )
  assert.equal(result.truePeakDBFS, 0)
  assert.equal(result.integratedLUFS, -18.3)
  assert.deepEqual(result.blackFramesAtSeconds, [0])
  assert.deepEqual(result.quietAtSeconds, [1.04])
  assert.equal(levels('').truePeakDBFS, null)
})

test('decode a synthetic export and build an eight-frame review sheet', async () => {
  const { mkdtemp, mkdir, stat, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { execFileSync } = await import('node:child_process')
  const { randomUUID } = await import('node:crypto')
  const { audit } = await import('../src/audit.ts')
  const home = await mkdtemp(join(tmpdir(), 'fc-audit-'))
  const id = randomUUID()
  try {
    const dir = join(home, 'exports', id)
    await mkdir(dir, { recursive: true })
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=320x180:r=10:d=1',
      '-f',
      'lavfi',
      '-i',
      'sine=duration=1',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      join(dir, 'clip.mp4'),
    ])
    const job = {
      id,
      project: 'demo',
      version: 2,
      index: 3,
      label: 'synthetic',
      progress: 100,
      status: 'done' as const,
    }
    const result = await audit(job, home)
    assert.ok((await stat(result.sheet)).size)
    assert.deepEqual([result.sampledFrames[0], result.sampledFrames.at(-1)], [0, 9])
    assert.ok(result.flags.includes('CHECK_BLACK'))
    assert.ok(result.flags.includes('VIDEO_PROFILE'))
    assert.ok(result.truePeakDBFS !== null)
    await assert.rejects(audit({ ...job, status: 'running' }, home), /JOB_NOT_READY/)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})
