# FrameCook roadmap

The eight stages below follow the path of a recording through the editor. Several stages already work. Their order describes the editing workflow, not a release schedule.

| Stage | Available today | Planned work |
| --- | --- | --- |
| 1. Source and rules | Local sources, versioned edits and private campaign profiles | Compare a saved profile with an updated brief before reuse. |
| 2. Transcription | SRT and WebVTT import, audio blocks and stitching | Show timing provenance and uncertain joins in the editor. |
| 3. Editorial selection | Local moment search, source context, agent plans and independent draft projects | Compare proposals by takeaway and collect reasons to reject duplicates. |
| 4. Candidate checks | Word alignment, context, overlap and replayable timing warnings | Link missing context to the original interview. |
| 5. Editing and graphics | Shot framing, spoken openings, timed zooms and title entrances | Evaluate a cached, optional Remotion layer after the [prototype](adr/0004-graphics-benchmark.md). |
| 6. Captions and sound | Word highlights, artwork, accents and optional music with speech ducking | Preview a common playback level across drafts. |
| 7. Review | Batch playback, campaign checks, render audits, notes, review time and individual decisions | Compare draft versions side by side. |
| 8. Delivery | Private ZIPs with MP4s, subtitles, source notes, publication drafts and checks | Tailor draft text to the destination platform. |

## Next milestones

1. **Refine moment selection.** Compare selected cuts to their surrounding turns. Preserve qualifications when shortening a proposal. Keep publication manual.
2. **Compare drafts.** Keep the playhead aligned when changing mix or title versions. Compare speech levels and subtitle timing before delivery.
3. **Test graphics reuse.** Reuse the same animated opening across different mixes. Measure the cost of a cache hit before committing to a Studio integration. Keep the [existing renderer](adr/0003-opening-edits.md) available.
