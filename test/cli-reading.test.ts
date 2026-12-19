import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { promisify } from 'node:util'
import { application } from '../src/server/app.ts'

test('agents can resume a grounded reading without editing the source', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fc-reading-'))
  const { app, store } = application(root, 0)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const addr = server.address()
    assert(addr && typeof addr === 'object')
    const port = String(addr.port)
    const id = randomUUID()
    const file = join(root, 'plan.json')
    async function fc(op: string, ...args: string[]) {
      const { stdout } = await promisify(execFile)(
        process.execPath,
        ['--import', 'tsx', 'src/cli.ts', op, id, ...args],
        {
          env: { ...process.env, PORT: port, FRAMECOOK_HOME: root },
        },
      )
      return JSON.parse(stdout)
    }
    await writeFile(join(root, id + '.video'), 'fixture')
    const p = store.create({
      id,
      version: 1,
      name: 'Test',
      width: 320,
      height: 180,
      duration: 3e6,
      cues: [
        { start: 0, end: 1e6, text: 'Is it free?' },
        { start: 1e6, end: 2e6, text: 'Only on Sundays.' },
      ],
      clips: [{ title: 'Demo', start: 0, end: 2e6, style: 'off', position: 16, x: 50, hook: '' }],
    })
    const proposal = { version: 1, name: 'Offer', clips: p.clips }
    async function submit(op: 'produce' | 'direct', plan: object) {
      await writeFile(file, JSON.stringify(plan))
      return fc(op, file)
    }
    const directed = {
      ...proposal,
      source: id,
      clips: [
        {
          ...p.clips[0],
          direction: {
            intent: 'Preserve the exception',
            check: 'Is the qualifying line audible?',
            steps: [
              { role: 'setup', cue: 0, quote: 'Is it free?', why: 'Question' },
              { role: 'payoff', cue: 1, quote: 'Only on Sundays.', why: 'Condition' },
            ],
          },
        },
      ],
    }
    await assert.rejects(
      submit('produce', { ...proposal, requireReading: false, allowUncaptioned: true }),
      /INCOMPLETE_READING/,
    )
    await assert.rejects(submit('direct', directed), /INCOMPLETE_READING/)
    const current = await fc('reading', 'next')
    assert.equal(current.stage, 'reading')
    assert.equal(current.cues.length, 2)
    assert.equal((await fc('reading')).reviewedCues, 0)
    await assert.rejects(fc('reading', '1'), /INVALID_BLOCK/)
    const note = {
      block: 0,
      token: current.token,
      summary: 'Admission varies by day.',
      evidence: [{ cue: 1, quote: 'Only on Sundays.', why: 'Condition on the offer.' }],
    }
    await writeFile(file, JSON.stringify(note))
    assert.equal((await fc('reading', 'save', file)).stage, 'synthesis_due')
    await assert.rejects(fc('reading', 'save', file), /CONFLICT/)
    await assert.rejects(submit('produce', proposal), /SYNTHESIS_REQUIRED/)
    const page = await fc('reading', 'notes', '0')
    assert.equal(page.notes[0].note.summary, note.summary)
    await writeFile(
      file,
      JSON.stringify({
        token: page.token,
        overview: 'Free entry is conditional.',
        threads: [{ cues: [0, 1], connection: 'Question and qualification.' }],
      }),
    )
    assert.equal((await fc('reading', 'synthesize', file)).stage, 'synthesized')
    assert.equal((await fc('reading', 'next')).next, null)
    assert.ok((await submit('produce', proposal)).id)
    assert.ok((await submit('direct', directed)).id)
    const revised = await fc('reading', '0')
    await writeFile(
      file,
      JSON.stringify({ ...note, token: revised.token, summary: 'Free entry only on Sunday.' }),
    )
    await fc('reading', 'save', file)
    await assert.rejects(submit('direct', directed), /SYNTHESIS_REQUIRED/)
    assert.deepEqual(store.read(id), p)
    assert.deepEqual(store.jobs(), [])
    store.change(id, { version: 1, cues: [] })
    assert.equal((await fc('reading', 'next')).stage, 'no_transcript')
    await assert.rejects(submit('produce', { ...proposal, version: 2 }), /EMPTY_TRANSCRIPT/)
    assert.ok((await submit('produce', { ...proposal, version: 2, allowUncaptioned: true })).id)
  } finally {
    server.close()
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})
