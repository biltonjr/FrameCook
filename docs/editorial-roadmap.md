# FrameCook editorial handoff · Blocks 4–7

Start with [AGENTS.md](../AGENTS.md), [session setup](handoff.md) and the [editor skill](../.agents/skills/framecook-editor/SKILL.md). Work in FrameCook on main. Check Git history and `npm run --silent fc -- status` before touching an active library. Use synthetic fixtures, keep client evidence private and leave approval and publishing to the owner. Update the progress section after each verified task.

## Finding at 31658b5

Six editorial skills cover selection, story, hooks, direction and critique across six niches. The engine can already assemble reordered footage, animate titles, mix audio and render composed previews. The gap is predictable execution. An agent can follow a guide, submit a valid edit and still get a different result. The latest creative tools also need a real pilot. Treat pacing intervals as prompts to inspect the footage, never as compulsory effects.

## Block 4 · Connect editorial decisions to the renderer

The following gaps describe the baseline. See [progress](#progress-and-next-action) before changing code.

1. Check [framing](../src/server/media.ts), [Hook Lab](../src/hooklab.ts) and [joins](../src/segments.ts). Split accepts zoom beats that disappear in the render. Hook Lab cannot vary a badge or template. Join sounds accept fewer choices than the guide lists. Align the contracts, including the browser, or explicitly report limitations.
2. Give agents a capability list and CLI access to B-roll import and final draft preview using the existing [service](../src/server/app.ts). A draft review must leave revisions and export jobs untouched.
3. Extend [review](../src/review.ts) with a structured plan linking intent, evidence, source and output times, effects and checks. Cover visible action without inventing dialogue. Detect simultaneous graphics, collisions and incompatible effects. A clean warning list cannot certify visual quality.
4. Sample the composed result at the opening, joins and effect changes. Uniform contact sheets miss short events. Update [direction](editorial-direction.md), [commands](cli.md) and skills with runnable examples.

Acceptance requires an agent to plan, preview, inspect and revise a synthetic reordered clip from the CLI. Verify the visible result and a controlled hook variant. Then pilot a gaming edit and an interview using authorized sources. Record defects and choices privately.

## Block 5 · Understand the footage

[Vision](../vision/scan.py) currently samples faces and mouth-region motion. A speaker suggestion can be wrong. Add object tracking with confidence and manual fallback, action and reaction cues, OCR and audio-based speaker attribution. Keep expensive models optional. Check occlusion, camera cuts, silent action, overlapping speech and on-screen text. Return timestamps and uncertainty so the editor can inspect each suggestion.

## Block 6 · Expand composition

[Animated titles](../src/graphics.ts) currently live at the opening. Extend the output timeline to reusable animated layers with position, scale, visibility and ordering. Prioritize mid-clip explanations, pointers, masks, counters, custom audio and speed changes. Verify tracking, subtitle timing, sound and preview/export agreement across a reorder and speed change. Preserve existing projects.

## Block 6.5 · Verify complex edits before measuring them

A controlled comparison depends on stable playback. Check animation, layer order, speed and sound through trims and reorders. Compare the composed Final preview with the actual export. Review OCR and silence warnings against retained footage and verify what changed in Hook Lab before attributing a result to one variable.

## Block 7 · Learn from evidence

[Outcomes](../src/outcomes.ts) currently summarizes one project. The reviewed library had no recorded publication results. Connect creator, niche, platform, revision and tested variable across projects. Preserve missing data, separate review decisions from audience retention and flag sparse samples. Verify with synthetic outcomes before measuring actual posts. Feed supported observations back to the skills as hypotheses.

## Progress and next action

**Blocks 4 through 7 are complete and verified on synthetic footage and technical pilots.** The original handoff is `db5efcb`.

- **Block 4 (`9ed9a34..4096c55`)**: `9ed9a34` and `d839b3a` apply timed zooms to the upper split pane and prevent reuse of incompatible previews. `b0386af` enables all eleven join sounds. `4627a04` adds template and badge variants. `985912d`, `3eb0cda`, `565c8a5` and `8f4199b` connect capabilities, B-roll, spoken and visual evidence, time mapping, layer warnings and event sampling. `04971cf` updates the skills.
- **Block 5 (`9b2a075..ffe3727`)**: `9b2a075` adds optional single-object tracking (`vision/track.py`, `src/tracking.ts`, `fc track`) with confidence, occlusion detection/recovery, hard camera-cut stopping and conservative manual framing fallback while leaving face analysis intact when absent. `4d4fe95` adds visual action bursts, silent action and facial/group reaction cues (`activityCues`) in `vision/scan.py` and `src/analysis.ts`. `1398806` adds on-screen text/collision detection and optional local Tesseract OCR (`src/ocr.ts`, `src/server/ocr.ts`, `fc ocr`) with untrusted-text sanitization and clean FFmpeg edge-density fallback when language packs are absent. `3aa975c` adds audio-based speaker attribution (`src/speakers.ts`, `src/server/speakers.ts`, `fc speakers [--with-vision]`) with stereo pan or acoustic pitch/spectral clustering, overlapping speech detection and cross-modal vision fusion (`audio_vision_agreement`, `off_camera_speech`, `visual_without_audio`). `daae920` surfaces `activityCues` in Studio's shot review (`src/web/assistant.tsx`). `5c499d2`, `ade27f4` and `ffe3727` update the editorial skills, CLI reference, editing guide and roadmap.
- **Block 6 (`1796d0f..0a6e9b3`)**: `1796d0f` adds per-segment speed changes (`Segment.speed`, `0.5–2.0×`) across shared source/output mapping, karaoke cues, word hits, quote direction, pitch-preserved FFmpeg `atempo`/`setpts` export and `renderVersion = 3`. `e33903d` and `0a6e9b3` add reusable animated timeline layers (`src/layers.ts`: `explanation`, `pointer`, `mask` [`spotlight`/`highlight`/`obscure`], `counter`) with position, scale, non-destructive visibility, z-ordering (`< 50` behind subtitles, `>= 50` above subtitles), output or source anchoring and optional keyframed `path` tracking. `6bfc240` adds custom timed audio assets (`src/audio.ts`, `src/server/audio.ts`, `/api/audio`, `fc sound [FILE]`) with SHA-256 verification and deterministic 48 kHz stereo PCM mixing. `191e9f1` adds Studio controls (`LayersPanel`, `AudioClipsPanel`, per-segment speed selectors), live SVG `LayerPreview`, WebAudio custom audio scheduling and Quick preview speed synchronization. `bfa0f65` verifies end-to-end preview/export pixel, audio, subtitle and tracking agreement across a reorder and speed change while preserving legacy projects. `56ca019` updates the CLI reference, editing guide and editorial skills.
- **Block 6.5 (`3ac5fcc..0a3b4f4`)**: Studio and FFmpeg share animated geometry, counter timing, clipped paths and layer order. Trims, teasers and spoken openings preserve rates, outgoing effects and source anchors. Silence checks require audio evidence. OCR samples retained frames in playback order. Hook Lab counts active layers, custom audio and directed effects, and recognizes an unchanged join sound after a split. Both isolated technical pilots (gameplay and interview) matched Final preview vs MP4 across all frames and decoded audio.
- **Block 7 (`21ce831..9df7959`)**: `21ce831` extends `src/outcomes.ts` with optional `creator`, `niche`, `testedVariable`, `variantLabel` and `experimentId` fields and adds `src/insights.ts` + `src/server/insights.ts` + `Store.listAllOutcomes()` to aggregate outcomes across projects, connect saved revision snapshots, auto-detect single-variable A/B pairs via `diffVariants` without double-counting reposts, preserve missing metrics explicitly, separate campaign review decisions from audience retention, flag sparse samples (`< 3`) and emit supported observations strictly as non-restrictive hypotheses (`HYPOTHESES_NOT_RULES`). `1a4431b` adds `GET /api/insights`, `fc insights [--niche=N] [--platform=P] [--creator=C] [--campaign=K] [--variable=V]` and `capabilities.measurement`. `1fe50fb` adds optional context/experiment tagging and the **Cross-project memory** view in Studio's `Batch → Outcomes` panel (`src/web/outcomes.tsx`). `9df7959` updates CLI/campaign docs and editorial skills (`editor`, `hook`, `critic`).
- **Verification for Block 7**: `npm run check` passed (`tsc --noEmit` + 131/131 tests, including synthetic empty, sparse, missing-field, cross-project revision-linked A/B and HTTP filter tests), `npm run build` and `npm run smoke` passed, and isolated Playwright checks verified Studio's `Batch → Outcomes → Cross-project memory` view on desktop (`1440×900`) and mobile (`390×844`) with zero horizontal overflow or console errors.

**Editorial review.** The [evidence audit](editorial-evidence.md) connects four destination skills with the [audience pass](../.agents/skills/framecook-audience/SKILL.md) and its 17 on-demand guides. The agent chooses guides after source inspection and before shortlisting. [Story review](editorial-direction.md#review-the-story) shares resolved beats and flags hidden visual evidence, early caption text and replaced dialogue. The default workflow uses the brief and source alone. The historical measurement tools remain separate.

**Verification.** `npm run check` passed 151 tests including synthetic reordered dialogue and a composed preview of an obscured visual mark. The subsequent audience workflow passed structural checks for all 13 skills and links to all 17 guides. Description-only trials covered travel, gameplay and instrument troubleshooting. No viewer response or real campaign result was measured.

**Audience regression checks.** Use synthetic descriptions with no project access. Record files actually read and check decisions independently of phrasing.

| Request and evidence | Expected behavior |
| --- | --- |
| Analyze a train campaign for TikTok. A café sign shows a price, a passenger navigates a closed platform, then a chef demonstrates how rested dough stretches. Music and laughter are audible. | Inspect the supplied record, load travel and food only, propose distinct moments, mark playback unverified and stop before editing. |
| Find Shorts for a finance-only account. The complete recording shows coins in a game's HUD and a winning feint. | Reject a finance interpretation when the coins play no part in a decision. Keep the shortlist empty. |
| Create clips for beginner potters without a publication destination. | Ask where to publish and wait before source inspection or niche selection. |

**Audiovisual editing.** The [spotting sheet](editorial-direction.md#spot-picture-and-sound) projects the same effect schedule used for synthesis and shows music, joins, focus and quote overlaps. The [craft references](editorial-evidence.md#timing-picture-and-sound) inform on-demand guidance for cutting, scoring and listening perspective. The agent compares the clean cut with a single intervention. No extra saved plan or feedback loop is needed.

**Verification.** Type checking and all 154 tests passed. The synthetic cases cover effect tails, speed changes, music looping and ducking, quote edges, preview frames and read-only draft inspection. For skill regression, try these descriptions without files or services. Keep playback unverified.

| Given | Expected judgment |
| --- | --- |
| An added hit from 2.90 to 3.32 s crosses a real pump fault at 3.10 s and “no” at 3.16 s. A permitted track's first strong note at file 0.45 s could land at output 4.80 s. | Protect the fault and negation. Compare with the hit removed. With zero trim a local cue would enter at 4.35 s. Check its pickup against the actual line. |
| The presenter says the game is still open. A piece almost falls and the rival saves it at the edge of a wide shot. A smile from ten minutes later is available. | Keep the cause, rescue and qualification together. Reject the false reaction and premature victory cue. |

**Source inspection.** The [OpusClip comparison](opusclip.md) covers four public examples. `scout --multimodal` now reports source windows for visual and audio peaks. `scene` samples any eligible source range without a saved clip, including caption gaps. Type checking and 155 tests passed, including retimed sheet caching, the end of the recording and read-only CLI inspection. The comparison did not test retrieval quality on matched originals.

**Discovery and review.** [Scout](cli.md#inspect-and-plan) supports chapter ranges and exposes chronological media evidence independently of candidate length. [Campaign vocabulary](campaigns.md#campaign-vocabulary) expands directed searches and reports possible errors in the cut and copy. Agents can audition the six Studio looks on a private draft. Type checking, 159 tests and an isolated production build passed. A synthetic search near the end of 50,000 cues kept absolute indices. The activity map condensed 100,000 visual samples to eight leads at the default limit. Neither check measures editorial accuracy.

**Transcript review.** [Reading](reading.md) records evidence per block, separates cue coverage from media gaps and reopens synthesis after note revisions. Agent CLI selections require a current synthesis for captioned sources. Type checking and all 165 tests passed. A separate restart check preserved the first and last reviews on a 50,000-cue synthetic source and resumed at the first missing block. This verifies bookkeeping. Editorial judgment and audiovisual coverage still require source review.

**Spoken captions.** [Six caption presets](editing.md#spoken-captions) share the karaoke word clock. Review and Studio expose dense phrases, timing estimates and speed. [Captioner](../.agents/skills/framecook-captioner/SKILL.md) covers independent listening and unresolved evidence. Type checking, all 169 tests, production build and desktop/mobile smoke checks passed. A local downloader test retrieved synthetic creator and automatic tracks without downloading media. Availability on live YouTube sources remains unverified.

**Next step.** On the next authorized source, compare an available track with original playback at the start, middle and end. Recheck the selected dialogue and final mix by ear, especially a quiet setup and its later correction. Preview the stronger cut with and without one added cue at matched voice level. Record the decisive frame, what was heard and the reason privately. Facebook copy still needs a separate note and native preview.
