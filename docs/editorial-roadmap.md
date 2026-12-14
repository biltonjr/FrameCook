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

**Block 4 is implemented and verified on synthetic footage. The two real pilots are pending.** The original handoff is `db5efcb`. Blocks 5–7 remain open.

- `9ed9a34` and `d839b3a` apply timed zooms to the upper split pane and prevent reuse of incompatible previews. `b0386af` enables all eleven join sounds. `4627a04` adds template and badge variants.
- `985912d`, `3eb0cda`, `565c8a5` and `8f4199b` connect capabilities, B-roll, spoken and visual evidence, time mapping, layer warnings and event sampling. `04971cf` updates the skills.
- Targeted tests covered split framing, all join sounds, Hook Lab, spoken and silent direction, warning boundaries and a reordered CLI draft. The CLI test checked pixel colors across the join and card, version conflicts and unchanged revision and job history after preview. TypeScript, the web build and desktop/mobile smoke passed.

**Resume here.** With authorized gaming and interview footage, follow the [draft example](cli.md#inspect-and-plan). Run `capabilities`, `review` and `preview-frames`. For gaming, check the reaction against the HUD and the first frame after the cut. For the interview, check the speaker, quotation and subtitle timing through a reorder. Play the MP4 with sound and compare one controlled opening variant. Record evidence privately. Review warnings are estimates and a new preview normally renders at 540 × 960.

**Next development task.** Start Block 5 with one object moving behind an obstruction in a synthetic video. Return its source timestamps, bounds and confidence, stop tracking at a cut and preserve manual framing when uncertain. Keep existing face analysis available when the optional tracker is absent.
