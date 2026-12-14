# FrameCook roadmap

[Editorial handoff for Blocks 4–7](editorial-roadmap.md)

[Architecture](architecture.md) · [Session handoff](handoff.md) · [Campaign workflow](campaigns.md)

This is the current capability map and a proposed development order. Check the installed CLI and source before planning work. The numbers describe the editing workflow.

| Stage | Available | Open question or limitation |
| --- | --- | --- |
| 1. Source and brief | Local import, revisions, campaign snapshots, fixed artwork roles and optional strict post templates | Saved profiles do not track changes to live briefs or confirm authorization. |
| 2. Transcript | SRT/VTT, overlapping MP3 blocks, stitching, Spanish alignment, timing provenance, gap markers, cue looping, word nudges and burned-in text hints | The user supplies a transcript or works visually. Verify uncertain joins and uncaptioned speech. |
| 3. Discovery | Text and optional full-recording scene, motion and audio scans, action proposals without captions, coverage, neighboring turns and duplicate reasons | A heuristic cannot establish story value or detect every recurring idea. |
| 4. Assembly | Independent drafts, spoken and visual direction, non-linear segments, previews of joins, pause tightening and retained-footage overlap checks | Some helpers still use the outer source span. Recheck every join. |
| 5. Framing and graphics | Fill, fit with blur, stacked split, optional face tracking and speaker suggestions, safe guides, two overlays, B-roll, callouts, progress bar, six starter looks and [optional Remotion titles](../motion/README.md) | Some bespoke designs still require a prepared master. Automatic framing needs visual review. |
| 6. Captions and sound | Five caption themes, 1/2/4-word karaoke, emphasis, zooms, eleven synthesized effects, voice processing, music and ducking | Judge intelligibility, visual collisions and actual word sync on the export. |
| 7. Comparison and review | Hook Lab, event-based draft previews, layer warnings, synchronized A/B playback on common footage, loudness matching, job audits, safe-area sheets, batch decisions and review time | A clean audit cannot establish compliance, retention or a winning variant. |
| 8. Delivery and learning | Private ZIP, evidence manifest, platform copy, manual outcomes per revision, per-project summaries | Publication and analytics collection remain manual. Cross-project insights are a proposal. |

Local operation also includes `capabilities`, `status`, editing proxies, per-segment cache reuse, render metrics and recovery of interrupted or failed work.

## Suggested next work

1. **Compare a new brief with the saved profile.** Start with pasted text or JSON and an explicit preview. Show the evidence for source restrictions, aspect ratio, titles, branding, caption coverage, audio and platform copy. Preserve unknowns and conflicting instructions. Test a changed channel, a missing rule, a stricter post template and a legacy profile. Viewing a comparison must leave the project and decisions untouched. Save only an intentional, versioned change.
2. **Make recurring compositions editable.** Prototype a centered 1:1 crop in a vertical canvas and an editable title with a themed progress indicator. Keep overlays and subtitles independently adjustable. Check two moving speakers, wide action, mobile framing, segment reordering and the exported result against the preview.
3. **Summarize outcomes across projects.** Start from the existing outcome records. Separate approval evidence, exposure, retention and elapsed time. Show sample sizes and missing values. Avoid double-counting variants or treating one post as proof. A cross-project command or API is still a proposal.

Keep code changes, tests and documentation together. Use synthetic fixtures for all three tasks. Keep client material private and publication under human control.
