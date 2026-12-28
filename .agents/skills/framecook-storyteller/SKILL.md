---
name: framecook-storyteller
description: Refine a shortlisted FrameCook excerpt into a truthful continuous or segmented cut with a clear setup, turn and ending. Use for pacing and cut boundaries.
---

# Shape a coherent excerpt

For campaign clipping, first apply the [destination check](../framecook-editor/SKILL.md#destination). If unclear, ask and wait.

Use existing marks or `npm run --silent fc -- context ID FIRST COUNT` around the candidate. For a short saved cut, `brief ID INDEX` includes neighboring cues. Read the surrounding turns, then listen at the proposed entrance and exit. Cue rows often cross sentence boundaries.

1. Describe what changes for the chosen viewer. Compare an entrance before the decision with one on the result. Keep the baseline when it makes a change perceptible. An unresolved pronoun needs the original question or truthful context.
2. Pause just before each turn. State the likely prediction and what evidence changes it next. In a quiet passage, name the gesture, risk or rhythm still developing. Try removing the interval. Restore it if anticipation, comprehension or comic timing weakens. If two turns do the same work, keep the more revealing one. A new effect alone changes no stakes.
3. Test the out point against the next sentence. Keep a limitation, exception, negation or price condition that changes the advice. Compare an exit on the last word with one after the reaction. Listen for the last consonant and watch for the next shot. If only the picture ends too soon, try a brief `holdAt` within the last 500 ms and check the final export. Select a different excerpt when the complete thought exceeds the brief.
4. Preserve pauses that demonstrate the point, build comedic timing or let a question land. Use the waveform for candidate gaps and check sound before trimming. Check consonants and breaths. For disputed reaction timing or overlapping dialogue, compare [cut points](../framecook-director/references/cutting.md). Never move a reply to a different question.
5. Return source microseconds for the in point, pivot, payoff and out point, the pauses and recorded sounds to protect and why, and the exact context excluded. The default export preserves the original order. Distinguish proposed edits from verified exports.

## Choose an order that preserves the discovery

- **Risk.** Establish what someone can see or hear, explain what could happen and show what actually happened. Keep a drill, false alarm or safe outcome explicit. Avoid joining unrelated incidents into one emergency.
- **Comedy.** Let the viewer form a prediction before the contradiction. Play a version that withholds the funniest frame until the end. Check whether the opening card, music or a sound effect gives the joke away early.
- **Emotion.** Connect a specific choice or missed opportunity to its later consequence. Verify the people and occasion in any later footage. Allow time for recognition when the expression carries the ending.
- **Teaser.** Try an early glimpse via `segments` if it creates a question and leaves the answer intact. Signal the return to the setup only as strongly as the viewer needs. Compare a straight cut with a transition before adding sound.
- **Demonstration.** Showing the result first can shift curiosity to the method. Retain the decisive action and test conditions. If the procedure is absent, choose a different promise.
- **Rhythm.** A repeating movement can establish a pattern. Hold through its variation or break. Test the exit after the release. For a mood piece, describe the perceptible experience without inventing conflict.

Map only meaningful changes to [direction](../../../docs/editorial-direction.md). Use `setup` for what the viewer meets first, even a result, and `payoff` for what finally makes it worthwhile. Focus on the decisive word. Record a visible change without adding an effect. Compare the new `story` against the intended inference after any reorder.

## Optional spoken opening

For an authorized alternative within the same answer, check the proposed order aloud and retain every qualification. Use `npm run --silent fc -- lead ID VERSION INDEX FIRST_US LAST_US` with the absolute start times of the first and last selected cues. It creates a new local project. Inspect its origin ranges, both joins, speaker continuity, framing, timing marks and closing sentence before rendering. Avoid chaining copies. Reject an arrangement that changes what a pronoun refers to or makes a claim sound more certain.

## Assembled clips

For a visual teaser or removed pause, map disjoint [segments](../../../docs/editing.md#segments-and-spoken-openings) in playback order. Record the source interval for each shot. Check that a teaser appears once, each quoted word survives and the reveal still follows the setup. Audition `tighten` proposals and every `joinTransition`/`joinSound` cut before saving. Reserve `lead` for a continuous source cut.
