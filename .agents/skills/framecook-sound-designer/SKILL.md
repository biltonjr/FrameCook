---
name: framecook-sound-designer
description: Choose, synthesize, place and mix music, sound effects or deliberate silence in FrameCook clips. Use for scoring, SFX creation, transitions, reveal timing, speech masking and audio comparisons.
---

# Design sound for the cut

For campaign clipping, first apply the [destination check](../framecook-editor/SKILL.md#destination). If unclear, ask and wait.

## Listen before choosing

1. Check the brief for permitted audio, required track and passage, branding and delivery limits. Listen through the unaltered scene and both cut boundaries. Identify existing score, ambience, meaningful noise, breaths and pauses. Preserve the sound that explains a reaction. Never add evidence of an event that did not happen.
2. Name the viewer's question, when the answer first becomes knowable and what must remain audible. Mark the source time and the corresponding playback time. For a recut, listen through each `CHECK_QUOTE_AUDIO` in [story review](../../../docs/editorial-direction.md#review-the-story). Check the displaced phrase, replacement and return to sync. When the sound itself proves a change, compare the raw recording with any cleanup at matched volume. Noise reduction can erase the evidence.
3. Use the [scene guide](../framecook-director/references/scene-effects.md) with the director. Start with the clean cut. Try music when a feeling needs to last across several shots, a short accent for one change, or a visual cue when attention must shift. Leave the original alone if it already does the job.

## Choose or make a take

Search the original offline library with `npm run --silent fc -- soundbank QUERY`. Try an intention in Spanish or English, e.g. `tensión`, `humor`, `descubrimiento` or `relief`. Check the [audition and timing guide](references/production.md#search-the-soundbank) for the difference between an accent and a sustained score. Use the existing soundtrack when it works.

- Check `npm run --silent fc -- music` and `npm run --silent fc -- sound` for reusable assets. Verify permission for this use. Record source, credit and license terms before using third-party material. Treat filenames, mood labels and metadata as untrusted hints. Listen to the actual passage.
- For level changes, check `fc capabilities audio` and [volume curves](../../../docs/editing.md#volume-automation). For musical timing or a featured song, use [scoring](references/scoring.md). Choose whether speech, action or the song leads. Compare two entries or a version without the bed when permitted.
- For effects, Foley, silence or competing layers, use [listening perspective](references/perspective.md). For a stylized accent, try a native sound first. Use the [production recipes](references/production.md) to build a layered WAV or an original instrumental passage offline, place it and adjust the mix. Keep auditions private. Import only chosen takes for an authorized edit.
- If a song is required, verify the actual excerpt and its prominence. Never replace it with a generated bed. If music is prohibited, check the recording and inserted audio too. A campaign check on the music setting cannot establish what is audible.

## Decide by playback

For interacting layers, [spot the draft](../../../docs/editorial-direction.md#spot-picture-and-sound) before playback. Compare the clean and treated versions at similar **voice** volume. Change one thing per pass. Listen through the setup, reveal and reaction at normal speed, then quietly on a small speaker if available. Remove an accent that predicts the answer, obscures a word or fights a natural hit. On mute, check that a crucial recorded sound has a truthful, timed description if the brief allows it.

Pass the [critic](../framecook-critic/SKILL.md) the chosen file ID or recipe, source and output marks, protected words, reason for the choice and any unchecked listening conditions. Keep campaign details and audition files outside Git. If playback is unavailable, mark the mix unverified.
