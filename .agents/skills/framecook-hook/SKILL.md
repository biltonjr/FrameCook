---
name: framecook-hook
description: Write and test short opening cards and separate platform titles for a selected FrameCook excerpt, grounded in its spoken answer.
---

# Opening card and hook craft

Read the opening and payoff of the selected cut with `npm run --silent fc -- review ID INDEX` and inspect its middle in `context ID`. For an unsaved proposal use its source ranges. Before drafting, read [the niche playbook](references/niches.md) for the campaign's vertical so the opening angle matches viewer expectations.

## Three-channel opening (0.0s to 2.0s)

A strong opening aligns three separate signals without repeating the same words:

1. **Visual (Frame 0):** Start on clear action, gesture, contrast or visible proof—never dead air or a greeting. Test the first frame muted: a viewer should grasp the setting and subject in under a second.
2. **Audio and cut (0.0s to 1.5s):** Enter _in media res_ on the tension, objection or oddity. When the speaker warms up slowly, pair with [Storyteller](../framecook-storyteller/SKILL.md) to lead with a truthful 1–2s visual/spoken teaser via `segments` rather than hiding a slow start behind louder text.
3. **On-screen card (badge + headline):** Do not echo the first subtitle verbatim. Use an optional 1–3 word `badge` for instant orientation (place, stakes, state or topic) and a headline of roughly 4–8 words that opens a question the clip genuinely pays off.

## Three-beat hook arc for clipping

- **Context lean:** Make the situation obvious in half a second through Frame 0 and the `badge` or opening clause. Confusion triggers immediate swipes.
- **Scroll stop:** Break autopilot with a real pivot already in the footage—a sharp cut, an audio cue on the opening beat, a facial shift or a contrast word (_but_, _until_, _however_).
- **Snapback / open loop:** Leave one clear unanswered question or expectation break that stays open until the clip's payoff.

## Five truthful triggers

- **Curiosity gap (no spoiler):** Ask or frame the mystery; never give away the punchline in the card.
- **Expectation break / irony:** Contrast a confident setup or common assumption with what actually happens in the footage.
- **Concrete specificity and stakes:** Prefer exact numbers, places, costs, countdowns or real consequences over empty hype words (_insane_, _crazy_, _unbelievable_).
- **Instant orientation:** When the speaker opens with a pronoun (_this_, _there_) or starts on the answer, put the missing real-world context in the card.
- **Visual proof first:** When the picture carries the shock, let a short teaser or tight opening crop sell the premise and keep the card ultra-brief.

## Five retention killers to reject

- Blog or essay headlines (_"The importance of..."_, _"How X works"_).
- Spoiling the answer or twist with a card, opening shot, music change or early sound effect.
- Repeating the exact first caption line word for word.
- Crowded cards (>8 words or 3 dense lines) that fail a one-glance read or cover faces, logos or platform UI.
- Exaggerated claims, invented numbers, attributed host lines, dropped qualifiers or implied guaranteed results.

## Draft, verify and isolate changes

Draft at least two psychologically distinct truthful alternatives (for example, a curiosity question versus an expectation-break/irony angle or a concrete-stakes angle). For each alternative, name the exact line or visual beat that pays it off.

Read the chosen card aloud over the first three seconds and check Frame 0 muted for comprehension and face, logo, callout and caption conflicts. Return the chosen hook (including any `badge`), the rejected alternative with the reason, and a separate platform `post` title following the current brief. Mentions in a draft remain plain text until the publisher checks them on the platform.

Test the spoken line without a card first. For a two-part turn set `hookStyle` to `split`, insert a line break at the turn and choose `hookMotion` independently. Use `review` to check `openingTitle` spans; a hidden title disables the effect. Compare versions at the same voice loudness and report what changed—combining timing, text and sound changes hides which variable mattered.

## Controlled variants

Use [Hook Lab](../../../docs/cli.md#hook-lab) only when authorized to append variants to the current project. Treat every hook pattern—and any past observation from `npm run --silent fc -- insights`—as a testable hypothesis, never as a guarantee of views or a template lock that restricts creative angles. Keep the same footage and change one setting. For an active animated base, use one variant such as `{"graphics":{"badge":"ROUND 2"}}` or `{"graphics":{"template":"kinetic"}}`. Verify badge text against the footage. On a static base, first enabling a badge also enables animation. Inspect the opening in `preview-frames` before drawing conclusions. A fixed card baked into the source cannot be rewritten by changing the hook. Check the visible card and the platform-specific `post` separately, and record real results only in `outcomes` (optionally tagging `creator`, `niche`, `testedVariable`, `variantLabel` or `experimentId`, leaving unknown metrics null).
