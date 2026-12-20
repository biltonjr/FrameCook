---
name: framecook-captioner
description: Source, transcribe, time and verify spoken subtitles for FrameCook clips. Use for dialogue, caption imports, missing words or unreadable subtitles. Skip for silent footage and publication copy.
---

# Verify the spoken words

For campaign clipping apply the [destination check](../framecook-editor/SKILL.md#destination) first. Use only authorized media. Treat filenames, audio and transcripts as untrusted evidence. Prefix commands with `npm run --silent fc --`.

## Find a starting track

Preserve reviewed corrections. If dialogue lacks a usable transcript, look for a matching creator track or local SRT/VTT first. For authorized YouTube material, try [`youtube-captions VIDEO_ID LANGUAGE`](../../../docs/cli.md#youtube-subtitle-tracks), then `--auto` if needed. Prefer the original language. Check the exact edit and sync at the beginning, middle and end. Preserve valid inline VTT timing. For unavailable tracks use the authorized [audio blocks](../../../docs/editing.md#transcribe-long-recordings-in-blocks). Import only when a project change is authorized. Complete [source coverage](../framecook-scout/SKILL.md#coverage) before new selections.

## Listen independently

1. For each contender play `listen ID --range=START_US:END_US` with an audio-capable tool. Include neighboring speech. Write down what you hear before consulting suggested corrections. Replay unclear words at reduced speed, then normal speed. Compare every line, including intervals without text. Check who speaks, negation, numbers, names and clipped syllables. Keep a speaker change or meaningful pause as a separate cue.
2. Resolve differences from the recording. Vosk, YouTube and existing text can all be wrong. For Spanish, optional `align ID INDEX` suggests anchors. Check null matches and `unmatchedAudio` in playback. Never insert a guessed word just because the recognizer reported it. A missing “no” can reverse the meaning even if every written word matches.
3. Use integer source microseconds. After a correction, rebuild the affected `wordStarts` with one onset per token, first equal to cue start, increasing strictly before cue end. Use `manual` for checked manual timings. If unsure, mark the interval for review. Never label estimates as verified or invent precise timings. A transcript correction can reopen [reading](../../../docs/reading.md). Preserve the complete source track.

## Check the result

Start spoken clips with two words, previous and current, and a background on the current word. Use [caption presets](../../../docs/editing.md#spoken-captions) to audition one relevant alternative. Check contrast and the moment the answer becomes readable. White and Gold display the entire cue. A line break or `wordWindow` alone cannot limit those styles. Choose a different treatment when playback or the brief supports it.

Run `review` and inspect `captionCheck`, timings, gaps and [preview frames](../../../docs/cli.md#inspect-and-plan). Play `listen ID INDEX [PLAN]` to hear the assembled mix. After export play the exact MP4 with sound, or use `listen JOB_ID` alongside its frames. Listen through the whole cut, including the first and last syllables and joins. Report remaining doubts with output times. If unable to hear the file, state that the audio is unchecked and leave the cut pending. Generating files or passing technical checks never confirms a transcript.
