# FrameCook roadmap

The eight stages below follow the path of a recording through the editor. Several stages already work. Their order describes the editing workflow, not a release schedule.

| Stage | Available today | Planned work |
| --- | --- | --- |
| 1. Source and rules | Local source library and versioned edits | Save a private campaign profile with the brief date, required assets, title, duration and audio rules. |
| 2. Transcription | SRT and WebVTT import, audio blocks and stitching | Show timing provenance and uncertain joins in the editor. |
| 3. Editorial selection | Transcript context and selection skills for an active agent session | Collect draft proposals with source evidence and reasons to reject duplicates. |
| 4. Candidate checks | Word alignment, context, overlap and timing warnings | Bring each warning to the exact line or frame in the review queue. |
| 5. Editing and graphics | Shot framing, spoken openings, timed zooms and title entrances | Integrate Remotion as an optional graphics layer for animated hooks. |
| 6. Captions and sound | Word highlights, private overlays and short synthesized accents | Add optional background music with speech-aware gain control. |
| 7. Review | Individual playback, revision history and render audits | Compare drafts against one campaign profile in a batch and record human decisions. |
| 8. Delivery | Queued MP4, ASS and SRT exports | Bundle selected versions, source notes, draft titles and unresolved checks for manual publication. |

## Next milestones

1. **Test the music mix.** Use one saved cut and one authorized instrumental track. Compare the same voice at the same level with music off and on. Provide track trim, gain, fades and automatic ducking during speech. Check quiet words, pauses, stereo channels and final peaks. Keep music off by default and preserve the dry mix.
2. **Review a batch by campaign.** Start with one private profile and five existing drafts. Show a playable list with missing requirements, review notes and the exact revision of each decision. Flag a missing required opening card even when the spoken opening is strong. Allow corrections and re-export of a single draft without disturbing the other four. Track review time per accepted clip. The editor decides what to publish.
3. **Prototype Remotion in stage 5.** Animate a short hook word by word with a separately animated underline. Use the same text, timings and source frames as the existing title. Compare legibility, seeking, cold start, peak memory and render time on the target laptop. Check distribution terms before adding a dependency. Keep the [existing renderer](adr/0003-opening-edits.md) available for projects without Remotion.
