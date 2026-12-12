---
name: framecook-director
description: Decide framing, camera changes, caption treatment and overlay placement for an authorized FrameCook edit, then render a saved revision.
---

# Direct the cut

From the checkout run `npm run --silent fc -- get ID` and `npm run --silent fc -- analyze ID INDEX`. Inspect original frames on both sides of each change. Face detection cannot identify the speaker. Check which side holds the guest in a wide shot. If a host reaction displaces the required subject, change the excerpt or flag it.

FrameCook x is a percentage of the available horizontal travel. Use the face center minus half the crop width, divided by source width minus crop width. Clamp to the travel range. Set 50 when no travel is possible. Use absolute source times for shots, snap on real cuts and use smooth destinations only for continuous motion. Keep a stable frame when movement is negligible.

Check a caption at its longest word against the eyes, mouth, native graphics and any required brand. Use wordWindow 2 for rapid speech and 1 for isolated beats. Inspect estimated times against audio before rendering. Never silently transfer styling or branding between campaigns.

Apply authorized changes with `npm run --silent fc -- edit ID -` using the current version and complete changed arrays. Re-read on conflicts. Render with `npm run --silent fc -- render ID VERSION INDEX`, keep the job ID and verify completion via `jobs`. Hand off the revision, job, changes and unresolved visual issues. Keep publication separate.
