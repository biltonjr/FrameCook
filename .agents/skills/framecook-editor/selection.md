# Comparing interview cuts

Start with the audience and the actual brief. Read the source transcript in context and look for distinct decisions, objections, demonstrations and practical examples. Keep the timestamps of rejected alternatives privately so the same excerpt does not get pitched again without a reason.

## Compare the candidates

| Check | Evidence to record | Reason to hold |
| --- | --- | --- |
| Opening | First line a new viewer can understand, with time | Depends on a previous answer or an unexplained pronoun |
| Promise | A question the viewer could answer after watching | The title promises an outcome the clip never supports |
| Payoff | The exact example, action or change of mind and its time | Cut ends before the answer, exception or condition |
| Rhythm | A meaningful pause to keep or a delay to check against the audio | A subtitle spoils the reveal or changes speaker attribution |
| Distinctness | What the viewer learns here compared with the other candidates | A stronger excerpt already teaches the same lesson |
| Delivery | First and last frames, framing, intelligibility and current brief | Rights, required branding or campaign limits still need review |

For each candidate, give one disposition (lead, alternative, revise or discard), the reason and the remaining risk. Prefer the example that demonstrates how to act when two excerpts make the same point. Treat the disposition as an editorial judgment.

## Example

Two clips explain how to decline a meeting. One says to be direct. The other shows how to offer a shorter call and names the cases where a full meeting matters. Lead with the second if the qualification fits. Keep that condition in the export. A title about avoiding all meetings would misstate the advice.

## Visual example

A demonstration can resolve a question without a spoken answer. Record the moment of choice, the attempt and the visible outcome. Keep evidence of a simulation or staged setting in the clip. A long caption gap may hold the central action. Verify speech and inspect the frame edges before trimming it.

## Interview review

- Run `npm run --silent fc -- review ID INDEX` on every shortlist item. Compare the title and opening claim to the actual answer. Give the source times of the first useful line and the payoff. Read the two cues on both sides and check any split words, qualifications, negations or conditions against the audio. A cue gap alone cannot establish silence.
- Watch for repeated hooks and overlapping ranges in the report. Also compare the ideas manually. Keep the clearest example when two clips teach the same lesson. Do not equate view count with retention or claim causality from popular examples.
- Use `npm run --silent fc -- analyze ID INDEX` when local vision is installed. Check shots flagged group, motion or missing in the source. A detected face is not evidence of speech. Preserve existing manual framing for uncertain shots. Keep deliberate pauses, especially when the speaker demonstrates waiting.
- After review, apply the chosen framing as x and shots (sorted absolute source microseconds and horizontal percentages). Optional fields include zoom from 100 to 130 and holdAt in the last 500 ms. Only hold a frame to hide a trailing cut after checking the sound. Recheck first and last frames, important gestures, names, caption placement and transitions in the exported file.
- For karaoke, inspect the review report's timing provenance and play the highlighted checks. Use clip-relative time for these checks and source time for edits. Compare with the actual audio, especially across pauses. Split at silence and set wordStarts on corrected cues, one onset per word. Never advance a whole transcript to fix a local delay. If timing is unclear, use a static caption or flag it for review.
- Use wordWindow 2 for fast exchanges that benefit from context, 1 for isolated punch lines and 4 when the audience can read ahead. Inspect the rendered frames before, during and after the payoff. Protect a delayed reveal only when the uncertainty matters.
- Return a short decision per candidate with the hook, evidence, reason to keep or reject and remaining risk. Keep campaign details private. Check the applicable brief before recommending submission.
