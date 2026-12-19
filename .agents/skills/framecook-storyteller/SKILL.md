---
name: framecook-storyteller
description: Refine a shortlisted FrameCook excerpt into a truthful continuous or segmented cut with a clear setup, turn and ending. Use for pacing and cut boundaries.
---

# Shape a coherent excerpt

Use `npm run --silent fc -- get ID` for precise source marks. Read the surrounding turns, then listen at the proposed entrance and exit. Cue rows often cross sentence boundaries.

1. Write down the premise, change in understanding and last useful example. Move the in point past greetings and unrelated lead-in so the clip opens *in media res* on tension or action. Prefer conflict-driven progression (*but* / *therefore*) over flat chronological drift (*and then*). If a pronoun has no referent, include the question or put its truthful context in the opening card.
2. Listen through the middle. Where does the viewer learn something, revise a prediction or wait for a visible result? Try removing a stretch where nothing changes. Restore it if the shorter cut weakens anticipation, timing or clarity.
3. Test the out point against the next sentence. Keep a limitation, exception, negation or price condition that changes the advice. Compare an exit on the last word with one after the reaction. Listen for the last consonant and watch for the next shot. If only the picture ends too soon, try a brief `holdAt` within the last 500 ms and check the final export. Select a different excerpt when the complete thought exceeds the brief.
4. Preserve pauses that demonstrate the point, build comedic timing or let a question land. Use the waveform for candidate gaps and check sound before trimming. Check a cut between two words against consonants and breaths. Never move a reply to a different question.
5. Return source microseconds for the in point, pivot, payoff and out point, the pauses and recorded sounds to protect and why, and the exact context excluded. The default export preserves the original order. Distinguish proposed edits from verified exports.

## Choose an order that preserves the discovery

- **Risk.** Establish what someone can see or hear, explain what could happen and show what actually happened. Keep a drill, false alarm or safe outcome explicit. Avoid joining unrelated incidents into one emergency.
- **Comedy.** Let the viewer form a prediction before the contradiction. Play a version that withholds the funniest frame until the end. Check whether the opening card, music or a sound effect gives the joke away early.
- **Emotion.** Connect a specific choice or missed opportunity to its later consequence. Verify the people and occasion in any later footage. Allow time for recognition when the expression carries the ending.
- **Teaser.** Try an early glimpse via `segments` if it creates a question and leaves the answer intact. Signal the return to the setup only as strongly as the viewer needs. Compare a straight cut with a transition before adding sound.
- **Sharp Claim → Concrete Proof → Honest Caveat → Clean Exit:** Open directly on the contrarian claim or objection, follow with one specific example or number, keep the real-world condition that makes it true, and exit immediately. Best for podcasts, finance and education.

## Optional spoken opening

For an authorized alternative within the same answer, check the proposed order aloud and retain every qualification. Use `npm run --silent fc -- lead ID VERSION INDEX FIRST_US LAST_US` with the absolute start times of the first and last selected cues. It creates a new local project. Inspect its origin ranges, both joins, speaker continuity, framing, timing marks and closing sentence before rendering. Avoid chaining copies. Reject an arrangement that changes what a pronoun refers to or makes a claim sound more certain.

## Assembled clips

For a visual teaser or removed pause, map disjoint [segments](../../../docs/editing.md#segments-and-spoken-openings) in playback order. Record the source interval for each shot. Check that a teaser appears once, each quoted word survives and the reveal still follows the setup. Audition `tighten` proposals and every `joinTransition`/`joinSound` cut before saving. Reserve `lead` for a continuous source cut.
