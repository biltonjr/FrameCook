import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { compose } from '../.agents/skills/framecook-sound-designer/scripts/compose.ts'
import { importAudio } from '../src/server/audio.ts'
import { importMusic } from '../src/server/music.ts'
import { sampleRate } from '../src/sound.ts'

function temp(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'fc-design-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  return home
}

function samples(file: string) {
  const bytes = readFileSync(file)
  const pcm = new Int16Array(bytes.buffer, bytes.byteOffset + 44, (bytes.length - 44) / 2)
  assert.equal(pcm[0], 0)
  assert.equal(pcm.at(-1), 0)
  assert.ok(pcm.some((v) => Math.abs(v) > 100))
  assert.ok(pcm.every((v) => Math.abs(v) < 28000))
  return pcm
}

test('compose CLI layers native accents with millisecond offsets and imports a timed sound', async (t) => {
  const home = temp(t)
  const file = join(home, 'two taps.wav')
  const args = ['--layer=tap,50,0', '--layer=tap,50,0', '--layer=tap,300,-10']
  const result = JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '.agents/skills/framecook-sound-designer/scripts/compose.ts',
        file,
        ...args,
      ],
      { encoding: 'utf8' },
    ),
  )
  const asset = await importAudio(home, file, 'Two taps')
  assert.equal(result.importAs, 'sound')
  assert.equal(result.duration, 420000)
  assert.equal(asset.duration, result.duration)
  const pcm = samples(file)
  assert.ok(pcm.subarray(0, sampleRate * 0.05).every((x) => x === 0))
  assert.ok(pcm.subarray(sampleRate * 0.05, sampleRate * 0.17).some((x) => x !== 0))
  assert.ok(pcm.subarray(sampleRate * 0.17, sampleRate * 0.3).every((x) => x === 0))
  assert.ok(pcm.subarray(sampleRate * 0.3).some((x) => x !== 0))
  const take = join(home, 'take.wav')
  compose([take, ...args])
  assert.deepEqual(readFileSync(file), readFileSync(take))
  assert.throws(() => compose([file, '--layer=pop,0,-10']), /EEXIST/)
  assert.deepEqual(readFileSync(file), readFileSync(take))
})

test('each bed can be imported as music and its duration, tempo and pitch can be directed', async (t) => {
  const home = temp(t)
  const ids = new Set<string>()
  for (const style of ['warm', 'playful', 'pulse']) {
    const file = join(home, style + '.wav')
    const args = ['--bed=' + style, '--seconds=2.125']
    const result = compose([file, ...args])
    assert.equal(result.importAs, 'music')
    const track = await importMusic(home, file, style, 'neutral')
    assert.equal(track.duration, 2125000)
    assert.equal(track.duration, result.duration)
    ids.add(track.id)
    const pcm = samples(file)
    for (const option of ['--bpm=156', '--transpose=-3']) {
      const take = join(home, style + option + '.wav')
      compose([take, ...args, option])
      assert.ok(samples(take).some((v, i) => v !== pcm[i]))
    }
  }
  assert.equal(ids.size, 3)
})

test('invalid or mixed recipes fail before creating audio', (t) => {
  const file = join(temp(t), 'bad.wav')
  for (const args of [
    ['--layer=noise,0,0'],
    ['--layer=hit,-3,0'],
    ['--layer=ding,1,3'],
    ['--layer=pop,0,-5', '--bed=warm'],
    ['--bed=pulse', '--seconds=99999'],
    ['--bed=pulse', '--seconds=2', '--bpm=0'],
    ['--bed=warm'],
  ]) {
    assert.throws(() => compose([file, ...args]))
    assert.equal(existsSync(file), false)
  }
})
