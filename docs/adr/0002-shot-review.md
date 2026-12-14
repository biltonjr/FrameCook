# 0002 · Assist framing and review on the host

> Current extension. The optional scanner measures lower-face motion. With two well-separated faces, [analysis](../../src/analysis.ts) may propose speaker changes or a split composition. Verify against audio. Use [the editing guide](../editing.md) for current controls.

Extends the first version's manual framing and editorial workflow.

## Analysis

The server validates the project revision, clip bounds and edit shape. One optional Python worker at a time runs FFmpeg with scene detection on reduced frames, samples five images per second for OpenCV YuNet and measures quiet intervals longer than 450 ms at −36 dB. This is a heuristic that can mark quiet speech. It cannot establish speaker identity.

A shot with stable single-face coverage uses a median horizontal crop. When the face leaves this safe region, continuous single-face detections can produce a simplified path. A large jump, tracking gap or uncertain group requires review. The worker streams frames and returns metadata to the local service. It does not store a face gallery.

The browser and CLI both receive proposals without creating revisions. The user's saved edit contains only the chosen settings. Analysis can be repeated after a change. No network request is needed after installing the optional environment.

## Timing and review

- Shot times and optional holdAt values use source microseconds. A smooth destination interpolates from the previous anchor. Ordinary destinations jump on the camera cut. The browser and FFmpeg share the segment definitions.
- Zoom applies inside the portrait crop, from 100 to 130 percent. Automated suggestions stop at 115 percent. The final hold freezes picture only, leaving sound and subtitle events on the original clock.
- Word emphasis uses source word marks when available. The fallback weights tokens by length and punctuation. Preview and ASS share those estimates. ASS rounds times to centiseconds. The source SRT cannot provide the exact timing of individual words.
- The editorial report checks cue intersections, gaps, repeated hooks and source overlap. It cannot judge whether an answer is complete, a qualification was lost or two answers cover the same idea. Review the source and exported frames before deciding.
