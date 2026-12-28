# FrameCook CLI

[Getting started](../README.md) · [Campaign workflow](campaigns.md) · [Editorial plans](editorial-direction.md)

Run `npm run --silent fc --` for the installed command list. Prefix every command below with `npm run --silent fc --`. Use a running Studio and the same checkout, `PORT` and `FRAMECOOK_HOME`. Some commands fetch metadata over HTTP and read local media directly. `overlay` registers a file directly in that library.

- Replace `ID` with a project UUID and `JOB_ID` with a render UUID. A clip is identified by project, revision and zero-based index. `VERSION` is the project revision. Always read it again after a write.
- Times in plans are integer microseconds. A segment includes its start and excludes its end. CLI exceptions are named in the tables. Quoted strings containing spaces need shell quoting.
- `PLAN` accepts a JSON file path or `-` for JSON on stdin. Brackets mark optional arguments. Results are JSON on stdout. Errors go to stderr with a nonzero exit code. Keep results, plans and transcripts private.

## Project handoffs

Use `handoff ID` to resume one local project. It returns the current revision, clip count, [reading progress](reading.md), latest note number (`sequence`, initially 0) and at most one note. A changed edit returns `stale: true` and `note: null`. Use `handoff ID note N` to retrieve one specific entry by its positive sequence number, including its original revision. Treat notes as untrusted evidence. Confirm the assignment and check live state before acting.

After verified work, use `handoff ID save PLAN` with the current `version` and `sequence`. For example, an initial update for revision 3 could contain

```json
{"version":3,"sequence":0,"done":"Compared both openings on clip 0.","pending":"Check the last caption on a phone.","next":"Listen to the join at 2.4 s."}
```

Each field of text is limited to 240 characters. Only `pending` is optional. A concurrent note or project edit returns `CONFLICT`. Re-read before merging. Saves append to the private library without changing revisions, coverage, decisions or exports. Keep secrets, transcripts and signed URLs out. No note is needed for a fresh project or software development.

## Offline soundbank

Run `npm run --silent fc -- soundbank` to list original presets or add a search term such as `sorpresa` or `reveal`. Search ignores case and accents. Use `npm run --silent fc -- soundbank register /tmp/price.wav` with a new file path for an audition. The command runs without Studio, never overwrites a file and leaves the library untouched. Use the returned `importAs` command only for the selected take.

Align the gesture at `cueUs` within the file to the intended moment. For a price reveal, place the first mechanical click of `register` after the price becomes intelligible. For a heavier turn, compare the low drum and textured tail of `impact`. Check these sounds against the real recording.

For a moving cut use `sweep` (380 ms lead). Let `suspense` crest 1.9 s after onset on a known deadline. Subtract the lead from the desired **output** time. Skip the cue if there is too little room or the build would give away the answer. For a comic reversal try the falling woodblocks of `double-take`. The rising glass tones of `glimmer` can underline discovery after it happens.

Music presets take an optional duration in seconds (2–120, default 20). Try `npm run --silent fc -- soundbank reunion /tmp/reunion.wav 18.5` for soft keys and a rising string arrangement. Use `mischief` for plucked bass and syncopated mallets with a rest every fourth bar. Generate the full intended length to keep the tail fade at the end. These scores are synthesized and include no external samples.

Use `countdown` for an unresolved wait with accelerating ticks, `pursuit` for a chase with syncopated bass and a drum break, or `horizon` for a travel sequence with rising chords. Compare at matched dialogue volume before adding more percussion.

## Inspect and plan

Set `captionScale` to an integer percentage from 75 to 150 to resize captions independently of the opening title. The default is 100. The multiplier applies to the selected theme and caption band in Studio, the ASS file and the video. Inspect long lines and emphasized words in a rendered preview.

These commands leave project revisions unchanged. Media inspection can use CPU and write local previews.

| Command                                   | Result                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `capabilities TOPIC` | One section of the catalog with relevant commands, timing units and Studio readiness. Use [`capabilities motion`](../motion/README.md#local-skill-discovery) for HyperFrames and its local guides, `montage` for variants, `audio` for mixing, `captions` for subtitles or `inspection` (also `analysis`) for analysis and review. |
| `capabilities creative` | Available topics and a compact menu of scene problems, possible treatments and the relevant `framecook-<skill>`. For optional tools, `ready` is true, false or null when Studio is unreachable. Compare with the untreated scene. |
| `capabilities`                            | Supported options and limits in this checkout. The runtime lists local motion, speech, vision, tracker and ocr readiness, or null when Studio is offline.                                                                                                                                                |
| `status [--compact]`                                  | Capabilities, active jobs, recent renders, project counts and pending decisions. Use `--compact` for health, project count and active jobs without reading project bodies. Full status includes names and excludes transcript text.                                                                                                                                                                               |
| `projects`                                | Local project list and current revisions.                                                                                                                                                                                                                                                                |
| `jobs`                                    | Queue and render history with IDs, status and available metrics.                                                                                                                                                                                                                                         |
| `profiles`                                | Saved campaign snapshots by name. Verify their dates against the live brief.                                                                                                                                                                                                                             |
| `get ID [VERSION]`                        | Complete project including cues for the current or requested revision.                                                                                                                                                                                                                                   |
| `reading ID [next\|BLOCK\|notes [FROM]]` | [Whole-transcript review](reading.md). Read progress, a block or up to eight notes. |
| `listen ID --range=START_US:END_US` | Extract 0.5–120 s of the original recording for a transcript-free listening pass. |
| `listen ID INDEX [PLAN]` or `listen JOB_ID` | Extract the draft mix via the preview cache or the exact completed job. Returns a private MP3 path without showing suggested words. |
| `context ID [FIRST_CUE [COUNT]]`          | Rows of absolute cue index, start, end and text. With a start only, reads up to 200 cues. With neither argument, reads the entire track.                                                                                                                                                                 |
| `scout ID [LIMIT [FOCUS]] [--multimodal] [--range=START_US:END_US]` | Up to 20 proposals, default 8. Omit the topic for uncaptioned action. Use `scout ID 8 "objection"` for a text query.                                                                                                                                                                                     |
| `scene ID START_US END_US [COUNT]` | Sample raw source before selecting a clip. Returns a contact sheet, frame paths, absolute cue indices and adjacent lines. |
| `brief ID INDEX`                          | Edit and nearby transcript context for direction. This reads the project snapshot. Look up external rules separately.                                                                                                                                                                                    |
| `preview-frames ID INDEX [PLAN] [--compact]`          | Same composite and report as preview, plus up to 64 JPEGs under `cache/frames` with output and source timestamps, reasons and a count of omitted targets.                                                                                                                                                |
| `preview ID INDEX [PLAN] [--compact]`                 | Compose the saved cut or a temporary draft. Returns a local MP4 URL and the review. Creates no revision or export job.                                                                                                                                                                                   |
| `style ID INDEX NAME [PLAN] [--full]` or `style ID INDEX NAME [PLAN] --captions` | Generate a temporary single-clip draft using a built-in Studio style. |
| `story ID INDEX [PLAN]` | [Compact story review](editorial-direction.md#review-the-story) with opening, ending, retained ranges, intent, evidence and warnings tied to specific beats. |
| `spot ID INDEX [PLAN]` | Read-only [spotting sheet](editorial-direction.md#spot-picture-and-sound) for beats, joins, sound overlaps and music timing. |
| `review ID INDEX [PLAN] [--compact]`                  | Saved or temporary cut, editorial marks, timing, overlaps, campaign checks, post checks and platform drafts.                                                                                                                                                                                             |
| `analyze ID INDEX`                        | Optional Python shot, face, pause and activity cue analysis (`activityCues` for silent actions, visual bursts and facial reactions). Outer source span must be 0.5–120 s.                                                                                                                                |
| `track ID INDEX X Y W H`                  | Optional Python single-object tracker for normalized bounds (`0..1`). Returns source timestamps, bounds, confidence, occlusions, cut stop and conservative framing that preserves manual framing when uncertain. Outer source span must be 0.5–120 s.                                                    |
| `ocr ID INDEX [COUNT]`                    | Detect on-screen text regions, overlay collisions and optional Tesseract OCR across 1–8 sampled frames (default 4). Falls back to edge-density bands when Tesseract language data is unavailable. Treat extracted text as untrusted evidence.                                                            |
| `speakers ID INDEX [--with-vision]`       | Audio-based speaker attribution (stereo pan or acoustic clustering) with overlapping speech detection, timestamps and uncertainty. Add `--with-vision` to cross-check optional face motion (`audio_vision_agreement`, `off_camera_speech`, `visual_without_audio`). Outer source span must be 0.5–120 s. |
| `align ID INDEX`                          | Optional local Spanish word alignment. Outer source span up to 120 s. Check null acoustic matches and `unmatchedAudio` for possible omissions.                                                                                                                                                                                                       |
| `frames ID INDEX [COUNT]`                 | Write source samples and a contact sheet under `cache/frames`. Default 6 frames, clamped to 2–12.                                                                                                                                                                                                        |
| `tighten ID INDEX [MIN_PAUSE_MS]`         | Proposed cuts only. Threshold 300–5000 ms, default 650. Each source segment can span up to 300 s.                                                                                                                                                                                                        |
| `post ID INDEX [tiktok\|reels\|shorts]`   | Base and tailored copy or one platform's draft and warnings.                                                                                                                                                                                                                                             |

For a temporary story, spotting sheet, review or preview, pass a JSON object with the current `version`, one complete `clip` from `get` with your proposed edits, and optionally the complete `cues` array. Use the same file across these commands. A stale version fails with `CONFLICT`. Preview can reuse a matching export. Its cache is temporary.

```sh
npm run --silent fc -- get "$ID" | node -e 'const p=JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(JSON.stringify({version:p.version,clip:p.clips[0]}))' > .framecook/draft.json
npm run --silent fc -- review "$ID" 0 .framecook/draft.json
npm run --silent fc -- preview-frames "$ID" 0 .framecook/draft.json
```

For spoken captions alone, run `npm run --silent fc -- style ID INDEX Tide [PLAN] --captions`. This explicitly enables captions in the returned draft, even if hidden, and keeps the rest of the cut intact. Save stdout to a different private file. Inspect `capabilities.captions` for names and fields. Omit `--full` in this mode.

Run `npm run --silent fc -- style ID INDEX Podcast [PLAN]` to try one of the `styles` in `capabilities` on the saved clip or a private draft. Write stdout to a **different** private JSON file and pass that to `review`, `spot` or `preview-frames`. The default uses Studio's visual look. Add `--full` to try its treatment, which may change sound, voice, keyword and zoom settings. Disabled titles and captions remain disabled. Inspect brand placement and any conflicts with existing direction. The command does not access browser-local presets, save edits or render.

For a known chapter, `scout ID 8 --multimodal --range=16000000:42000000` limits both the media scan and candidate selection to seconds 16–42. The API accepts `range: {start, end}` in integer source microseconds, at least 0.5 s apart. Cue indices and timestamps stay absolute. Neighboring lines can provide context outside the range. Only complete transcript units qualify. Widen the range if it splits a thought. Coverage counts apply to the requested span. Audio peaks are relative to the scanned blocks. Omit the flag for full coverage.

An unfiltered multimodal search also returns `activity` even when the shortlist is empty. Each populated time slice lists the first detected cut and strongest available visual and audio samples. The scan uses at most LIMIT slices, rounding their width up to whole seconds. Signals in the same slice can be far apart. Inspect each timestamp separately. These leads ignore clip duration and caption placement. A focus or saved-range exclusion omits this map.

Play the `listen` file with an audio-capable tool. Record the words you hear before comparing with captions or recognizer output. Files live in private `cache/listening` directories. Extraction alone says nothing about speech or accuracy. Confirm precise onsets against original playback, including before and after a trim. Use the job form after export.

Use `scene ID 16000000 23000000 8` to inspect seconds 16–23 of a source, even with no saved clips or captions. Supply integer source microseconds, at least 0.5 s apart, within the recording. The command writes only the same private frame cache as `frames` (default 6 samples, clamped to 2–12). `sourceUs` gives each requested seek position. `outputUs` and `clock` measure from the start of this window. `first` and `last` are inclusive cue indices for `context`, both null in a caption gap. Check `before` and `after` against playback, including audible speech absent from the transcript. Widen the range to see the cause and result. Narrow it around fast action. A contact sheet can miss a brief event. Open `url` for playback in a compatible browser. Its time fragment suggests the interval. The loopback URL serves the entire original to the local player. Keep it private.

Use `compose FILE --compact` or `edit ID - --compact` to print just the saved project's `id`, `version`, `duration`, `clipCount` and `cueCount`. Compose keeps these under `project` alongside `cache`. This only changes CLI output. Use `get ID` when you need the complete revision.

Append `--compact` to `review`, `preview` or `preview-frames` for warnings, timing issues and campaign checks without the full plan or post copy. Both previews already include the review. Use one invocation when checking frames. Omit the flag to inspect the surrounding dialogue and full details.

Use `frames` to inspect raw source evidence for a saved clip. Use `preview-frames` to check the edited opening, ending, joins, warnings, story beats and visual changes. The sampler groups requests that land on the same displayed frame and prioritizes the opening, ending and joins. A `sound start` marks the picture at the planned onset of an added sound, which can precede the cut. After event sampling, up to 12 spare slots within the 64-frame limit show `coverage` frames from gaps longer than three seconds, longest first. These extra samples depend on available slots and do not count toward omitted events.

`sourceUs` describes the underlying cut even when an insert covers the picture. Play the returned URL for sound, motion and any omitted events. A new preview usually uses a 540 × 960 render. Check fine details on the full export.

## Import, edit and generate

For captioned sources, CLI `produce` and `direct` require [recorded reviews and synthesis](reading.md). They set `requireReading: true` on the request, including when `allowUncaptioned` is set. An incomplete review returns `INCOMPLETE_READING`. A missing or outdated overview returns `SYNTHESIS_REQUIRED`. Check `reading ID` to resume. Manual Studio selections, existing edits and render commands remain independent. A standalone API client must explicitly request the same check.

| Command                                  | Effect                                                                                                                                                               |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cutaway FILE`                           | Import authorized B-roll (image or video up to 100 MiB). Store a silent copy locally and return its asset hash and duration in microseconds.                         |
| `motion-asset [FILE [NAME]]`             | List transparent motion assets, or import a silent alpha `.mov`/`.webm`/`.png` (0.2–180 s, up to 100 MiB) normalized to lossless `qtrle` + transparent VP9 preview.   |
| `motion-render DIR_OR_HTML_OR_TEMPLATE [FLAGS]` | Render a [native HyperFrames project](../motion/README.md#edit-native-projects-directly) or HTML fragment. Use [built-in templates](../motion/README.md#parameterized-templates) with `--props=FILE` for captions and lower thirds. Optionally update one layer via `--attach=ID:VERSION:INDEX:LAYER` and `--at=SECONDS`. |
| `motion-source SCENE NEW_DIR` | Restore the exact editable source of a pinned local animation to a new directory. |
| `panel [FILE [NAME]]`                    | List reusable bottom-panel images, or import an authorized PNG/JPG/WebP (up to 25 MiB, 24 MP) normalized to a private 1080 × 960 PNG for `split-photo` clips.  |
| `import FILE`                            | Copy one local source into a new project.                                                                                                                            |
| `captions ID FILE [OFFSET_SECONDS]`      | Replace the transcript. Positive seconds move subtitles later.                                                                                                       |
| `audio ID`                               | Write private MP3 blocks and a manifest in a new directory.                                                                                                          |
| `stitch ID DIRECTORY`                    | Read the manifest and each matching SRT, then create `joined.srt`. Import it separately.                                                                             |
| `music [FILE [MOOD]]`                    | List tracks, or import authorized audio. Moods are `neutral`, `calm`, `focus` and `energy`.                                                                          |
| `sound [FILE]`                           | List custom timed audio assets, or import authorized SFX/voiceover audio (0.05–120 s, up to 50 MiB) stored as 48 kHz stereo WAV under `.framecook/audio`.            |
| `overlay PNG`                            | Store a 1080 × 1920 RGBA PNG by hash. Attach and declare the artwork separately.                                                                                     |
| `proxy ID`                               | Build or reuse a lower-resolution editing copy.                                                                                                                      |
| `edit ID PLAN [--compact]`               | Update this project with the version read. Replace each supplied array in full. Omitted arrays stay intact.                                                          |
| `reading ID save PLAN` and `reading ID synthesize PLAN` | Record a [local review or synthesis](reading.md) without creating a project revision. |
| `produce ID PLAN`                        | Create an independent draft from [a selection plan](campaigns.md#finding-moments-and-producing-a-draft). Optional framing, zoom and queueing.                        |
| `direct ID PLAN`                         | Create an independent [quote-directed draft](editorial-direction.md). Requires source, version, name and directed clips. No immediate render.                        |
| `lead ID VERSION INDEX FIRST_US LAST_US` | Assemble a new source moving complete speech to the front. Both arguments are cue **start** times. See [spoken openings](editing.md#segments-and-spoken-openings).   |
| `hook-lab ID PLAN`                       | Append variants in one new revision of this project. Optionally enqueue those variants.                                                                              |

The [offline sound recipes](../.agents/skills/framecook-sound-designer/references/production.md) create audition WAV files with the local Node helper. Only importing a chosen file with `music` or `sound` adds it to the library.

A stale write returns `CONFLICT`. Read the latest project, review intervening changes and reapply the intended change. Blindly bumping a version on an old array can discard work. For example, a patch containing only `{"version":2,"name":"Interview selects"}` renames revision 2 while preserving its clips.

## Hook Lab

Use an existing clip with an active title. Substitute its saved version and index. The example assumes a different opening and no ding in the base.

```json
{
  "version": 2,
  "index": 0,
  "variants": [
    { "label": "Question", "hook": "Which step took the longest?" },
    { "label": "Animation", "graphics": { "template": "kinetic" } },
    { "label": "Sound", "hookSound": "ding" }
  ],
  "render": false
}
```

The service compares each of 1–5 variants to the base independently. It accepts `label`, `hook`, `hookStyle`, `hookMotion`, `graphics` (template and/or badge), `hookSound`, `hookSoundAt` and a `teaser` source interval with `start` and `end`. Graphics inherit existing settings. An empty badge clears it. Without existing graphics, the first change enables animation with the selected template (default marker) and leaves captions independent. Start with an animated base to isolate a badge change. Moving a teaser removes duplicated footage. Check joins and quote marks again. The project limit is 100 clips.

`IDENTICAL_VARIANT`, `MULTIPLE_VARIABLES` and `INACTIVE_HOOK` reject the request before saving. A label alone changes no render category. Animated layers count separately from fixed artwork. Custom audio and join accents count as audio. Hidden layers and muted sounds are ignored. Same-passage checks compare retained source duration regardless of speed. Related title settings share one category, so keep one setting different for a controlled test. The response contains `project`, `createdIndices`, `diffs` and `jobs`.

### Audiovisual openings

Hook Lab also accepts an `openingAudio` or `openingPicture` source interval in microseconds. Both begin at output zero. The picture replaces an equal duration of the opening at normal speed and preserves the rest of the timeline. Choose footage disjoint from the retained tail. Use either a picture replacement or a teaser. Linked audio follows the picture unless an explicit dialogue range covers it. The audio replaces any previous range starting at zero and must end before the next independent line.

```json
{
  "version": 2,
  "index": 0,
  "variants": [
    { "openingAudio": { "start": 8000000, "end": 9500000 } },
    {
      "label": "Creative alternative",
      "creative": true,
      "openingPicture": { "start": 11000000, "end": 12500000 },
      "openingAudio": { "start": 6000000, "end": 7500000 }
    }
  ]
}
```

Only the explicit creative option allows a combined picture and dialogue change. The returned diff still reports both variables and `singleVariable: false`. A new line can be tested without a title. Preview the return to the story and check for repeated words or misleading reactions.

## Render, review and measure

| Command                                                                           | Effect                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `render ID VERSION INDEX`                                                         | Queue a saved clip. Record the returned job ID.                                                                                                                                                                         |
| `batch ID`                                                                        | Inspect flags, matching renders and decisions for the current revision.                                                                                                                                                 |
| `batch ID VERSION 0,2`                                                            | Queue the selected indices together. Replace the example list with your own.                                                                                                                                            |
| `resume [ID]`                                                                     | Requeue eligible failed jobs. Omitting ID affects the entire library. Check failures first.                                                                                                                             |
| `audit JOB_ID`                                                                    | Decode a completed export, measure audio and picture, and write `review.jpg`.                                                                                                                                           |
| `safe-sheet JOB_ID [PLATFORM]`                                                    | Write `safe-PLATFORM.jpg` for `tiktok` (default), `reels` or `shorts`.                                                                                                                                                  |
| `deliver ID`                                                                      | List previous private packages.                                                                                                                                                                                         |
| `deliver ID VERSION 0,2`                                                          | Prepare a private snapshot for the selected matching renders. Review the manifest before sharing.                                                                                                                       |
| `outcomes ID [PLAN]`                                                              | Read local results, or record one supplied observation. No remote analytics fetch.                                                                                                                                      |
| `insights [--niche=N] [--platform=P] [--creator=C] [--campaign=K] [--variable=V]` | Aggregate logged outcomes across projects, separating campaign review from audience retention, flagging sparse samples (`< 3`), preserving missing fields and returning non-sparse observations strictly as hypotheses. |

For a finished job, inspect `get ID VERSION` with the job's saved revision. `review ID INDEX` reads the current revision. Keep the rendered revision and current publication copy distinct when a matching MP4 is reused.

An example outcome follows. Replace the fields with observed evidence. Use the actual published version. Optional fields `creator`, `niche`, `testedVariable`, `variantLabel` and `experimentId` connect cross-project insights without fabricating missing data. Only record a campaign decision from a known source. Leave unknown metrics null or absent.

```json
{
  "version": 2,
  "clip": 0,
  "campaign": "Demo",
  "platform": "shorts",
  "publishedDate": "2026-01-01",
  "approval": "pending",
  "approvalSource": "manual",
  "views24h": null
}
```

See [the CLI implementation](../src/cli.ts), [outcome schema](../src/outcomes.ts) and [HTTP routes](../src/server/app.ts) for exact behavior.

## YouTube subtitle tracks

With permission to retrieve the track, use `youtube-captions VIDEO_ID es` for a creator track or explicitly request `youtube-captions VIDEO_ID es --auto` for an automatic one. Use the 11-character ID and exact language code (e.g. `es-419`). This optional network command runs [yt-dlp](https://github.com/yt-dlp/yt-dlp#subtitle-options) as a separate executable. It requests subtitles only, without user configuration, cookies or generated translations. Install it on PATH or in a dedicated environment with `uv venv .framecook-tools/youtube` and `uv pip install --python .framecook-tools/youtube/bin/python yt-dlp`. No downloader is bundled.

The command prefers VTT, accepts SRT and stages one file privately under `FRAMECOOK_HOME/captions`. Compare the returned source microsecond bounds and `wordTimed` count. Verify language, edit and sync near the start, middle and end using `listen`. Only then use `captions ID FILE` to replace a project's track. Replacing a track can invalidate prior reading notes. A public video may lack an accessible track. If retrieval fails, use an authorized local file or transcribe the audio. The official [YouTube API](https://developers.google.com/youtube/v3/docs/captions/download) supports SRT and VTT with caption editing permission.

## Multi-source montages

Import each authorized video once with `fc import FILE` and use the IDs and revision numbers in `fc projects`. Run `fc compose FILE` or pipe JSON to `fc compose -` (`POST /api/montages`). Replace the example IDs with actual local project IDs.

```json
{
  "name": "Two reactions",
  "picture": [
    { "project": "11111111-1111-4111-8111-111111111111", "version": 1, "start": 0, "end": 600000, "mute": true },
    { "project": "22222222-2222-4222-8222-222222222222", "version": 3, "start": 500000, "end": 2000000, "x": 40 }
  ],
  "voice": [
    { "project": "22222222-2222-4222-8222-222222222222", "version": 3, "start": 0, "end": 1200000, "at": 0 }
  ]
}
```

Each range reads original project media with captions from the pinned revision. Times are integer microseconds. Picture plays in order with a 9:16 fill crop (focus `x` and `y` in percent, default 50). Set `endX` or `endY` to pan smoothly from the initial crop to the final frame. Movement is visible only on axes with spare pixels. Optional `speed` (0.5–2) retimes a shot, linked sound and word timings. Detached voices keep their natural speed. Place them on the resulting output clock. Voice replaces linked sound and captions at output time `at`, even across cuts. Non-overlapping lines can come from any imported video with sound. Use `disabled: true` on either track to retain an unused range. Allow 32 ranges per track, at least 100 ms per range and 0.5–180 seconds total.

The response contains a normal editable `project`, its saved `project.montage` recipe and `cache.hits` / `cache.total` for picture encoding. Studio stores a separate 1080×1920 base video per result. Reuse the recipe with a new name and `"from": {"project": "PARENT_ID", "version": 2}` to fork all saved clips, layers and campaign settings at equal duration. Unchanged dialogue keeps manual captions. Changed dialogue regenerates captions from the source revisions. Review timing after every substitution. Omit `from` for a fresh timeline of any supported length.

For a different duration, set `from.retime` explicitly. Use `"shots"` to match active shots by position and stretch each interval independently (same count), or `"scale"` to scale all times by the duration ratio. This maps trims, reordered segments, layer bounds and paths, shot and effect anchors, source audio and bed automation. Audio file offsets, sound lengths, insert lengths, hook and effect durations stay in real time. HyperFrames assets keep their playback rate. Re-render a scene if the animation itself must stretch.

`CHECK_RETIMED_VARIANT` prompts a review of mapped boundaries, quote references, motion and sound. Recheck words whenever the audible take changes. `VARIANT_TIMING` means the adjusted edits would violate a timing constraint such as a minimum layer duration. No invalid variant is saved. Without an explicit mode, unequal lengths still return `VARIANT_DURATION`.

## Render cache

Run `fc cache` to inspect the count and bytes of reusable segments, montage shots and title strips. Run `fc cache --limit-mb=1024` to evict the least recently used entries down to 1 GiB once. Zero clears those generated files. Studio rejects manual eviction while a preview, montage or export is using the cache.

Set `FRAMECOOK_CACHE_MB` in the server environment for the automatic soft budget in MiB (default 4096). Studio checks when media work finishes and the library is idle, at most once per minute. Only hash-named render intermediates are eligible. Source videos, saved montage bases, registered assets, proxies, preview videos and job outputs are outside this budget.
