# How FrameCook works

[Run locally](../README.md#run-locally) · [CLI](cli.md) · [Handoff](handoff.md) · [Roadmap](roadmap.md)

## One service, two clients

Studio and the JSON CLI share a loopback Express service. The service owns a private SQLite library, media and a single export queue. Events on `GET /api/events` tell clients when state changes. An agent can plan edits while a person reviews footage. Either client can encounter a version conflict.

| Boundary | Implementation | Start verifying here |
| --- | --- | --- |
| React client, save and queue | [main](../src/web/main.tsx), [editor](../src/web/editor.tsx), [batch](../src/web/batch.tsx) | [browser smoke test](../test/studio.mjs) |
| Commands and route validation | [CLI](../src/cli.ts), [HTTP service](../src/server/app.ts), [status](../src/server/status.ts) | [API tests](../test/api.test.ts) |
| Revisions, jobs, review evidence | [store](../src/server/store.ts), [batch](../src/server/batch.ts) | [store](../test/store.test.ts), [batch](../test/batch.test.ts) |
| Scouting, context and generation | [moments](../src/moments.ts), [production](../src/server/production.ts), [direction](../src/direction.ts) | [production](../test/production.test.ts), [direction](../test/direction.test.ts) |
| Picture, timing and sound | [segments](../src/segments.ts), [captions](../src/captions.ts), [sound](../src/sound.ts), [media](../src/server/media.ts) | [segments](../test/segments.test.ts), [media](../test/media.test.ts), [sound](../test/sound.test.ts) |
| Optional local helpers | [vision](../vision/scan.py), [analysis](../src/analysis.ts), [speech](../speech/words.py), [motion](../motion/README.md) | [analysis](../test/analysis.test.ts), [alignment](../test/align.test.ts), [graphics](../test/graphics.test.ts) |
| Comparison and variants | [comparison](../src/compare.ts), [Hook Lab](../src/hooklab.ts), [comparison UI](../src/web/compare.tsx) | [comparison tests](../test/compare.test.ts) |
| Campaign and distribution | [rules](../src/campaign.ts), [copy](../src/post.ts), [delivery](../src/server/delivery.ts), [outcomes](../src/outcomes.ts) | [post](../test/post.test.ts), [delivery](../test/delivery.test.ts), [outcomes](../test/outcomes.test.ts) |

## Editing contract

1. Import copies authorized local footage into a new project. Each saved revision contains a full clip list and cue list. Writes supply the version read. A stale edit returns HTTP 409. Read the latest snapshot and merge deliberately.
2. Scouting combines optional FFmpeg signals with transcript heuristics. It can identify activity with no captions. The external agent or human decides which scenes have a payoff, what the brief allows and which cut to make. Studio has no embedded LLM, campaign account or automatic publisher.
3. `produce` and `direct` create independent projects with a hard link to immutable media. `lead` creates a new recording on a different clock. `hook-lab` appends to the current project's clip list. Inspect the returned project and revision after any write.
4. The service queues a specific project, revision and index. The renderer reads that snapshot, resolves direction, composes footage, overlays, ASS captions and audio, then probes the output. It prefers available VA-API with a software fallback. One queued export runs at a time. A browser tab need not stay open.
5. Batch matching can reuse a completed render across revisions at the same index when the render-affecting edit and relevant projected cues match. Copy, guide selection and overlay role declarations are excluded from the render key. Decisions also depend on campaign and declaration evidence. Changing only publication copy calls for fresh text checks. A saved delivery stays a snapshot.
6. `outcomes` records observations for a particular project revision and clip. The user supplies platform analytics and campaign review evidence separately. Individual results do not establish the cause of viewer behavior.

## Two clocks

Use integer microseconds throughout edit JSON. Check units at command boundaries. The **source clock** addresses original cues, word starts, shots, insert anchors, callouts and retained ranges. The **output clock** starts at zero in the final playback order. It drives the rendered subtitles, title animation, audio events and review playback. Music loop endpoints use the track's own clock.

A segmented clip stores disjoint source ranges in playback order. Outer bounds may contain discarded footage. Use `clipDuration`, `clipCues`, `sourceToOutput`, `outputToSource` and `overlapUs` from [segments.ts](../src/segments.ts). A removed word cannot satisfy a direction step. Compare shared retained footage across drafts. Global overlap, identical claims and repeated wording are separate editorial questions.

`POST /api/projects/:id/preview` validates the current version, clip index, draft edit and cues without saving or creating a job. It returns a matching finished video or composes a temporary 540×960 MP4. The renderer scales only after compositing all layers at export size. The server keeps up to four previews in `cache/previews/` and serves them with byte-range support.

Studio defaults to **Final** playback for clips with segments, shots, direction, animated graphics, overlays, cards, holds or inserts. Play and join review use one composed video on the output clock. Changes discard the active preview, including pending requests. The **Quick** toggle keeps the live browser layers available for immediate adjustments. Source inspection and transcript looping use the original clock.

The [live picture](../src/web/picture.tsx) uses the same render spans as FFmpeg for shot changes, framing and zoom. Studio draws the blurred background or second split-screen pane from the displayed video frame, including after a seek. The browser approximates the blur with a CSS filter.

Studio uses the export caption sizes and centisecond timing for [captions and callouts](../src/web/subtitles.tsx). The preview uses local DejaVu fonts when available. Browser font substitution and line wrapping can still differ from libass. Platform guides appear while paused and clear during playback.

Some tools analyze the outer span. In particular, `analyze` and `align` are limited to 120 seconds between the earliest start and latest end. For widely separated shots, analyze shorter contiguous selections. Use the segment editor to move a teaser inside an assembled clip. `lead` plans from continuous source bounds.

## Storage and recovery

| Location under `FRAMECOOK_HOME` | Contents |
| --- | --- |
| `projects.sqlite` and sidecars, `<id>.video` | History, private project handoffs, render references, decisions, observations and source bytes. Preserve the library together. |
| `motion-scenes/`, `motion-assets/` | Editable HyperFrames source snapshots, registered alpha videos and preview assets referenced by revisions. Preserve these with the library. |
| `overlays/`, `cutaways/`, `music/` | Private assets used by current and historical edits. |
| `captions/`, `cache/listening/` | Staged subtitle tracks and private listening copies. Remove unused copies when review is complete. |
| `audio/` | Transcription manifests, blocks and user-provided timed text. |
| `exports/<job>/`, `deliveries/` | Render files, review sheets and prepared private packages. |
| `proxies/`, `cache/frames/`, `cache/segments/`, `cache/montage/`, `graphics/` | Edit proxies up to 480 pixels high, source samples, reusable segments and normalized montage shots and animated title strips. These can contain private content. |

Full `status` reads each current project once and groups a single job list by project. It loads older revisions on demand to match finished renders. Use `status --compact` for health, active jobs and project count without loading any project bodies.

Keep one service per library. Check `status` and `jobs` before maintenance. Stop the service before a consistent backup. Keep originals and encrypted or otherwise access-controlled backups. Avoid deleting media based on the latest clip list alone. Older revisions may still use it. Final renders use the original source or fragments prepared from it. A proxy is for playback.

| Symptom | First check |
| --- | --- |
| CLI connection fails or the status route is missing | Check the port, checkout and running service. A server may predate a code change. Check `jobs` before restarting. Rebuild the web client after UI changes. |
| Import fails with `LOW_SPACE` | Inspect the filesystem containing the library, including in tests. The import budget is free bytes minus 5 GiB. |
| Export interrupted | Startup puts previously running jobs back into waiting state. Work restarts with available cache reuse. Inspect failures before `resume ID`. |
| Missing model, browser or renderer | Inspect `status`, then check the actual Python environment, optional bundle and executable. Capabilities are file checks. A successful small run is stronger evidence. |
| Output looks stale | Compare the job revision and clip index with the current project. Check whether the visible change was in the post text, preview guides, browser state or a baked source layer. |

## Decision history

Read [the shared service](adr/0001-local-studio.md), [shot review](adr/0002-shot-review.md), [basic openings](adr/0003-opening-edits.md) and [the graphics benchmark](adr/0004-graphics-benchmark.md) for the original rationale. The benchmark measured a prototype. The current renderer has its own [setup and verification](../motion/README.md).
