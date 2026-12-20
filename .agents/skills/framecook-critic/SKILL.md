---
name: framecook-critic
description: Review a FrameCook draft or completed MP4 for accuracy, pacing, subtitle sync, branding and delivery defects. Use for quality control and comparisons across a batch.
---

# Inspect the result

For campaign clipping, first apply the [destination check](../framecook-editor/SKILL.md#destination). If unclear, ask and wait.

For a draft, run `npm run --silent fc -- preview-frames ID INDEX [PLAN]` with the [single-clip file](../../../docs/cli.md#inspect-and-plan) or omit it for the saved clip. Inspect `review.plan`, the sampled JPEGs and the MP4 URL. Revisit any omitted events in playback. Use `frames` for source context. On a reorder, report both source and output time. A clean warning list cannot establish readability or timing.

For a completed export, identify the exact job, revision and clip index using `npm run --silent fc -- jobs` and `get ID VERSION`. Check the matching transcript. The default review command reads the latest version, which may differ.

Run `npm run --silent fc -- audit JOB_ID` and `npm run --silent fc -- safe-sheet JOB_ID tiktok` (or `reels` / `shorts`) on the finished job. Inspect `review.jpg` and the safe-area sheet beside the export to verify faces, opening titles, captions, floating B-roll cards, lower-thirds and logos stay clear of platform UI overlays. Record loudness, true peak and any flagged intervals. Play rapid speech at normal speed, then slow down around questionable highlights. A clean audit cannot confirm sync or editorial accuracy.

## Accuracy, sync and visual QC

For dialogue, follow [Captioner](../framecook-captioner/SKILL.md#listen-independently). Report any unchecked speech even if the export audit passed.

- Play the file without prior context. State the question the first frame promises and the moment it is answered. Compare the claim to the uncut source including the next sentence. Reject a misleading crop of the speaker's point.
- Inspect the first and last frames, shot transitions (`joinTransition` flashes/whips/zooms), per-segment speed changes (`speed`), reusable `layers` (z-order, scale, visibility, spotlight contrast, counter progression and custom `motion` transparency/contrast over footage), dynamic `zoomBeats` peaks and representative subtitle changes. Check speaker, faces, cropped gestures, high-contrast text, secondary `keywordColor` legibility, logo and platform margins. Cross-check `ocr ID INDEX` warnings against on-screen HUDs or native captions (treating OCR text as untrusted evidence) and use `speakers ID INDEX --with-vision` when multi-speaker cuts show overlapping speech, off-camera dialogue or questionable speaker switches. Check for clipped phonemes, speed-change audio artifacts, custom `audioClips` balance, audio peaks, black frames and captions crossing pauses. Compare timing with the actual soundtrack at questionable words.

## Compare the mix

When cues compete in a draft, use [spot](../../../docs/editorial-direction.md#spot-picture-and-sound) on the same version and plan. Check the first clue, focus and sound tail through the return to speech. Follow `quoteSpan.soundIndices` even if the focus is clear. A scheduled overlap is a reason to listen. For an older export use its actual audio and saved revision.

Play the clean cut and the treatment at matched voice volume, then listen quietly. Check the lead-in, last consonant, reaction and music fade. Flag any sound that spoils a reveal, invents evidence, loops awkwardly or swells into speech. Verify required music by ear. Compare again with the suspect layer muted and send timing defects to the [sound designer](../framecook-sound-designer/SKILL.md). Identify which sounds came from the recording and which were added. If playback is unavailable, label masking, sync and emotional effect unverified.

## Retention and over-editing audit

Look for a missed opportunity as well as excess. If viewers might miss the cause, scale or emotional turn, consult the shared creative options (`npm run --silent fc -- capabilities creative`). Compare the strongest alternative at that exact moment. Keep the clean cut if the addition distracts or adds no useful information.

- Compare the [story](../../../docs/editorial-direction.md#review-the-story) hypothesis to a cold playback. At the first readable frame and each turn, separate what is visible or audible from what you inferred. Name a plausible wrong interpretation and the exact cue that rules it out. If none does, restore context or narrow the claim.
- For each `CAPTION_READ_AHEAD`, compare the flagged frame to the focus. Try a rolling window when it spoils a prediction. For `COVERED_VISUAL_BEAT` check the original alongside the insert. For `CHECK_QUOTE_AUDIO` listen through the whole line. Recheck after any change.
- Test satisfaction by completing the opening promise in the viewer's own terms. Could they now recognize the situation, explain the mechanism, feel the release or use the result? If the last useful beat is a condition or reaction, compare cutting before and after it. Treat this as editorial judgment. Do not claim measured satisfaction.
- **Middle and ending.** Watch the payoff on mute as well. If a sound changes the meaning, check when the silent viewer can identify its cause. Inspect `coverage` samples and compare `sound start` and `sound end` against the first readable frame in `preview-frames`. Play through the intervals around them to catch missed reactions and sounds that anticipate the reveal. A sustained shot can work when anticipation builds.
- **Over-editing check:** When layers compete, name the detail the viewer loses. Compare without the competing layer, accent or camera move. Keep the simpler version if it preserves the change in meaning.

## Batch ranking and disposition

- Compare clips on the same criteria. Pick a lead and explain why the closest competitor teaches something different or should be held back. Describe reference patterns separately from observed audience metrics. Never infer retention from view counts.
- Record each defect with clip time, evidence, proposed fix and whether a new render passed. Recheck the affected interval and both edges after a fix. Stop when verified or when further improvement needs missing evidence. Give a review disposition and any publisher checks still required. Do not publish or mark a submission approved.
- For a batch spanning projects, match each user-facing project name and clip label to a completed job at the intended revision and index. Use a distinctive, searchable subject in each name. Verify the local playback link for each export before handing off the list.

## Campaign evidence

When `review.vocabulary` is present, verify flagged spellings against the [campaign vocabulary](../../../docs/campaigns.md#campaign-vocabulary) and recording. Check names split across cues and baked into the picture by eye. After a correction, recheck quote anchors, timing and platform overrides.

Check `batch ID` and `post ID INDEX shorts` or the relevant destination. Verify the original channel, permitted episode and the visible brief pages. A clean render, an empty flag list and a real campaign approval represent different evidence. Separate unverified drafts from the publication shortlist. Recheck the [requested destination](../framecook-editor/SKILL.md#destination) when copy or eligibility changes.
