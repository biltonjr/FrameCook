# Make and place a sound

Run from the checkout with dependencies installed. Use integer microseconds for project fields. A second is 1,000,000 µs. Keep the original clip available for comparison.

## Native accents

Use `hookSound` with `hookSoundAt` (`auto`, `open`, `turn`, `both`) for an opening card. Use `joinSound` on the outgoing segment for a cut. Both share `hookLevel` (default −27 dB). For one occurrence use a source-timed direction step with `sound` following the [direction contract](../../../../docs/editorial-direction.md). For repeated focused karaoke keywords use `wordSound` (`auto` or a named sound) with `keywords`. Check how many hits actually play.

| Sound | Try it for | Starts before a join or focused word |
| --- | --- | --- |
| `tap`, `pop` | A small detail or comic interruption | 0 ms |
| `ding`, `chime` | Confirmation or resolution | 0 ms |
| `hit`, `boom` | Weight or impact, with room for the tail | 0 ms |
| `air`, `whoosh` | Light movement or a larger sweep | 100 / 140 ms |
| `riser` | A countdown the viewer already knows about | 480 ms |
| `rewind`, `glitch` | Replay or a stylized interruption | 220 / 40 ms |

Hooks have separate timing. A join near the end may lose its accent and automatic word hits may be suppressed near other sounds. Inspect the actual event list.

## Search the soundbank

Use `npm run --silent fc -- soundbank` for the full local list. Filter by a word, then audition only the candidates that match the scene. Each preset is original synthesis, reproducible from the checkout. It needs no download, API key or running service.

| Intent | Score for a sequence | Short cue for a single change |
| --- | --- | --- |
| A price or surprising answer | Keep the guess and reply clear | `register` after the full price or `impact` for a weightier turn |
| Tension | `countdown` at 92 BPM, denser ticking after halfway | `suspense` crests after 1.9 s. Avoid it if anticipation would spoil a surprise. |
| Humor | `mischief` at 116 BPM, plucked bass and mallets with a gap every fourth bar | `double-take` after the contradiction, if the real reaction needs help |
| Relief | `reunion` at 72 BPM, keys and sustained chords | Try room tone first. `glimmer` gives a more whimsical ending. |
| Discovery | `horizon` at 100 BPM, rising chords and a later drum entrance | `glimmer` once the discovery is visible |
| Action | `pursuit` at 128 BPM, offbeat bass with drums | `sweep` crosses the cut after 380 ms. Preserve any real contact sound. |

```sh
takes=$(mktemp -d)
npm run --silent fc -- soundbank tensión
npm run --silent fc -- soundbank countdown "$takes/wait.wav" 14.8
npm run --silent fc -- soundbank suspense "$takes/deadline.wav"
```

Music takes 2–120 seconds (default 20). Effects have fixed lengths. Use the returned `importAs` to choose the standard import command below. For a short passage that starts later, use the timed audio path. Store the preset ID, chosen duration and returned asset ID with the edit.

The file starts **before** the intended event by `cueUs`. For a deadline at output 4.2 s, start `suspense` at 2.3 s (4,200,000 − 1,900,000 µs) with `anchor: "output"` and `offset: 0`. Verify the crest against the rendered event. If the start would be negative, pick a shorter cue. Avoid subtracting a playback lead directly from a source clock across cuts or speed changes. Use the recipes below for adjustable tempo, key or custom combinations.

## Build an audition WAV

Use a new private directory. The helper runs offline, refuses to overwrite files and prints the path, duration in µs and suggested import type. These examples are independent auditions.

```sh
takes=$(mktemp -d)
composer=.agents/skills/framecook-sound-designer/scripts/compose.ts
node --import tsx "$composer" "$takes/price.wav" --layer=hit,0,-8 --layer=ding,120,-16
node --import tsx "$composer" "$takes/wait.wav" --bed=pulse --seconds=8 --bpm=88
node --import tsx "$composer" "$takes/attempts.wav" --bed=playful --seconds=8 --bpm=112
node --import tsx "$composer" "$takes/relief.wav" --bed=warm --seconds=18 --bpm=68 --transpose=-2
```

- **Effect.** Each `--layer=kind,delay,level` starts a native sound at a literal delay from the file start (integer 0–5000 ms, no automatic lead). Set the layer peak from −48 to 0 dBFS. Use 1–16 layers. The helper reduces excessive combined peaks. In the price example, the hit supplies weight and the quieter bell adds a second texture after 120 ms. Remove the bell if it competes with the voice. For a lighter version try `--layer=tap,0,-10 --layer=ding,60,-20`.
- **Music.** Choose one `--bed` and specify `--seconds` (0.5–120). The examples show default tempos. Adjust `--bpm` (40–200) and `--transpose` (−12 to 12 whole semitones). For a four-beat bar lasting three seconds, try 80 BPM. These are simple repeating four-bar instrumental patterns. If repetition, synthetic tone or lack of realism distracts, use cleared material or the original sound.
- **Import.** Listen first. For an authorized edit, run only the needed import, e.g. `npm run --silent fc -- sound "$takes/price.wav"` or `npm run --silent fc -- music "$takes/relief.wav" calm`. Both persist assets even if the draft is discarded. Replace the example IDs below with the returned IDs and check the imported durations.

## Adapt the sound to the scene

| What you hear in playback | Next take to audition |
| --- | --- |
| A heavy reveal sounds like a payment notification | Remove the bell. Try the hit alone after the last syllable and compare with the unaltered breath. |
| An animated card feels disconnected from its landing | Try `--layer=air,0,-18 --layer=tap,100,-10`. Start the file 100 ms before the landing. Avoid this lead if it would spoil the reveal. |
| A musical joke feels forced | End the playful passage one attempt earlier. Keep the final failed attempt and reaction dry. |
| A pulse vanishes on a phone | Try `--transpose=7` and check it under speech before raising gain. |
| A warm chord overwhelms a quiet admission | Delay the entrance until the reaction using a timed passage. Compare with room tone alone. |

For a new timbre outside the palette, describe the sound in physical terms first. A small metal object might need a short click, two quiet ringing tones at different pitches and a rapid decay. In a private local script, build each part with its own attack and decay, mix at 48 kHz with headroom and fade the file edges. Save the recipe and audition it in context. Use a verified recording when the exact sound matters to the story.

## Place a one-off accent or short musical passage

For the [price example](../../framecook-director/references/scene-effects.md), add this entry to the clip's existing `audioClips`. The file runs for 540 ms including the delayed bell. The clip gain is an additional adjustment.

```json
{
  "audioClips": [
    {
      "id": "price", "asset": "SOUND_ID", "anchor": "source", "at": 31200000,
      "offset": 0, "duration": 540000, "gain": -12, "fadeIn": 3000, "fadeOut": 42000
    }
  ]
}
```

Use a unique entry ID. Keep `offset + duration` within the file. A source anchor follows the picture across reorders and speed changes. The sound plays at its own rate and can spill across a cut. Use `anchor: "output"` for a fixed playback time, e.g. a reply moved independently of the picture. Recheck after edits. Reserve `sourceAudio` for replacing recorded sound.

For music only during a wait, import the chosen passage with `sound` and place it the same way. Set the duration and fade so it ends before the answer. This path has no automatic speech ducking and does not satisfy a required music setting.

## Mix a full-length bed

For the 18 s warm take, start with this clip field. Adjust by ear for the actual recording.

```json
{
  "music": {
    "track": "TRACK_ID", "start": 0, "end": 18000000,
    "gain": -16, "duck": 8, "fadeIn": 400000, "fadeOut": 900000, "enabled": true
  }
}
```

`start` and `end` trim the **track**. Playback starts at output zero and repeats that range across the cut. Supply enough material to avoid an unintended loop. `gain` sets the bed level in dB and `duck` reduces it further during speech. Caption windows can bridge brief pauses. Check actual speech, especially missing cues, quiet words and music swelling between sentences.

## Verify in the edit

Merge the chosen fields into a private [single-clip draft](../../../../docs/cli.md#inspect-and-plan). Run `npm run --silent fc -- review ID INDEX FILE`, then `npm run --silent fc -- preview-frames ID INDEX FILE`. Inspect `plan.events` for `audio:price` at `outputUs: 4200000` in the worked example. Music is continuous and has no such event. Play the preview through cuts and fades. If a word disappears, first move or remove the competing sound, then compare a lower gain. Follow the [editor](../../framecook-editor/SKILL.md) for authorized saves and exports.
