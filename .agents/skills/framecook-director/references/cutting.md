# Where to cut

Use for a disputed trim, a scene with multiple centers of interest or a jarring join. Start with the audience's question. Watch once without scrubbing. Find the last frame or sound needed to understand the outgoing shot and the first needed in the next. Compare two trims in motion with identical sound before adding a transition.

## Give the shot a job

| What must register? | Try | Change course when… |
| --- | --- | --- |
| Who caused the change | Establish hand, tool and target in one frame. Cut closer as the hand moves, matching direction, position and phase of movement. | Contact appears twice or a skipped phase could hide a failed attempt. Keep the continuous wide shot through contact. |
| What someone understood | Stay on the actual listener as the sentence ends. Return to the speaker when attribution matters. | A glance now reads as agreement, or the viewer cannot tell who spoke. Restore the two-shot or speaker. |
| An interruption | Let the viewer discover it in the background before reframing. Keep the subject's delayed awareness. | A face crop hides the entrance or a pointer predicts it. Compare a wider frame, as in the [BBC example](../../../../docs/editorial-evidence.md#an-interruption-at-the-edge). |
| Why a result changed | Match scale and position across the comparison. Preserve units and the changed variable. Signal elapsed time if it matters. | A jump implies instant results, a different specimen passes for the same one, or a before/after crop exaggerates change. Restore the missing condition. |

**Rhythm.** Listen for the end of a thought, then compare the image a little before, on and after it. An early cut can invite prediction, a synchronous cut can clarify cause, a late cut can let disbelief register. Keep the version where the intended question arises naturally. A pause with shifting eyes can be the fastest way to communicate doubt. Shorten repeated setup first. When anticipation stalls, find the last new clue before shortening the wait. Avoid changing the apparent difficulty or duration of a demonstrated feat.

**Spatial continuity.** Track the viewer's last fixation into the incoming shot. If a rightward run suddenly reverses or two speakers appear to look the same way, re-establish their relationship with a wide or neutral angle. Avoid mirroring logos, text or handedness. A deliberate jump can mark an omission. Use the [scene controls](scene-effects.md#build-the-visual-cue) only after trying the direct cut. Check any transition on both sides of the join for hidden action.

## Separate what we see from what we hear

- **J-cut.** Let an identifiable incoming sound motivate a search before the picture changes. Stay synchronous if an early answer would spoil the question or imply the visible person spoke.
- **L-cut.** Let the outgoing line finish over its actual consequence. In a continuous two-shot, reframing to the listener while leaving sound linked may be enough. For simultaneous supporting footage try a silent insert over the line.
- Use `sourceAudio` only when replacement is necessary. Suppose the incoming picture starts at source 12.0 s at output 3.0 s, and its continuous sound needs to begin 0.3 s earlier. At normal speed, `{"at":2700000,"start":11700000,"end":12000000}` in that array replaces the outgoing final 0.3 s. Confirm the discarded sound is expendable and the incoming line plays once. At 3.0 s the linked track resumes. Check captions, mouth movement, room tone and any speed change. Reject an invented reaction, a displaced qualifier or a broken return to sync.

Compare the chosen trim with the original in [spot and preview](../../../../docs/editorial-direction.md#spot-picture-and-sound). Explain the difference in what the viewer understands, including a reason to keep the original.
