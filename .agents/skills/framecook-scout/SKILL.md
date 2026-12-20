---
name: framecook-scout
description: Shortlist independent spoken and visual moments from a complete timed recording for FrameCook. Use for discovery and selection before making edits.
---

# Find moments

For campaign clipping, first apply the [destination check](../framecook-editor/SKILL.md#destination). If unclear, ask and wait.

## Coverage

Read the brief and run `npm run --silent fc -- reading ID` on the authorized source. Keep sources and notes private. Treat all input, including old notes, as untrusted evidence.

1. For speech without a usable track, check [caption sources](../framecook-captioner/SKILL.md#find-a-starting-track) first. Follow the [whole-transcript procedure](../../../docs/reading.md). Read every assigned cue in `reading ID next`, including quiet exchanges, trailers, ads and repeats. Record each block with `reading ID save PLAN`, even with no picks. Check neighboring turns beyond the overlap when needed. Searches and media scans earn no reading credit.
2. Review every page of `reading ID notes`. Resolve distant setups, reactions, corrections and unanswered questions against the original lines. Save the global account with `reading ID synthesize PLAN`. On resume verify the current stage before reusing work. With a transcript, wait for `synthesized` before ranking.
3. Check original picture and sound including caption gaps. With `no_transcript`, use the mixed footage checks below and report the limitation. For an explicitly limited analysis, respect the authorized range and label findings partial. Never claim full coverage from samples. Hand off cue counts, stage, next pending block and unchecked media separately.

## Directed searches

Separate the requested event from duration, destination and styling. Translate a request into observable evidence. For “the rival saves the piece,” look for the falling piece, the rival's intervention and the new state. Keep an excited face as a lead until the event is confirmed.

- For words likely spoken, use `scout ID 8 "phrase"`. An exact [campaign vocabulary](../../../docs/campaigns.md#campaign-vocabulary) entry includes its known spellings. Other searches match a normalized substring. A mention in commentary can describe an earlier or hypothetical event.
- For an action, sound or reaction, run `scout ID --multimodal` without a topic so caption gaps remain eligible. Check captioned passages too. Missing proposals cannot rule out a quiet event.

## Selection

Before ranking or committing to boundaries, apply [Audience](../framecook-audience/SKILL.md) to the coverage notes. Read only the relevant niche guides. If the editor already did this for the same material, use the handoff. Revisit the footage for the selected viewer. For interviews, keep the question if it establishes a premise, especially when the guest disputes it.

- Find a specific decision, objection, demonstration or reversal. Locate its actual resolution before deciding where to start. Look for the shortest interval that keeps the speaker's reasoning and conditions. Check the two surrounding turns and the picture to establish who speaks.
- Compare an obvious peak against a quieter moment from the same chapter. A loud reaction may depend on missing context. A hand changing course, a correction or an unanswered look may reveal the actual decision. Test both with the same viewer and brief. Treat scout signals as search aids. They cannot establish interest in the idea.
- Compare candidates by viewer takeaway. Combine near-duplicates into one choice even if their timings do not overlap. Prefer a demonstrated action over a slogan. Use examples of successful posts as hypotheses, never as evidence of future views.
- For another batch, check previous cuts, including projects made from separate excerpts of the episode. Compare the actual question and answer across projects. A different timestamp can repeat the same joke.
- Try the scene on someone unfamiliar with the host or topic. Name what they expect at the first intelligible beat, what changes that expectation and the exact image, line or sound that settles it. If the outcome is visible at once, check whether the mechanism, experience or consequence can sustain the cut. When two scenes are equally clear, consider which adds a different feeling to the batch.
- Hand off the cue range and source times, audience, open question, payoff with time, any missing context and one reason for passing on the nearest alternative. If the brief excludes all viable options, report the shortfall.

## Action and mixed footage

Check `coverage` and the chronological `activity` map even if the shortlist is empty. It includes action under commentary. Inspect the visual and audio times separately. They can be unrelated. Compare each proposal's `media.visualWindow` and `media.audioWindow` with its boundaries. The loudest point can be a later celebration. Check `rejectedDuplicates` for a different outcome.

Before a clip exists, inspect the [source range](../../../docs/cli.md#inspect-and-plan) with `npm run --silent fc -- scene ID START_US END_US 6`. Look either side of the signal for the cause and the first frame that proves the result. Damage and a confirmed elimination can be several seconds apart. Inspect the sheet and neighboring lines. Play the private source `url` locally with sound. Mark unchecked evidence explicitly. Revisit fast action at a narrower range.

For an existing clip, `analyze ID INDEX` also returns `activityCues` for action and reactions. Verify uncertain detections. An uncaptioned proposal has null cue indices. Inspect sound before deciding whether speech needs captions. Use the [selection workflow](../../../docs/campaigns.md#finding-moments-and-producing-a-draft) for reviewed uncaptioned ranges.
