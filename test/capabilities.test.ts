import assert from 'node:assert/strict'
import test from 'node:test'
import { capabilities, capabilityReport, commands } from '../src/capabilities.ts'

test('every advertised topic resolves offline and exposes its CLI commands', () => {
  const menu = capabilityReport('creative', null)
  assert.ok(menu.topics)
  const sections = menu.topics.map((topic) => capabilityReport(topic, null))
  for (const report of sections) {
    assert.ok('runtime' in report)
    assert.equal(report.runtime, null)
    assert.ok(JSON.stringify(report).length < JSON.stringify(capabilities).length / 2)
  }
  const available = JSON.stringify(sections)
  for (const usage of commands) assert.ok(available.includes(usage), usage)
  assert.equal(new Set(commands).size, commands.length)
  for (const topic of ['__proto__', 'constructor', 'unknown'])
    assert.throws(() => capabilityReport(topic, null), /INVALID_ARGUMENT/)
  assert.deepEqual(capabilityReport('analysis', null), capabilityReport('inspection', null))
  assert.deepEqual(capabilityReport(undefined, null), { ...capabilities, runtime: null })
})

test('the creative menu surfaces reusable tools and preserves unknown readiness', () => {
  const menu = capabilityReport('creative', null)
  assert.ok(menu.options)
  for (const tool of [
    '@captions',
    '@lower-third',
    'gainCurve',
    'from.retime',
    'soundbank',
    'zoomBeats',
  ])
    assert.ok(
      menu.options.some((option) => option.try.includes(tool)),
      tool,
    )
  for (const option of menu.options) if ('requires' in option) assert.equal(option.ready, null)
})
