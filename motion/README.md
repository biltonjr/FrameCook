# Optional motion renderer

This package uses [Remotion](https://www.remotion.dev/license) 4.0.549 by Remotion, including its bundler and renderer, under the Remotion License. Check eligibility for the intended use before installation. React and React DOM are MIT licensed. The graphics use the existing [Manrope](https://github.com/sharanda/manrope) font from Fontsource under the SIL Open Font License. Each dependency retains its own terms. FrameCook's MIT license covers our original code.

## Setup

Install the root packages with `npm ci` and run `npm run motion:setup` from the repository root. Use an existing local Chromium headless shell or set `FRAMECOOK_CHROME` to an absolute Chromium executable before starting the server. The Linux resolver also checks Playwright's headless shell cache and common Chromium installation paths. Use `npm run motion:check` to verify a cold render, cache reuse and the end of the overlay with a synthetic source.

The setup builds a standalone composition. Rebuild with `npm --prefix motion run build` after editing the animation, typeface or its dependencies. Keep the application and renderer on the same revision. The ordinary install and the classic title path have no Remotion dependency.

## Rendering

Only the opening text, styling and frame boundaries enter the browser. Studio draws the same React SVG in the monitor. The export process runs one Chromium worker at 30 fps and encodes the transparent 1080 × 320 strip as lossless QuickTime Animation. FFmpeg composites it below campaign artwork. The ASS sidecar carries captions, with the animated title baked into the MP4 separately.

Cached strips in `.framecook/graphics/` contain private title text. Their key includes the compiled bundle and the visual plan. Changes to the camera, top margin or audio reuse the animation. Stop Studio before clearing this folder. Strips regenerate on the next export.

If the renderer or local browser is unavailable, the preview remains editable. Switch to Basic and save for a lightweight export. A failed Remotion render is reported separately so a different title cannot accidentally pass review.

## Checking an installation

From the checkout root, `npm run --silent fc -- status` reports `capabilities.motion` for the running service. It checks bundle, dependency and browser availability. Run `npm run motion:check` for an actual synthetic render. If the service uses a different environment from your terminal, verify its executable path separately. The shared [graphics plan](../src/graphics.ts) and the [server wrapper](../src/server/graphics.ts) define timing and cache behavior. See [Studio controls](../docs/editing.md#animated-hooks) and the [prototype benchmark](../docs/adr/0004-graphics-benchmark.md).
