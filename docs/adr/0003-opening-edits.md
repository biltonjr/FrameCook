# Opening edits on a local workstation

> The basic opening path remains supported. Following the [graphics benchmark](0004-graphics-benchmark.md), the optional renderer has since moved to [HyperFrames](../../motion/README.md). Ordered segments also support spoken teasers without transcoding a separate source.

## Decision

Keep title motion, framing and sound on the current renderer. Use the browser for interactive preview, libass for the opening text and FFmpeg for picture and sound. Keep existing revisions static and silent unless the editor selects an effect.

## Constraints

- A seek into the middle of the second phrase must show the same stage of its entrance as uninterrupted playback. Derive motion from the phrase clock. Check final wrapping in the rendered file.
- Cropping and animated scale affect the picture before text and logos. A decoded test measures the subject width before, during and after a zoom.
- Mix a deterministic sound at the last phrase entrance. Match the input channel count and limit peaks. Test the saved file with stereo audio.
- A spoken opening changes the order of the recording. Assemble a separate editable source and record the source revision and the three ordered intervals. The extra local MP4 and one transcode let playback, seeking and audio analysis keep a continuous clock. Review both joins. A transcript boundary can fall inside a word.

## Alternatives

Remotion's [frame renderer](https://www.remotion.dev/docs/renderer/render-frames) could support a future graphics layer with complex React layouts. Its [browser setup](https://www.remotion.dev/docs/renderer/ensure-browser) and [media renderer](https://www.remotion.dev/docs/renderer/render-media) would introduce an additional runtime path for export. The current effects already work with the installed video tools.

Revisit this decision for a concrete composition that needs independent graphics layers. Benchmark identical short sequences at 1080 × 1920, check cold start, elapsed time, peak memory, seeking and output fidelity, and review distribution terms before adopting another renderer. No comparative performance claim is implied by this decision.
