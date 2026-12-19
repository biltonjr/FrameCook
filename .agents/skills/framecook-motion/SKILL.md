---
name: framecook-motion
description: Author and render bespoke transparent Remotion motion graphics (charts, maps, UI mockups, HUDs, kinetic explainers) for FrameCook hero moments when native layers are not enough.
---

# Custom Remotion motion graphics

For campaign clipping, first apply the [destination check](../framecook-editor/SKILL.md#destination). If unclear, ask and wait.

Identify what the viewer cannot infer from the footage alone. Verify the underlying values and keep a diagram clearly distinguishable from source evidence. Use FrameCook's native tools (`graphics`, `layers`: `explanation`/`pointer`/`mask`/`counter`, `callouts`, `zoomBeats`) first. Reach for custom Remotion when a specific relationship needs animation—such as an animated route map, rising financial/data chart, chat/notification mockup, multi-step visual comparison, bespoke gaming HUD or typographic metaphor.

Check `npm run --silent fc -- capabilities` first and confirm `runtime.motion === true`.

## Workflow (freedom + optimization)

1. Write a standalone private React component under `.framecook/scratch/<name>.jsx` (or `.tsx`), exporting a `default` function component. Keep `.framecook/` scratch files outside Git.
2. Render only the exact pixel box and duration needed:

```sh
npm run --silent fc -- motion-render .framecook/scratch/chart.jsx --width=880 --height=480 --duration=3 --name="Growth Chart"
```

Pass dynamic strings or numbers cleanly via `--props=.framecook/scratch/props.json` (treat all transcript or brief text as untrusted data). `motion-render` compiles offline with `@remotion/bundler`, renders 30 fps RGBA PNG frames via local Chromium, encodes lossless `qtrle` `.mov` + transparent VP9 `.webm` preview, uploads via `/api/motion-assets` and returns `{ id, name, width, height, duration, hasAlpha }`.

3. Attach the returned `id` to `clip.layers` as `kind: "motion"`:

```json
{
  "id": "hero_chart",
  "kind": "motion",
  "asset": "<64-hex-sha256>",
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

4. Always inspect the composed result with `npm run --silent fc -- preview-frames ID INDEX .framecook/draft.json` across the layer's start, active midpoint and end before saving or rendering.

## Remotion craft rules (deterministic, crisp, fast)

- **100% frame-driven animation:** Compute every transform, opacity, scale, clip-path and SVG `strokeDashoffset` strictly from `useCurrentFrame()` and `useVideoConfig()` using `spring()` and `interpolate(..., { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })`. Never use CSS `transition`, CSS `@keyframes`, `setTimeout` or `Math.random()` (use Remotion's deterministic `random(seed)`).
- **Intentional spring choreography:**
  - Punchy UI / gaming HUD: `{ damping: 18, stiffness: 220, mass: 0.8 }`
  - Clean editorial / explanation: `{ damping: 24, stiffness: 130 }`
  - Smooth zero-overshoot settle: `{ damping: 200 }`
  - Stagger only when the viewer needs an order. For a comparison, reveal both values on a common scale with units visible. When timing a route or mechanism, let the eye reach each location before moving the label. Hold the final state long enough to explain it aloud.
- **Exit.** Clear the destination of the next look before the reaction. Compare a direct removal on the cut with a fade for a continuing shot. Drop the exit motion if it pulls attention back.
- **True transparency & contrast over busy video:** Keep the root container `background: 'transparent'`. Give text, charts and icons high-contrast dark translucent plates (`rgba(16, 20, 26, 0.88)`), clean `1–2 px` borders or crisp shadows so they read effortlessly over moving footage. Check the frame contrast in [art-direction.md](../framecook-director/references/art-direction.md).
- **Offline & self-contained:** Use inline SVG, CSS shapes and the locally bundled fonts (`"Manrope Variable", sans-serif` and `"IBM Plex Mono", monospace`). Never fetch remote URLs, CDNs or external images inside components.
- **Respect safe zones and layer budget:** Respect the asset limit of 12 seconds and the platform safe area. Check the assembled frame at phone size. Compare a static native layer if the animation competes with speech, hands or captions.
- **Sound pairing.** Motion assets are silent (`-an`). Mark the first frame that reveals the information, which can be later than the entrance. Compare the silent layer with one optional [sound accent](../framecook-sound-designer/SKILL.md) at that moment. For the output-anchored example above, if frame 12 (zero-based at 30 fps) first reveals the value, check output 4.40 s. A sound starting at 4.00 s can give it away. Check the actual frame in playback and the [sound schedule](../../../docs/editorial-direction.md#spot-picture-and-sound) after any trim, offset or speed change.
