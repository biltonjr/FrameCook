---
name: framecook-storyteller
description: Refine a shortlisted FrameCook excerpt into a truthful continuous or segmented cut with a clear setup, turn and ending. Use for pacing and cut boundaries.
---

# Shape a coherent excerpt

Use `npm run --silent fc -- get ID` for precise source marks. Read the surrounding turns, then listen at the proposed entrance and exit. Cue rows often cross sentence boundaries.

1. Write down the premise, change in understanding and last useful example. Move the in point past greetings and unrelated lead-in so the clip opens *in media res* on tension or action. Prefer conflict-driven progression (*but* / *therefore*) over flat chronological drift (*and then*). If a pronoun has no referent, include the question or put its truthful context in the opening card.
2. Check middle retention on cuts longer than ~18 seconds: verify there is an internal re-hook, escalation or new complication every 8–12 seconds (*but*, *until*, *the problem is*). If a 10-second middle stretch goes flat, tighten it with `segments` or choose a stronger excerpt.
3. Test the out point against the next sentence. Keep a limitation, exception, negation or price condition that changes the advice. Exit ~150 ms after the payoff or reaction peak lands—before trailing wrap-up or host repetition erodes completion—or end on a natural phrase that loops cleanly back into the opening when the uncut speech genuinely supports it. Select a different excerpt when the complete thought exceeds the brief.
4. Preserve pauses that demonstrate the point, build comedic timing or let a question land. Use the waveform for candidate gaps and check sound before trimming. Check a cut between two words against consonants and breaths. Never move a reply to a different question.
5. Return source microseconds for the in point, pivot, payoff and out point, the reason for any pause kept, and the exact context excluded. The default export preserves the original order. Distinguish proposed edits from verified exports.

## Proven truthful assembly arcs

- **Peak-First Teaser → Rewind → Escalation → Payoff:** Lead with 0.8–2.0 s of the visible climax, fail or reaction via `segments`, pair the join with `joinTransition` (`flash`/`whip`/`zoom`) and `joinSound` (`rewind`/`whoosh`), then cut back to the short setup and resolve cleanly. Best for gaming, vlogs, experiments and stunts.
- **Sharp Claim → Concrete Proof → Honest Caveat → Clean Exit:** Open directly on the contrarian claim or objection, follow with one specific example or number, keep the real-world condition that makes it true, and exit immediately. Best for podcasts, finance and education.

## Optional spoken opening

For an authorized alternative within the same answer, check the proposed order aloud and retain every qualification. Use `npm run --silent fc -- lead ID VERSION INDEX FIRST_US LAST_US` with the absolute start times of the first and last selected cues. It creates a new local project. Inspect its origin ranges, both joins, speaker continuity, framing, timing marks and closing sentence before rendering. Avoid chaining copies. Reject an arrangement that changes what a pronoun refers to or makes a claim sound more certain.

## Assembled clips

For a visual teaser or removed pause, map disjoint [segments](../../../docs/editing.md#segments-and-spoken-openings) in playback order. Record the source interval for each shot. Check that a teaser appears once, each quoted word survives and the reveal still follows the setup. Audition `tighten` proposals and every `joinTransition`/`joinSound` cut before saving. Reserve `lead` for a continuous source cut.
