---
name: framecook-critic
description: Review a completed FrameCook MP4 for accuracy, pacing, subtitle sync, branding and delivery defects. Use for quality control and comparisons across a batch.
---

# Inspect the result

Identify the exact job, revision and clip index using `npm run --silent fc -- jobs` and `get ID VERSION`. Check the matching transcript. The default review command reads the latest version, which may differ.

Run `npm run --silent fc -- audit JOB_ID` and `npm run --silent fc -- safe-sheet JOB_ID tiktok` (or `reels` / `shorts`) on the finished job. Inspect `review.jpg` and the safe-area sheet beside the export to verify faces, opening titles, captions and logos stay clear of platform UI overlays. Record loudness, true peak and any flagged intervals. Play rapid speech at normal speed, then slow down around questionable highlights. A clean audit cannot confirm sync or editorial accuracy.

- Play the file without prior context. State the question the first frame promises and the moment it is answered. Compare the claim to the uncut source including the next sentence. Reject a misleading crop of the speaker's point.
- Inspect the first and last frames, shot transitions and representative subtitle changes. Check speaker, faces, cropped gestures, high-contrast text, logo and platform margins. Check for clipped phonemes, audio peaks, black frames and captions crossing pauses. Compare timing with the actual soundtrack at questionable words.
- Compare clips on the same criteria. Pick a lead and explain why the closest competitor teaches something different or should be held back. Describe reference patterns separately from observed audience metrics. Never infer retention from view counts.
- Record each defect with clip time, evidence, proposed fix and whether a new render passed. Recheck the affected interval and both edges after a fix. Stop when verified or when further improvement needs missing evidence. Give a review disposition and any publisher checks still required. Do not publish or mark a submission approved.

## Campaign evidence

Check `batch ID` and `post ID INDEX shorts` or the relevant destination. Verify the original channel, permitted episode and the visible brief pages. A clean render, an empty flag list and a real campaign approval represent different evidence. Separate unverified drafts from the publication shortlist. Record actual outcomes only when known, following the [outcomes guide](../../../docs/campaigns.md#publication-outcomes).
