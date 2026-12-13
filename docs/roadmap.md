# FrameCook roadmap

The eight stages below follow the path of a recording through the editor. Several stages already work. Their order describes the editing workflow, not a release schedule.

| Stage | Available today | Planned work |
| --- | --- | --- |
| 1. Source and rules | Local sources, versioned edits and private campaign profiles | Compare a saved profile with an updated brief before reuse. |
| 2. Transcription | SRT and WebVTT import, audio blocks and stitching | Show timing provenance and uncertain joins in the editor. |
| 3. Editorial selection | Transcript context and selection skills for an active agent session | Collect draft proposals with source evidence and reasons to reject duplicates. |
| 4. Candidate checks | Word alignment, context, overlap and timing warnings | Bring each warning to the exact line or frame in the review queue. |
| 5. Editing and graphics | Shot framing, spoken openings, timed zooms and title entrances | Evaluate a cached, optional Remotion layer after the [prototype](adr/0004-graphics-benchmark.md). |
| 6. Captions and sound | Word highlights, artwork, accents and optional music with speech ducking | Compare final loudness and peaks across a batch. |
| 7. Review | Batch playback, campaign checks, notes, review time and individual decisions | Connect render audits to batch warnings. |
| 8. Delivery | Queued MP4, ASS and SRT exports | Bundle selected versions, source notes, draft titles and unresolved checks for manual publication. |

## Next milestones

1. **Deliver a selected batch.** Collect chosen MP4s, source notes, draft titles and unresolved campaign checks in a private folder. Require manual publication.
2. **Check sound and timing.** Surface existing audit results alongside the campaign rules. Link timing warnings to the affected cues.
3. **Test graphics reuse.** Reuse the same animated opening across different mixes. Measure the cost of a cache hit before committing to a Studio integration. Keep the [existing renderer](adr/0003-opening-edits.md) available.
