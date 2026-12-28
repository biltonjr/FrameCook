# Editing steps

Use the section for the current decision. See [Editor](SKILL.md) for campaign entry.

## Select

On the original, resume `fc reading ID` and process pending blocks, synthesis and notes. Use `scout ID --multimodal` for visual action, [scene ranges](../../../docs/cli.md#inspect-and-plan) for context and `listen` for audio. Pass on the stage, reviewed and total cues, unchecked ranges and any limits on access.

For each candidate give the supported audience, source times, why it works and the main risk. Separate observations from hypotheses. Preserve pauses and original sounds that carry meaning. Avoid promises of views. An empty shortlist is valid.

## Shape

State what the viewer already knows and the moment that changes it. For a share angle identify a recipient and reason. Drop it if unhelpful. In [direction](../../../docs/editorial-direction.md), use `intent` for the viewer and promised change, each `why` for the likely inference, and `check` for an observation that would change the choice. Anchor each step to a quote or visual mark in playback order. Keep source and output times distinct. Empty beats in `story` mean direction is absent. Use [research](../../../docs/editorial-evidence.md) only for a disputed or unfamiliar pattern.

- For story structure use [Storyteller](../framecook-storyteller/SKILL.md). For entrances and controlled alternatives use [Hook](../framecook-hook/SKILL.md) and [Hook Lab](../../../docs/cli.md#hook-lab).
- For framing and attention use [Director](../framecook-director/SKILL.md). For animation use [Motion](../framecook-motion/SKILL.md).
- For sound use [Sound designer](../framecook-sound-designer/SKILL.md). When image and sound interact, share one [spotting sheet](../../../docs/editorial-direction.md#spot-picture-and-sound) for the draft.
- For comparisons use [Critic](../framecook-critic/SKILL.md) and [selection checks](selection.md). One agent can handle multiple passes.

## Assemble

Use [produce](../../../docs/campaigns.md#finding-moments-and-producing-a-draft) for independent cuts or `direct` for anchored quotes. For linked or detached dialogue across shots use [compose](../../../docs/cli.md#multi-source-montages). Pin source revisions. Apply campaign settings to a fresh montage. Fork from the saved montage with explicit `from.retime` for different lengths. Check mapped layers, audio, captions and campaign settings.

## Verify and save

Use a private [draft](../../../docs/cli.md#inspect-and-plan). Check preview warnings and actual playback, including changed beats, joins, caption timing and safe areas. Revise and recheck before saving. Preview leaves the project unchanged.

For authorized edits use `fc edit ID - --compact` with JSON on stdin. Use `fc context ID 0 0` for the current version and complete clips array without transcript rows. Preserve unrelated edits. Re-read and merge on CONFLICT. Keep the returned ID and version. Times are integer microseconds and indices start at zero.

For a requested export use `fc render ID VERSION INDEX` and track `fc jobs`. Check the first and last frames, payoff, speech, captions, source context, safe areas and each destination's post. Share common findings once and highlight platform differences. State why to keep, revise or pass and the main unchecked risk.
