# FrameCook editorial handoff · Blocks 4–7

Start with [AGENTS.md](../AGENTS.md), [session setup](handoff.md) and the [editor skill](../.agents/skills/framecook-editor/SKILL.md). Work in FrameCook on main. Check Git history and `npm run --silent fc -- status` before touching an active library. Use synthetic fixtures, keep client evidence private and leave approval and publishing to the owner. Update the progress section after each verified task.

## Finding at 31658b5

Six editorial skills cover selection, story, hooks, direction and critique across six niches. The engine can already assemble reordered footage, animate titles, mix audio and render composed previews. The gap is predictable execution. An agent can follow a guide, submit a valid edit and still get a different result. The latest creative tools also need a real pilot. Treat pacing intervals as prompts to inspect the footage, never as compulsory effects.

## Block 4 · Connect editorial decisions to the renderer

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

- Baseline recorded. Blocks 4–7 pending. Start with the split zoom mismatch in Block 4.
