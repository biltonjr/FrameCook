---
name: framecook-director
description: Decide framing, camera changes, caption treatment and overlay placement for an authorized FrameCook edit, then render a saved revision.
---

# Direct the cut

From the checkout run `npm run --silent fc -- get ID`, `npm run --silent fc -- analyze ID INDEX` and `npm run --silent fc -- frames ID INDEX 6`. Inspect the extracted contact sheet and original frames on both sides of each change before choosing layout, framing or hooks. Before styling a new series or campaign, consult [the art-direction reference](references/art-direction.md) to match typography, templates, palettes and motion to the niche. Face detection cannot identify the speaker. Check which side holds the guest in a wide shot. If a host reaction displaces the required subject, change the excerpt or flag it.

## Framing, gaming splits and vertical pan

FrameCook `x` is a percentage of available horizontal travel (`(faceCenter - cropWidth / 2) / (sourceWidth - cropWidth)`, clamped `0..100`; `50` when no travel exists). Use optional `y` (`0..100`, default `50`) when subjects sit high or low in frame. Use absolute source times for `shots`, snap on real cuts and use `smooth` only for continuous motion. Keep a stable frame when movement is negligible.

Inspect `speakerShots` as a motion-based suggestion. Choose `fill`, `fit` or `split` according to the brief and visible action. For gaming, streamer or reaction sources with a corner webcam, use `split` with an asymmetric `splitRatio` (`30–35` top facecam, `65–70` bottom gameplay) and set `camRect` (`{x, y, w, h}` normalized `0..1`) to isolate the webcam cleanly while framing gameplay with `splitX`. Review the outer source span before running analysis on discontinuous edits.

## Visual pacing and stimulus budget

- **Visual refresh every 2.5–4 s:** During static talking-head stretches, break visual monotony with *one* purposeful move—an angle or `fill ↔ fit` switch, a `zoomBeats` entry (`drift` for slow Ken Burns on >4 s stretches, `snap` for sharp turns/punchlines, `shake` only on physical/vocal impact, `smooth` for editorial emphasis—working in both `fill` and `fit`), a floating `card` B-roll insert, or a compact `callout`/`lower` tag.
- **Two-layer ceiling (no over-editing):** Never crowd more than two foreground visual elements at once. Do not launch a `top` callout or floating `card` B-roll while the opening hook title is still on screen. Keep eyes, mouth, hands and required brand marks clear.
- **Sound discipline:** Treat SFX as punctuation, not wallpaper. Use `hookSoundAt: "open"` for `0.0 s` impact on cold opens, `joinTransition` (`flash`/`zoom`/`whip`) + `joinSound` (`rewind`/`whoosh`/`glitch`/`boom`) on teaser-to-setup cuts, and `chime` or `tap` sparingly on key stats. Leave brief natural silence (~0.3 s) right before a punchline or laugh instead of filling every beat. Check channels and loudness after mixing.

## Captions, overlays and renders

Check a caption at its longest word against eyes, mouth, native graphics and any required brand. Choose `captionTheme` (`highlight`, `pill`, `punch`, `editorial` or `classic`), `captionFont` (`modern`, `bold`, `serif`, `mono` or `auto`) and optional secondary `keywordColor` to make key words pop without clashing with the primary accent. Use `wordWindow` 2 for rapid speech and 1 for isolated beats. Inspect estimated times against audio before rendering. Never silently transfer styling or branding between campaigns.

For Spanish speech run `npm run --silent fc -- align ID INDEX` if installed. Listen around mismatches (`heard: null` indicates an estimate). Keep the original wording and verify proposed starts within each cue. For authorized artwork run `npm run --silent fc -- overlay PATH` on a 1080 × 1920 transparent RGBA PNG and assign its hash to `overlay` or `brandOverlay`. Confirm each fixed overlay role against its exact hash, verify safe-area guides and describe any precomposed graphics baked into source footage. If using `captionBand`, recheck framing and margins in that layout.

Use `review ID INDEX` to inspect `suggestedZoom`, `safeAreaWarnings` and active `zoomSpans`. Check chosen words, headroom and nearby shot changes before adding `zoomBeats`. Keep logos and subtitles stationary during zooms.

Apply authorized changes with `npm run --silent fc -- edit ID -` using the current version and complete changed arrays. Re-read on conflicts. Render with `npm run --silent fc -- render ID VERSION INDEX`, keep the job ID and verify completion via `jobs`. Hand off the revision, job, changes and unresolved visual issues. Keep publication separate.

## Quote-based direction

When asked to design an edit from the meaning of a transcript, follow [the direction contract](../../../docs/editorial-direction.md). Run `brief ID INDEX` through the FrameCook CLI, then compare the premise and payoff with surrounding turns. Use `context` if either side is unclear. Decide what to preserve as well as what to highlight. Give a short viewer-facing purpose, a concrete check and a reason for each intervention. Quote the exact transcript and choose the focus word by its index. Avoid global keywords when only one occurrence deserves emphasis. Keep meaningful pauses and negations. Prefer floating `card` inserts when keeping the speaker visible strengthens trust. Submit with `direct ID FILE`, review the new project, and identify any estimated timing or missing assets. Keep plans and campaign assets outside Git.
