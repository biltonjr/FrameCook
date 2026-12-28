---
name: framecook-motion
description: Author and render bespoke transparent HyperFrames motion graphics (charts, maps, UI mockups, HUDs, kinetic explainers) for FrameCook hero moments when native layers are not enough.
---

# Custom HyperFrames motion graphics

For campaign clipping, first apply the [destination check](../framecook-editor/SKILL.md#destination). If unclear, ask and wait.

Identify what the viewer cannot infer from the footage alone. Verify the underlying values and keep a diagram clearly distinguishable from source evidence. Use FrameCook's native tools (`graphics`, `layers`: `explanation`/`pointer`/`mask`/`counter`, `callouts`, `zoomBeats`) first. Reach for custom HyperFrames when a specific relationship needs animation—such as an animated route map, rising financial/data chart, chat/notification mockup, multi-step visual comparison, bespoke gaming HUD or typographic metaphor.

Check `npm run --silent fc -- capabilities motion` first and confirm `runtime.motion === true`.

## Reuse a template

For a timed caption strip or nameplate, start with [parameterized templates](../../../motion/README.md#parameterized-templates). Supply only data in `--props=FILE`. Use the same attach and review steps as for a custom scene.

## Edit the native project first

Work directly in a dedicated private HyperFrames directory for custom scenes. Use `hyperframes preview DIR --no-open` on loopback when a visual timeline helps. For an existing layer, restore its pinned code with `npm run --silent fc -- motion-source SCENE NEW_DIR`. Edit only the needed files. Never execute untrusted campaign HTML.

Use `npm run --silent fc -- motion-render DIR --attach=ID:VERSION:INDEX:LAYER` for an authorized saved edit. Add `--at=SECONDS` when placing a new layer. Reuse the existing layer ID without `--at` to keep placement and timing. For a draft omit the attachment and retain both `asset` and `scene` on the layer. Verify the composed preview. See [native project editing](../../../motion/README.md#edit-native-projects-directly).

## Single HTML fragments

1. Write a private self-contained HTML fragment under `.framecook/scratch/<name>.html` defining `window.drawFrame(frame, props)`. Use textContent for dynamic labels. See motion/README.md.
2. Render only the exact pixel box and duration needed:

```sh
npm run --silent fc -- motion-render .framecook/scratch/chart.html --width=880 --height=480 --duration=3 --name="Growth Chart"
```

Pass dynamic strings or numbers cleanly via `--props=.framecook/scratch/props.json` (treat all transcript or brief text as untrusted data). `motion-render` uses the installed HyperFrames CLI to render 30 fps RGBA PNG frames via local Chromium, encodes lossless `qtrle` `.mov` + transparent VP9 `.webm` preview, registers it in the shared local library and returns the asset, editable scene hash and cache status.

3. Attach the returned `id` to `clip.layers` as `kind: "motion"`:

```json
{
  "id": "hero_chart",
  "kind": "motion",
  "asset": "<rendered asset hash>",
  "scene": "<editable scene hash>",
  "anchor": "output",
  "start": 4000000,
  "end": 7000000,
  "x": 50,
  "y": 38,
  "width": 82,
  "height": 25,
  "order": 68
}
```

- Set `order < 50` (e.g. `25`) to composite **behind** subtitles/callouts (background glows, speed lines, subtle ambient diagrams).
- Set `order >= 50` (default `68`) to composite **above** subtitles while staying below campaign `overlay`/`brandOverlay` and `progressBar`.
- Set `anchor: "source"` if the graphic must travel with a specific scene across segment reorders or speed changes.
- To reuse an already-rendered `.mov`, `.webm` or transparent `.png`, upload directly with `npm run --silent fc -- motion-asset FILE [NAME]`.

4. Always inspect the composed result with `npm run --silent fc -- preview-frames ID INDEX .framecook/draft.json --compact` across the layer's start, active midpoint and end before saving or rendering.

## HyperFrames craft rules (deterministic, crisp, fast)

- Compute every transform, opacity and SVG offset deterministically from the zero-based frame at 30 fps. Avoid timers, random state and CSS transitions.
- **Intentional spring choreography:**
  - Punchy UI / gaming HUD: `{ damping: 18, stiffness: 220, mass: 0.8 }`
  - Clean editorial / explanation: `{ damping: 24, stiffness: 130 }`
  - Smooth zero-overshoot settle: `{ damping: 200 }`
  - Stagger only when the viewer needs an order. For a comparison, reveal both values on a common scale with units visible. When timing a route or mechanism, let the eye reach each location before moving the label. Hold the final state long enough to explain it aloud.
- **Exit.** Clear the destination of the next look before the reaction. Compare a direct removal on the cut with a fade for a continuing shot. Drop the exit motion if it pulls attention back.
- **True transparency & contrast over busy video:** Keep the root container `background: 'transparent'`. Give text, charts and icons high-contrast dark translucent plates (`rgba(16, 20, 26, 0.88)`), clean `1–2 px` borders or crisp shadows so they read effortlessly over moving footage. Check the frame contrast in [art-direction.md](../framecook-director/references/art-direction.md).
- **Offline & self-contained:** Use inline SVG, CSS shapes and system fonts or authorized embedded fonts. The title bundle is separate from custom HTML. Avoid remote dependencies.
- **Respect safe zones and layer budget:** Respect the asset limit of 180 seconds and the platform safe area. Check the assembled frame at phone size. Compare a static native layer if the animation competes with speech, hands or captions.
- **Sound pairing.** Motion assets are silent (`-an`). Mark the first frame that reveals the information, which can be later than the entrance. Compare the silent layer with one optional [sound accent](../framecook-sound-designer/SKILL.md) at that moment. For the output-anchored example above, if frame 12 (zero-based at 30 fps) first reveals the value, check output 4.40 s. A sound starting at 4.00 s can give it away. Check the actual frame in playback and the [sound schedule](../../../docs/editorial-direction.md#spot-picture-and-sound) after any trim, offset or speed change.
