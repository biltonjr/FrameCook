---
name: framecook-hook
description: Test the opening picture, sound and optional card for a spoken or visual FrameCook excerpt against what it actually delivers.
---

# Decide what to reveal

For campaign clipping, first apply the [destination check](../framecook-editor/SKILL.md#destination). If unclear, ask and wait.

Use `npm run --silent fc -- story ID INDEX [PLAN]` and inspect the source around the answer. Carry the editor's audience hypothesis forward. If missing, use the [audience pass](../framecook-audience/SKILL.md) on the reviewed scene. Check the current brief for required text.

Compare the clean opening with one different premise. Identify the **first moment the viewer could know** each answer on mute and with sound. Use the result to choose a structure.

- **Prediction.** Show enough evidence to make a fair guess. For an auction, show the object and the estimate. Protect the sale price from the card, grouped captions, scoreboard and early cash sound. Drop the guessing game if the source already displays the result.
- **Mechanism.** Show the surprising result immediately when seeing *how* is worth staying for. Contrast “Will it fit?” with “How the wheels come off.” Drop the second if the mechanism is skipped.
- **Recognition or feeling.** Let a look, rhythm or juxtaposition establish the mood. Compare against a factual context line. Remove the card if it explains a joke the picture already tells or imposes an emotion the performance leaves open.

## Verify the opening

Freeze the first readable picture. Name what a stranger sees and what only a fan understands. If the first line starts with “that”, supply the missing referent with the actual question, a wider shot or a short card. Use a badge for one verified detail. Read over the first subtitle at playback speed. Remove duplication and inspect native text, faces and margins.

For a two-part turn try `hookStyle: "split"` with a line break. Inspect `review.openingTitle.spans` and the actual preview. A hidden title disables the effect. A baked card remains in the footage. If the entrance needs reordering, check continuity with [Storyteller](../framecook-storyteller/SKILL.md).

Return the chosen entrance, rejected alternative and reason, the evidence time, and what remains worth watching. For publication copy use only the [requested destination](../framecook-editor/SKILL.md#destination). Use [Hook Lab](../../../docs/cli.md#hook-lab) only with permission to append variants. Hold other settings constant. Adding a badge to a static base can also change animation.
