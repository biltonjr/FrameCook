# 4. Keep animated graphics optional

> Historical benchmark. The optional [HyperFrames renderer](../../motion/README.md) now renders a 1080 × 380 title strip and caches it by bundle and plan. The geometry and measurements below belong to the earlier experiment. Basic titles remain available.

## Scope

We tested a two-phrase hook using the existing [opening clock](../../src/hooks.ts). The phrases ran for 42 frames each. A private React composition staggered words by five frames, eased each entrance from below, then drew a gold underline under the last word. The initial render exposed a cropped accent during overshoot. Adding vertical padding fixed it. The final layer occupied 1080 × 184 transparent pixels, positioned 56 pixels from the top. The browser never needed to decode the source recording.

## Measurement

- Start with the same 1080 × 1920, 30 fps H.264 cut without a title. Keep all framing, captions and artwork. Extract the two title events from the ASS export.
- Render 84 frames in FFmpeg with libass. Compare with 84 transparent PNGs from [Remotion renderFrames](https://www.remotion.dev/docs/renderer/render-frames) 4.0.549 using one local Chromium worker, followed by an FFmpeg overlay. Both outputs use libx264, two encoding threads, veryfast and CRF 17 without audio.
- Time each process from launch to exit. Sample the sum of resident memory across its process tree every 60 ms. This can double-count shared memory and miss short spikes. These are single runs on a busy 7.1 GiB laptop, with different animation designs. They estimate local overhead only.

| Step | Wall time | Peak summed RSS |
| --- | ---: | ---: |
| FFmpeg with ASS | 1.65 s | 332 MiB |
| Cold browser layer, initial 160 px strip | 40.88 s | 1388 MiB |
| Cached build after increasing the strip to 184 px | 15.92 s | 1236 MiB |
| FFmpeg with rendered PNGs | 1.64 s | 342 MiB |

The cold first frame arrived after 34 s. The cached build reached it after 9.1 s. Independently rendering frames 9, 43, 50, 66 and 83 returned the same PNG bytes as sequential rendering. After the last frame the overlay disappears. A full-length export retained the reference audio bit for bit.

## Decision

Keep ASS as the default. The experiment lives outside the app and adds no package to the main installation. Check [Remotion's license](https://www.remotion.dev/license) for the intended deployment before distributing any integration. The project MIT license covers our own code.

For a future opt-in renderer, cache the finished strip by template version, font, geometry, text and timing. Reuse that strip across audio comparisons. Limit browser concurrency to one on this machine. Test text fit, accents, seeking, missing browser fallback and invalidation before exposing the renderer in Studio.
