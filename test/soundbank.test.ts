import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { soundbank } from '../src/server/soundbank.ts'

test('offline soundbank searches by intent and writes distinct repeatable WAVs', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-sounds-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  assert.deepEqual(soundbank(['REVELACION']), soundbank(['reveal']))
  assert.deepEqual(soundbank(['unknown']), [])
  const list = soundbank([])
  assert.ok(Array.isArray(list) && list.length >= 2)
  assert.equal(new Set(list.map((p) => p.id)).size, list.length)
  const files = []
  for (const preset of list) {
    const file = join(dir, preset.id + '.wav')
    const options = preset.importAs === 'music' ? ['4'] : []
    const result = soundbank([preset.id, file, ...options])
    assert.ok(!Array.isArray(result))
    assert.equal(result.importAs, preset.importAs)
    assert.ok(result.cueUs >= 0 && result.cueUs < result.duration)
    const bytes = readFileSync(file)
    assert.equal(bytes.length, 44 + Math.round((result.duration * 48000) / 1e6) * 2)
    assert.ok(bytes.subarray(44).some((x) => x !== 0))
    for (const other of files) assert.ok(!bytes.equals(other))
    files.push(bytes)
    soundbank([preset.id, file + '.wav', ...options])
    assert.deepEqual(bytes, readFileSync(file + '.wav'))
    assert.throws(() => soundbank([preset.id, file, ...options]), /EEXIST/)
  }
  const file = join(dir, 'invalid.wav')
  assert.throws(() => soundbank(['constructor', file]), /INVALID_SOUND_PRESET/)
  assert.throws(() => soundbank(['impact', file, '2']), /INVALID_SOUND_PRESET/)
  assert.throws(() => soundbank(['impact', file + '.mp3']), /EXPECTED_WAV_PATH/)
})

test('sweeps crest near their advertised synchronization point', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-lead-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const id of ['sweep', 'suspense']) {
    const file = join(dir, id + '.wav')
    const take = soundbank([id, file])
    assert.ok(!Array.isArray(take))
    const wav = readFileSync(file)
    let max = 0,
      peak = 0
    for (let i = 44; i < wav.length; i += 2) {
      const level = Math.abs(wav.readInt16LE(i))
      if (level > max) {
        max = level
        peak = (i - 44) / 2 / 48000
      }
    }
    assert.ok(Math.abs(peak - take.cueUs / 1e6) < 0.1)
  }
})

test('scores fade out at the requested duration and reject unbounded lengths', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fc-score-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const file = join(dir, 'song.wav')
  for (const seconds of ['1.99', 'NaN', '121', 'Infinity'])
    assert.throws(() => soundbank(['reunion', file, seconds]), /INVALID_SCORE_DURATION/)
  const take = soundbank(['reunion', file, '4.125'])
  assert.ok(!Array.isArray(take))
  assert.equal(take.duration, 4125000)
  assert.equal(take.importAs, 'music')
  const wav = readFileSync(file)
  assert.equal(wav.readInt16LE(wav.length - 2), 0)
})

test('intent search pairs sound effects with scores in both languages', () => {
  for (const [term, expected] of [
    ['TENSIÓN', 'countdown'],
    ['speed', 'pursuit'],
    ['descubrimiento', 'horizon'],
  ]) {
    const matches = soundbank([term])
    assert.ok(Array.isArray(matches))
    assert.ok(matches.some((p) => p.importAs === 'music' && p.id === expected))
    assert.ok(matches.some((p) => p.importAs === 'sound'))
  }
})
