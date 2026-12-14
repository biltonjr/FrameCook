---
name: framecook-hook
description: Write and test short opening cards and separate platform titles for a selected FrameCook excerpt, grounded in its spoken answer.
---

# Opening card

Read the opening and payoff of the selected cut with `npm run --silent fc -- review ID INDEX` and inspect its middle in `context ID`. For an unsaved proposal use its source ranges.

Draft two alternatives, such as the customer's objection in their own words and the specific decision the viewer faces. For each, name the line that answers it. Reject claims that depend on a later part of the interview, attribute the host's words to the guest, inflate a number or imply guaranteed results. If the speaker opens by giving the answer, supply the missing situation instead of repeating the line.

Read the card aloud over the first three seconds. Aim for one glance. Check the actual frame for face, logo and caption conflicts. Return the chosen hook, a rejected alternative with the reason and a separate publication title following the current brief. Mentions in a draft are plain text until the publisher checks them on the platform.

Test the spoken line without a card first. For a two-part question set hookStyle to split, insert a line break at the turn and choose hookMotion independently. Use review to check the openingTitle spans. A hidden title disables the effect. Compare versions with the same voice level and report what changed. A combined change to timing, text and sound cannot isolate a single cause.

## Controlled variants

Use [Hook Lab](../../../docs/cli.md#hook-lab) only when authorized to append variants to the current project. Compare the base and one change on shared footage. A fixed card baked into the source cannot be rewritten by changing the hook. Check the visible card and the platform-specific `post` separately.
