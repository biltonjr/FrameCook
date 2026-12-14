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

## Block 7 · Learn from evidence

[Outcomes](../src/outcomes.ts) currently summarizes one project. The reviewed library had no recorded publication results. Connect creator, niche, platform, revision and tested variable across projects. Preserve missing data, separate review decisions from audience retention and flag sparse samples. Verify with synthetic outcomes before measuring actual posts. Feed supported observations back to the skills as hypotheses.

## Progress and next action

**Blocks 4 and 5 are implemented and verified on synthetic footage. The two real pilots remain pending.** The original handoff is `db5efcb`. Blocks 6–7 remain open.

- **Block 4 (`9ed9a34..4096c55`)**: `9ed9a34` and `d839b3a` apply timed zooms to the upper split pane and prevent reuse of incompatible previews. `b0386af` enables all eleven join sounds. `4627a04` adds template and badge variants. `985912d`, `3eb0cda`, `565c8a5` and `8f4199b` connect capabilities, B-roll, spoken and visual evidence, time mapping, layer warnings and event sampling. `04971cf` updates the skills.
- **Block 5 (`9b2a075..ade27f4`)**: `9b2a075` adds optional single-object tracking (`vision/track.py`, `src/tracking.ts`, `fc track`) with confidence, occlusion detection/recovery, hard camera-cut stopping and conservative manual framing fallback while leaving face analysis intact when absent. `4d4fe95` adds visual action bursts, silent action and facial/group reaction cues (`activityCues`) in `vision/scan.py` and `src/analysis.ts`. `1398806` adds on-screen text/collision detection and optional local Tesseract OCR (`src/ocr.ts`, `src/server/ocr.ts`, `fc ocr`) with untrusted-text sanitization and clean FFmpeg edge-density fallback when language packs are absent. `3aa975c` adds audio-based speaker attribution (`src/speakers.ts`, `src/server/speakers.ts`, `fc speakers [--with-vision]`) with stereo pan or acoustic pitch/spectral clustering, overlapping speech detection and cross-modal vision fusion (`audio_vision_agreement`, `off_camera_speech`, `visual_without_audio`). `daae920` surfaces `activityCues` in Studio's shot review (`src/web/assistant.tsx`). `5c499d2` and `ade27f4` update the editorial skills, CLI reference and editing guide.
- **Verification**: `npm run check` passed (`tsc --noEmit` + 112/112 tests, including synthetic FFmpeg tests for occluded object tracking + cut stop, silent action bursts, Tesseract + heuristic OCR, and mono/stereo speaker clustering + overlap), `npm run build` and `npm run smoke` passed, live `fc capabilities` reported `tracker: true` and `ocr: false` (no `spa`/`eng` traineddata installed, heuristic fallback active), and Playwright verified Studio's new `Action and reactions` panel on desktop (`1440×900`) and mobile (`390×844`) with zero horizontal overflow or errors.

**Resume here (pilots).** With authorized gaming and interview footage, follow the [draft example](cli.md#inspect-and-plan). Run `capabilities`, `analyze`, `ocr`, `speakers --with-vision`, `review` and `preview-frames` (plus `track` for moving objects). For gaming, check the reaction against the HUD and the first frame after the cut. For the interview, check the speaker, quotation and subtitle timing through a reorder. Play the MP4 with sound and compare one controlled opening variant. Record evidence privately. Review warnings are estimates and a new preview normally renders at 540 × 960.

**Next development task (Block 6).** Start Block 6 by introducing a timeline-positioned animated layer schema (`position`, `scale`, `start`/`end`, `zIndex`/order, visibility) that preserves existing projects and opening `graphics`, then add mid-clip animated explanations/pointers/counters and speed changes with verified subtitle, tracking, audio and preview/export parity across a reordered cut.
