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
    const result = soundbank([preset.id, file])
    assert.ok(!Array.isArray(result))
    assert.equal(result.importAs, preset.importAs)
    assert.ok(result.cueUs >= 0 && result.cueUs < result.duration)
    const bytes = readFileSync(file)
    assert.equal(bytes.length, 44 + Math.round((result.duration * 48000) / 1e6) * 2)
    assert.ok(bytes.subarray(44).some((x) => x !== 0))
    for (const other of files) assert.ok(!bytes.equals(other))
    files.push(bytes)
    soundbank([preset.id, file + '.wav'])
    assert.deepEqual(bytes, readFileSync(file + '.wav'))
    assert.throws(() => soundbank([preset.id, file]), /EEXIST/)
  }
  const file = join(dir, 'invalid.wav')
  assert.throws(() => soundbank(['constructor', file]), /INVALID_SOUND_PRESET/)
  assert.throws(() => soundbank(['impact', file, '2']), /INVALID_SOUND_PRESET/)
  assert.throws(() => soundbank(['impact', file + '.mp3']), /EXPECTED_WAV_PATH/)
})
