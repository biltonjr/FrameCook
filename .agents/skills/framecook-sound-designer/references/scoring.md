# Score a change in meaning

Use when a score could change how the viewer reads the scene or a campaign specifies music. Check the permitted track, excerpt, duration and destination first. If the recording already contains music, audition that passage alone. Two unrelated pulses or keys can obscure a good performance.

## Choose what leads

- **Dialogue.** Hear the full thought without score. Mark the word that resolves uncertainty and the breath or reply after it. Try introducing harmony after recognition. If a chord makes an ambiguous pause sound guilty, heroic or sad, compare without it. Keep the narrower reading supported by the source.
- **Action.** Find a repeatable movement and one break in the pattern. Try a pulse across attempts, then clear space for the sound of the decisive attempt. A rising cue can work during a known countdown. An unexpected failure loses surprise if the swell begins before any visible danger.
- **Featured song.** Locate the actual pickup, downbeat, lyric, phrase change and decay in the authorized excerpt. Choose where the viewer needs the lyric or movement to land. Let an action span several beats. Change scale or group size on a phrase boundary only when the development is visible. Preserve the required passage and truthful action if the two clocks disagree.

## Place a phrase

Choose an entry that changes the question, a point of emphasis and an exit that hands attention back. Audition two entry points against the same picture. For a reunion, try starting under the search, then only after mutual recognition. The first can reveal the outcome. The second may cover a whispered name. Room tone can beat both.

For a steady track, the pulse interval in seconds is `60 / BPM`. Measure a real attack in the file. Count from there, allowing for pickups. At 100 BPM a downbeat at file 1.10 s puts the next four-beat bar at 3.50 s in 4/4. To align that bar with output 2.80 s, a continuous bed can start at file 0.70 s (`music.start: 700000`). Verify the passage by ear, including the chopped pickup. Recount after a tempo change or loop. A BPM label alone gives no phase.

## Translate to FrameCook

- **Full bed.** Use [music trims and fades](production.md#mix-a-full-length-bed). The track starts with the clip and repeats the selected range. Check the last bar against the first for a repeated lyric or unresolved chord. Inspect the bed at the turn in [spot](../../../../docs/editorial-direction.md#spot-picture-and-sound). Ducking follows speech windows and can bridge a pause. It cannot guarantee an intentional musical rest.
- **Local cue.** For a wait from output 2.00 to 4.40 s, try an authorized `audioClips` passage starting at 2.00 s for 2.20 s, fading over its final 0.30 s. This leaves 0.20 s of original sound before the answer. Adjust to the actual reverb and consonants. A file attack at 0.35 s with zero offset lands at 2.35 s. Check the [placement rules](production.md) for gain, permissions and campaign constraints.

Listen through the return to speech, then mute only the score. Say what changed in the interpretation. If the score supplies the only evidence of danger, success or intent, remove it. If a mandatory track conflicts with the line, try another permitted passage or edit point and flag any remaining conflict.
