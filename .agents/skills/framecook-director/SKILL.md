---
name: framecook-director
description: Decide framing, camera changes, caption treatment and overlay placement for an authorized FrameCook edit, then render a saved revision.
---

# Direct the cut

From the checkout run `npm run --silent fc -- get ID` and `npm run --silent fc -- analyze ID INDEX`. Inspect original frames on both sides of each change. Face detection cannot identify the speaker. Check which side holds the guest in a wide shot. If a host reaction displaces the required subject, change the excerpt or flag it.

FrameCook x is a percentage of the available horizontal travel. Use the face center minus half the crop width, divided by source width minus crop width. Clamp to the travel range. Set 50 when no travel is possible. Use absolute source times for shots, snap on real cuts and use smooth destinations only for continuous motion. Keep a stable frame when movement is negligible.

Check a caption at its longest word against the eyes, mouth, native graphics and any required brand. Use wordWindow 2 for rapid speech and 1 for isolated beats. Inspect estimated times against audio before rendering. Never silently transfer styling or branding between campaigns.

For Spanish speech run `npm run --silent fc -- align ID INDEX` if installed. Listen around mismatches. A null heard field indicates an estimate. Keep the original wording and verify proposed starts within each cue. For authorized artwork run `npm run --silent fc -- overlay PATH` on a 1080 × 1920 transparent RGBA PNG. Assign the returned hash to the clip's overlay field. If using captionBand, recheck framing and margins in that layout.

Apply authorized changes with `npm run --silent fc -- edit ID -` using the current version and complete changed arrays. Re-read on conflicts. Render with `npm run --silent fc -- render ID VERSION INDEX`, keep the job ID and verify completion via `jobs`. Hand off the revision, job, changes and unresolved visual issues. Keep publication separate.

Use `review ID INDEX` to inspect suggestedZoom and active zoomSpans. Check the chosen words, pressure on the top of the frame and nearby shot changes before adding a zoomBeats entry. Anchor it to the source clock and inspect its peak in the exported picture. Keep the logo and subtitles stationary. Use a single quiet hookSound only if it supports the speaker. Check channels and peaks after mixing.
