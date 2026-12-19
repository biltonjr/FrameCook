# Choose an effect at the moment the story changes

Watch the clean cut once. At each change, finish the sentence “The viewer needs to notice ___ now because ___.” If the answer is already clear, hold the shot. Try one change first. Treat each column as an option and keep only choices that help in playback.

| Situation and trigger | Music or original sound | Possible accent | Picture and reason to reject |
| --- | --- | --- | --- |
| A guess followed by the real price | Leave the estimate clear. Let a pulse fade before the reply if the wait needs tension. | Try a short `hit` just after the full price becomes clear. A soft bell can suggest a sale if the tone is playful. | Hold on the object through the guess. Cut to the reaction or try a small `snap`. Reject an early number, cash sound or graphic that spoils the answer. |
| Actual risk, uncertain outcome | Keep the warning, wind or footsteps audible. Try a low pulse only while uncertainty lasts. Drop it at safety. | Leave real impact sounds alone. Never invent alarms, cracks or collisions. | First show where the hazard is. Hold wide if a crop or `shake` hides the distance, safety equipment or outcome. |
| Deadpan joke or failed expectation | Keep the pause. A playful rhythm can fit repeated attempts. Stop it before the contradiction. | Try a single `pop` on a visible absurd detail. Lose it if laughter or a look carries the joke. | Cut dry to the reaction. Compare a hold against a `snap` after recognition. Reject a move that announces the joke. |
| Regret, relief or reunion | Leave the admission and breath exposed. Try warm sustained notes after recognition and fade into room tone. | Often none. Protect a name whispered under the reaction. | Hold or use a slow `drift`. Remove it if it crops out a second person's response or makes ambiguous emotion seem certain. |
| Sport, gameplay or rapid action | Match a sparse rhythm to repeated actions. Let original contact or game audio lead at the decisive moment. | Try `air` on a real change of direction or `rewind` for a clearly presented replay. | Cut on movement. Try `whip` only across matching motion. Drop it if the score, hit or landing becomes unreadable. |
| Explanation or surprising evidence | Keep dense dialogue clear. Try a restrained bed under a longer demonstration. | Try `tap` when one verified detail appears. Skip repeated keyword sounds. | Use a pointer or highlight on the proof. Remove it if it hides the unit, qualifier or source. |
| Music-led campaign | Use the authorized passage. Let a phrase complete and check the required start and end. | Avoid competing hits over a signature beat or lyric. | Cut on a phrase or movement. Undo a rhythmic cut that loses the featured subject or required branding. |

For a specific sound or musical arrangement, [search by the intention of this moment](../../framecook-sound-designer/references/production.md#search-the-soundbank). Check the time of the audible peak independently of the file start.

## Build the visual cue

- **Two shots.** Start with a straight cut. Set `joinTransition` on the outgoing segment only. Try `zoom` to connect two scales of the same subject, `whip` for compatible movement or a single `flash` for a deliberate time jump. Inspect frames on both sides. Set it back to `none` if continuity suffers. Check `joinSound` independently.
- **One shot.** In `zoomBeats`, use absolute source microseconds, duration 0.5–5 s and amount 1–15. Choose `smooth` for a gradual emphasis, `drift` for a sustained look, `snap` for recognition or `shake` sparingly for a stylized impact. Check `zoomSpans` for shortening or suppression near cuts.
- **A detail the viewer might miss.** Use a source-anchored pointer or mask in `layers`. If a relationship needs animation, build a silent asset with [motion](../../framecook-motion/SKILL.md). Check its first readable frame before placing sound.

## Worked comparison

Suppose a cut keeps 12–15 s, then 30–35 s at normal speed. The answer finishes at source 31.2 s, or 4.2 s into playback. Keep the join at 3 s clean. Compare the unchanged reaction with this optional clip field if the expression starts with the end of the reply.

```json
{
  "zoomBeats": [{ "at": 31200000, "duration": 800000, "amount": 5, "mode": "snap" }]
}
```

Separately try the [price accent](../../framecook-sound-designer/references/production.md) on the clean cut. If the face is already prominent and the price hard to hear, favor the unaltered reaction. Check again after any reorder or speed change.
