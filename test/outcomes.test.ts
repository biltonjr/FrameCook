import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { application } from '../src/server/app.ts'
import { summarizeOutcomes } from '../src/outcomes.ts'

test('record manual per-version outcomes separating MCP approval from platform analytics', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fc-outcomes-'))
  const { app, store } = application(root, 0)
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const addr = server.address()
    assert(addr && typeof addr === 'object')
    const base = 'http://127.0.0.1:' + addr.port + '/api/'
    store.create({
      id: 'out-proj',
      version: 1,
      name: 'Demo',
      duration: 5e6,
      width: 1280,
      height: 720,
      cues: [],
      clips: [{ title: 'Cut 1', start: 0, end: 2e6, x: 50, style: 'off', position: 20, hook: '' }],
    })
    // Reject non-http URLs and invalid retention.
    const bad = await fetch(base + 'projects/out-proj/outcomes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 1,
        clip: 0,
        url: 'javascript:alert(1)',
        campaign: 'Series',
        platform: 'tiktok',
        publishedDate: '2026-12-13',
      }),
    })
    assert.equal(bad.status, 400)

    const create = async (payload: object) =>
      fetch(base + 'projects/out-proj/outcomes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

    const r1 = await create({
      version: 1,
      clip: 0,
      url: 'https://example.com/clip/1',
      campaign: 'Series A',
      platform: 'tiktok',
      publishedDate: '2026-12-10',
      approval: 'approved',
      approvalSource: 'mcp',
      views24h: 1200,
      views72h: 3500,
      retentionPct: 42.5,
      notes: 'First post',
    })
    assert.equal(r1.status, 201)
    const first = await r1.json()
    // Single sample must not report summary medians (no single-post causality).
    const one = await (await fetch(base + 'projects/out-proj/outcomes')).json()
    assert.equal(one.items.length, 1)
    assert.equal(one.summary.caution, 'DO_NOT_INFER_CAUSALITY_FROM_SINGLE_POST')
    assert.equal(one.summary.medians.views24h, null)
    assert.deepEqual(one.summary.byApprovalSource, { mcp: 1, manual: 0 })

    // Add 2 more outcomes (including a rejected clip with rejection reason).
    const r2 = await create({
      version: 1,
      clip: 0,
      url: 'https://example.com/clip/2',
      campaign: 'Series A',
      platform: 'reels',
      publishedDate: '2026-12-11',
      approval: 'rejected',
      approvalSource: 'mcp',
      rejectionReason: 'Title format mismatch',
      views24h: 400,
      views72h: 900,
      retentionPct: 28,
    })
    assert.equal(r2.status, 201)
    const r3 = await create({
      version: 1,
      clip: 0,
      url: 'https://example.com/clip/3',
      campaign: 'Series A',
      platform: 'shorts',
      publishedDate: '2026-12-12',
      approval: 'approved',
      approvalSource: 'manual',
      views24h: 2400,
      views72h: 5000,
      retentionPct: 55,
    })
    assert.equal(r3.status, 201)
    const all = await (await fetch(base + 'projects/out-proj/outcomes')).json()
    assert.equal(all.summary.total, 3)
    assert.equal(all.summary.approved, 2)
    assert.equal(all.summary.rejected, 1)
    assert.deepEqual(all.summary.byApprovalSource, { mcp: 2, manual: 1 })
    assert.deepEqual(all.summary.medians, { views24h: 1200, views72h: 3500, retentionPct: 42.5 })
    assert.equal(summarizeOutcomes(all.items).medians.views72h, 3500)

    // Update and delete an outcome.
    const upd = await fetch(base + 'projects/out-proj/outcomes/' + first.id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        version: 1,
        clip: 0,
        url: 'https://example.com/clip/1',
        campaign: 'Series A',
        platform: 'tiktok',
        publishedDate: '2026-12-10',
        approval: 'approved',
        approvalSource: 'mcp',
        views24h: 1200,
        views72h: 4100,
        retentionPct: 44,
      }),
    })
    assert.equal(upd.status, 200)
    assert.equal((await upd.json()).views72h, 4100)
    const del = await fetch(base + 'projects/out-proj/outcomes/' + first.id, { method: 'DELETE' })
    assert.equal(del.status, 200)
    assert.equal((await (await fetch(base + 'projects/out-proj/outcomes')).json()).items.length, 2)

    // Cross-project insights API supports filters and rejects invalid enum queries.
    const insAll = await (await fetch(base + 'insights')).json()
    assert.equal(insAll.overall.totalOutcomes, 2)
    assert.equal(insAll.overall.sparse, true)
    assert.equal(insAll.overall.audience.medians.retentionPct, null)
    const insFiltered = await (await fetch(base + 'insights?platform=shorts')).json()
    assert.equal(insFiltered.overall.totalOutcomes, 1)
    assert.equal(insFiltered.byPlatform[0].key, 'shorts')
    const insBad = await fetch(base + 'insights?niche=invalid_niche')
    assert.equal(insBad.status, 400)
  } finally {
    server.close()
    store.db.close()
    await rm(root, { recursive: true, force: true })
  }
})
