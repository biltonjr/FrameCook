# FrameCook

A local editor for turning interviews into vertical clips. Find a line in a transcript, set the cut, reframe each shot and export a subtitled MP4. A person in the browser and an agent in the terminal can edit the same project.

**Early preview** · Spanish and English interface · Tested on Linux

See the [roadmap](docs/roadmap.md) for the next editing and automation milestones.

## Run locally

Use Node.js 24 or newer, npm and a browser that plays your source files. Install FFmpeg and FFprobe on your PATH. The media pipeline uses libass, libx264, AAC, libmp3lame and the DejaVu Sans font. On Ubuntu, install `ffmpeg` and `fonts-dejavu-core`.

```sh
git clone https://github.com/biltonjr/FrameCook.git
cd FrameCook
npm ci
npm run build
npm start
```

Open [the studio](http://127.0.0.1:3210). Keep the service running while exporting. The browser can close.

1. Import a video. Start with H.264/AAC in MP4 or VP8/VP9 in WebM. The studio stores a local copy. Leave room for the source, exports and a 5 GiB import reserve.
2. Import a UTF-8 SRT or WebVTT. A positive offset moves cues later. Importing a track replaces the current transcript in a new revision.
3. Search the transcript and click a phrase to seek. Set the in and out points with **I** and **O** or enter times in seconds. Switch between the source and 9:16 framing.
4. Adjust the horizontal crop, add a shot when the camera changes, correct captions and set an optional opening title. Save your changes.
5. Export and open the queue to download the 1080 × 1920 MP4, SRT or ASS. Review the actual file before publishing. Browser text wrapping can differ from the final ASS render.

## Assisted editing

The studio works without Python. For optional local analysis on Linux, install [uv](https://github.com/astral-sh/uv), curl and FFmpeg, then run the following command in the project root.

```sh
bash vision/install.sh
```

The installer creates a private Python environment and verifies the YuNet model checksum. To reuse a local copy, pass its path as the first argument. Run the script once per installation. Media analysis runs locally.

- Select a clip between 0.5 and 120 seconds long. Under **Framing**, click **Analyze shots and pauses**. Click a row to jump to the shot. Click **Apply framing** to stage the proposed crop and **Save** to commit the revision. The proposal replaces the current shot list. Check manual work first.
- Review yellow entries in source view. The detector estimates positions from faces and scene cuts. It cannot identify who is speaking. Zoom suggestions depend on available space around a face. Zoom affects the full clip.
- Check each pause in context. Edge trimming leaves a small amount of room for speech. Internal pauses are preserved. On a camera change in the final half-second, try holding the last picture over the remaining audio. Changing the trim resets that hold.
- Under **Karaoke** choose **1** for the current word or **2** for the previous and current words. Neither mode reveals upcoming words. **4** retains the original grouped display. **Save style** remembers this choice and caption height in the browser. Plain SRT exports remain phrase based.
- For timing, prefer WebVTT with one inline timestamp between each pair of words. FrameCook uses complete, increasing timestamps within each cue and displays each cue's provenance (`VTT`, `Aligned`, `Estimated` or `Manual`) in the transcript alongside uncaptioned gap markers (`>= 1 s`) so you can audition gaps without assuming missing speech. Phrase-only SRT and incomplete timings use estimates. Editing a cue opens **Loop** playback and per-word `−`/`+` 50 ms onset adjustments (which switch that cue to `Manual`), while figures paired with units stay together in 4-word groups. Use **Check burned-in text** under **Captions** to scan for likely embedded captions in the source.

## Work with an agent

The [editor skill](.agents/skills/framecook-editor/SKILL.md) guides selection, framing and review in an active agent session. Start the service and try a request like this one.

> Find two self-contained answers under 30 seconds. Explain each choice, preserve the speaker's qualifications and save the strongest one for me to review.

FrameCook has no built-in language model or automatic publishing step. Only share transcripts that you have permission to send to your chosen agent.

Run these commands in a second terminal. Replace `ID` and `VERSION` with values from the responses.

```sh
npm run --silent fc -- status
npm run --silent fc -- projects
npm run --silent fc -- import /path/to/interview.mp4
npm run --silent fc -- captions ID /path/to/interview.srt
npm run --silent fc -- context ID
npm run --silent fc -- review ID 0
npm run --silent fc -- frames ID 0 6
npm run --silent fc -- tighten ID 0
npm run --silent fc -- hook-lab ID -
npm run --silent fc -- post ID 0 shorts
npm run --silent fc -- analyze ID 0
npm run --silent fc -- get ID VERSION
npm run --silent fc -- render ID VERSION 0
npm run --silent fc -- audit JOB_ID
npm run --silent fc -- safe-sheet JOB_ID tiktok
npm run --silent fc -- jobs
```

The CLI returns JSON. `review` reports surrounding cues, boundary warnings and overlapping cuts. `analyze` requires the optional vision tools and returns proposed framing, zoom, shot classifications and pauses. Both are read-only. See [assisted editing decisions](docs/adr/0002-shot-review.md). `edit ID -` reads a patch on stdin. Supply the current version and the complete arrays you change. Read the latest project after a conflict.

For karaoke clips set `wordWindow` to 1, 2 or 4. For precise timing set a cue's `wordStarts` to one integer source timestamp per whitespace-separated word, starting at the cue start, strictly increasing and before the cue end. `get` returns the full cues. The `timing` section of `review` counts marked and estimated words. Its playback checks use clip-relative microseconds. Brief or prolonged highlights are prompts for review, not automatic edits.
Clip indexes start at zero. Source times are integer microseconds except for the optional offset argument to `captions`, which uses seconds.

## Editorial direction

Read [From a transcript to an editorial draft](docs/editorial-direction.md) for the agent plan format. Use `brief ID INDEX` to collect a cut with surrounding context, then `direct ID FILE` to create an independent project. An agent can choose exact spoken occurrences for emphasis, camera moves, sounds and local B-roll. The plan records the reason for each choice and the qualification to check before release.

In **Clip settings → Editorial direction**, save the source and download **Context**. Share the file only with your chosen agent. Import the plan on the same project revision or open the draft created by the CLI. Click a quote to play it with a short lead-in. Mint marks show the focus times on the timeline. Uncheck a step to audition the original passage without its directed effects. Transcript edits can invalidate a quote. Correct or disable flagged steps before export.

## Caption emphasis

In **Captions → Karaoke**, select up to 12 words from the clip. Suggestions rank title terms, numbers, length and repetitions locally. Review them in context. A selected word appears in capitals while spoken. Choose Still, Keywords or All for a short pulse on selected words or every spoken word. Words under 100 ms skip the pulse. Short windows reveal one or two words using the existing word clock. SRT phrase timings remain estimates. Motion travels with visual styles while the keyword list stays with the clip.

Agent edits accept `captionMotion` values `still`, `keys` and `all`, and a `keywords` array of individual words. Matching ignores case and outer punctuation and preserves accents. Only the video and ASS rendering use these effects. SRT text stays unchanged.

## Editorial zoom

In the karaoke word panel, **Add zooms** creates editable 6% pushes on selected words. Each starts 420 ms early, peaks as the word is spoken and ends before a hard cut, freeze or clip end. Automatic starts stay four seconds apart and avoid existing pushes. Inspect each result in Framing. Zooms are independent source-time anchors after creation. Changing a keyword does not retime existing edits.

In **Framing**, use **Zoom here** at a phrase or **Suggest** to try an emphasis based on pauses, questions and contrasts in the transcript. Check faces and gestures at peak magnification. A mint mark on the timeline shows each active interval. Click its timestamp to check the peak. Adjust boost and duration, or remove it with the trash button.

For agents, set up to 12 sorted `zoomBeats` entries per clip. Each takes an absolute source time `at`, a `duration` of 500000 to 5000000 microseconds and an `amount` of 1 to 15 percentage points above base zoom. Effective zoom is capped at 130%. The ramp returns to base before another beat, a hard shot change, a held image or the clip end. Beats outside the selection or with less than half a second available stay inactive. `review` returns active spans and a possible next beat. Check a suggestion in context before saving it.

## Images and B-roll

In **Images and B-roll**, choose a local JPG, PNG, MP4 or WebM up to 100 MiB. Studio stores a silent, center-cropped-at-playback MP4 of up to the first eight seconds. Adjust the media offset and visible duration, move the main playhead and click **Insert here**. Up to six non-overlapping inserts can cover the picture while narration, captions, titles and campaign artwork continue. Remove and reinsert to move an edit. Trims and reordered spoken openings preserve source offsets. The original file stays untouched.

For agent use, POST a multipart `media` file to `/api/cutaways`. Save its returned content hash in a clip's ordered `inserts` list. Each entry has `asset`, absolute source time `at`, insert `offset` and `duration` in microseconds. Keep offset plus duration within the returned length. The private normalized files in `.framecook/cutaways` may be referenced by old revisions. Keep them with the project's other media.

## Keyword sounds

Choose a sound after selecting a karaoke keyword. Auto uses a short air sweep centered on a word during a zoom and a tap at other onsets. Use the time buttons to cue playback 600 ms ahead. The source recording and opening sound stay independent. Set `wordSound` to `auto`, `air`, `tap` or `off` (default) and `wordLevel` to a peak between −36 and −18 dBFS (default −29). The local synthesizer schedules up to 12 accents per clip, at least 2.5 s apart and 900 ms from a hook sound. Changing captions away from karaoke silences them.

## Background music

In **Clip settings → Background music**, expand **Import music**, choose a mood and select an audio file. Select it in the track list. **Music off** keeps your mix for comparison. Adjust gain, attenuation, fades and loop bounds while playing. Source view and mute silence the background track. Save to include the mix in the next export.

Use `npm run --silent fc -- music FILE focus` to import authorized audio, and `npm run --silent fc -- music` to list the private library. Choose `neutral`, `calm`, `focus` or `energy`. The service decodes WAV, MP3, M4A, AAC, Ogg, WebM or FLAC into stereo WAV, keyed by content. The first import supplies the name and mood. Input limits are 100 MiB and 0.5 to 300 seconds. Music is off by default.

A clip can store a `music` object with `track` (library ID), `enabled`, `start` and `end` (loop bounds in track microseconds), `gain` (-48 to 0 dB), `duck` (0 to 24 dB of extra attenuation), and `fadeIn` and `fadeOut` (0 to 10000000 microseconds). Clips with music can run up to five minutes. Mixes are trimmed or padded with silence to the cut length, including clips with just an opening sound. The voice keeps its original level until peak limiting. Ducking follows transcript timing, merging brief gaps. Without a transcript it estimates activity from source level, so noise or existing music can also trigger attenuation. Review the final MP4 for intelligibility and peaks.

## Opening titles

### Reusable visual styles

Open **My styles** above Captions. Podcast pairs a two-beat underline with two-word captions. Gaming pairs a short Impact title with one word at a time. Editorial uses line reveals and white captions. These are editable starting points. Choose **Apply to clip** or confirm **To batch** to change every clip in the open project. **Undo style** restores the previous settings until the next clip edit or project save.

Enable **Full edit** to also apply the opening sound, keyword accents and automatic zooms. Review the proposed words, active zoom count and scheduled sound effects for the current clip. Podcast uses two-word captions and 5% pushes. Gaming uses single-word reveals and 10% pushes. Editorial uses white captions, subtle 3% pushes and no added effects. Existing keyword selections and zooms take precedence. Branded clips with a caption band retain their caption height in Full edit mode. Each batch item uses its own transcript and avoids adding zooms over inserts. Keep footage and music decisions specific to each clip.

New named presets also remember the keyword count, first zoom strength and sound settings. These only apply in Full edit mode. Legacy presets remain visual-only.

Name the current clip's look to reuse it across projects in this browser. The library uses local storage on the Studio origin. Clearing site data removes these presets. Applied settings travel with the saved project. Looks set title design, timing, position and subtitle appearance. Visual mode keeps the wording, camera, caption band, branding, audio settings, publication draft and keyword selection of each clip. Hidden titles and captions stay hidden. Check the framing after changing position or the number of visible words.

### Animated hooks

For independent word reveals and custom colors, install the [optional Remotion renderer](motion/README.md) and review its license. Run `npm run motion:setup` from the checkout after installing the main packages. The lightweight title path remains the default. Preview and export use the same 30 fps title clock.

In Studio, open **Hook → Remotion** and choose Marker for a hand-drawn underline, Impact for bold angled lettering or Editorial for line reveals. Choose the emphasis word, accent, caption matching and entrance speed. Use the frame controls to inspect an entrance or replay the opening with sound. Two beats splits the animation at a line break. Choose Basic to return to the lightweight renderer. The export queue indicates when it reuses a cached animation.

On a clip, set `graphics` to an object such as `{"template":"marker","color":"#ffd364","pace":1,"matchCaptions":true,"focus":1}`. Choose `marker`, `impact` or `editorial`. The optional focus is a zero-based word index across the full title. Each phrase without the specified word emphasizes its last word. Pace accepts 0.6–1.6 and controls entrance speed within the existing title duration. Matching uses the accent for gold subtitles or active karaoke words. Omit `graphics` for the original renderer.

### Basic controls

Under **Clip settings → Hook**, choose a style, adjust duration and top inset, then click **Replay opening** to try the first five seconds (or the full clip if shorter). Switch styles to return to the first frame. Save the preferred version before exporting. The caption preset stays independent.

Set a clip's `hook` text and optional `hookStyle` via `edit`. Choose `classic` (the default), `card` (dark type on gold), `split` (two successive phrases) or `off` (keep the draft hidden). Insert a line break in a split title to choose the transition. Otherwise FrameCook picks a word boundary near the middle. A single word stays on screen for the full interval.

`hookDuration` is in microseconds, from 500000 through 5000000, default 3000000. A shorter clip limits the visible duration. `hookTop` sets the inset from the top as a percentage from 3 through 40. Omit it for automatic placement. The `openingTitle` field in `review` lists the visible phrases and their clip-relative times. Title styles leave speech and clip boundaries unchanged.

Use **Text entrance** to animate each phrase independently. The optional `hookMotion` is `still` (default), `fade`, `rise` or `pop`. The effect runs for up to 210 ms and at most one third of each phrase. Scrubbing, pausing and replaying use the clip clock.

**Hook sound** optionally adds one synthesized tap or air sweep. It lands 40 ms after the last title phrase appears, including the second beat of a split. Hidden or empty titles stay silent. Use **Replay opening** with sound enabled. Set `hookSound` to `off` (default), `tap` or `air`, with optional `hookLevel` from -36 to -18 dBFS peak (default -27). Level controls the effect alone. Check the final mix on headphones.

## Spoken openings

In **Clip settings → Trim**, use **Split here** or **Add segment** to build a non-linear clip directly in Studio without creating a separate copy. Review, scouting exclusions and batch validation compare only retained footage. Segments are ordered non-overlapping source ranges (`segments: [{"start": ..., "end": ...}]`, up to 12 per clip, at least 200 ms each, 500 ms total). Reorder segments with the arrows to move a teaser or payoff to the start, remove filler ranges, and click **Play join** to audition each transition. Studio preview, subtitles, karaoke highlights, music ducking, accents and FFmpeg export all map source intervals onto the same output clock.

In **Hook → Spoken opening**, select the first and last transcript phrases to move. **Create version B** saves the current edit and creates a separate local project with an editable H.264/AAC source at 30 fps. The order becomes selected speech, preceding material, then the rest of the clip. The selected audio only plays once. The title starts hidden, with the draft retained. Review both joins, subtitle timing and any change in meaning before export. The copy requires additional disk space and a transcode. Prefer creating alternatives from the original project to avoid repeated encoding.

For a saved clip with audio up to 120 seconds long, use `npm run --silent fc -- lead ID VERSION INDEX FIRST_US LAST_US`. Both times are absolute **starts** of complete cues, inclusive. Use the same start twice for one cue. Select 0.3 to 10 seconds and leave at least 0.3 seconds on both sides, including room for a short breath. The result records the source project, revision, clip index and ordered intervals in `origin`. All subsequent edits use the new clip clock.

## Transcribe long recordings in blocks

```sh
npm run --silent fc -- audio ID
# Save block-001.srt, block-002.srt, etc. beside the corresponding MP3s.
npm run --silent fc -- stitch ID DIRECTORY
npm run --silent fc -- captions ID DIRECTORY/joined.srt
```

Use the directory returned by `audio`. It contains a manifest and mono MP3 files up to 29 minutes and 50 seconds long with five seconds of shared audio. Transcribe them manually with a service such as TurboScribe or an offline tool. FrameCook does not upload them.

`stitch` expects every SRT and writes a new file without changing the project. It reconciles matching phrases in the overlap. Review the reported join times for split or repeated sentences before importing. A pre-existing `joined.srt` must be moved aside before another run.

## Campaigns and batch review

In Studio, **Batch** saves outstanding clip edits and opens a list with a player. Expand the campaign name to set the rules. Saving a profile creates a project revision. A matching mood suggests a track in the editor. Use the checkboxes to queue exports, or **Edit clip** to correct a single cut. Select a decision, enter notes and click **Save review** before leaving the panel. Each save adds the time this clip was selected with the tab visible. The summary shows the total for kept clips.

Use `npm run --silent fc -- profiles` to list the most recent private profile per name across current projects. Save a profile with `edit` under `campaign` or detach it with `null`. A project stores a copy. Editing it leaves other projects alone.

```json
{
  "version": 1,
  "campaign": {
    "name": "Interview",
    "briefDate": "2026-01-01",
    "minSeconds": 10,
    "maxSeconds": 60,
    "requireTitle": true,
    "requireCaptions": true,
    "requireLogo": false,
    "audio": "optional",
    "mood": "focus",
    "notes": "Review the opening in context."
  }
}
```

Set `logo` to the private overlay ID to require a specific image. Audio rules refer to added background music (`optional`, `required` or `forbidden`). Timing bounds are inclusive. Optional `postRules` checks the social publication copy (`post`) separately from the on-screen title and video render: `requireTitle` (explicit post copy), `titlePrefix`, `allowedVerbs`, `source`, `hashtags` and `finalMention`. Enable `postRules.strictTitle` for campaigns that require an explicit title with the configured verb first or immediately after the prefix, the source in the title and the final mention at its end. Hashtags may still appear anywhere in the copy. The default allows the verb later in the title and accepts the source and final mention in the description. Updating `post` validates the current text while reusing an existing matching MP4 without re-rendering. Clickable status of a final mention must still be verified on the destination network. Automatic checks test configuration, copy format and cue presence. Human review covers meaning, rights, legibility and rules written in the notes.

Use `npm run --silent fc -- outcomes ID` to list logged publication outcomes or `outcomes ID FILE` to record one manually. In **Batch → Outcomes**, log URL, campaign, platform, version, date, 24 h / 72 h views, available retention, approval status and rejection reason. Campaign/MCP approval records stay separate from platform analytics entered manually from each social network, and summary medians require at least three records so a single post is never treated as causal proof.

Use `npm run --silent fc -- batch ID` to inspect flags, matching exports and decisions. Use `npm run --silent fc -- batch ID VERSION 0,2` to enqueue selected zero-based indices together. In Studio's **Batch → Compare A/B** tab, compare two rendered revisions synchronized on the exact same source timestamp with instant A/B audio switching and single-variable diff checks so edit variants are never confused with separate publishable clips. The comparator tracks callouts and the progress bar independently. Hook Lab rejects identical, inactive and multi-variable variants before saving or rendering the batch. Other review warnings allow draft renders. A matching export can be played across revisions if the edit, index and relevant cues still match. A review also requires the same campaign. Decisions and cumulative review seconds are stored locally against that combination. Nothing is published.

## Produce from a transcript

In **Batch → Find moments**, enter an optional phrase and click **Search**. Select a passage to play the source and read the lines on either side. Check the ranges to include, adjust the names and opening text and choose **Create project**. Automatic framing, zoom and immediate MP4 exports are optional. The source project remains intact. The agent can use the same workflow from the CLI.

1. Run `npm run --silent fc -- scout ID 10 "pricing"` to search for up to ten ranges (append `--multimodal` or enable multimodal scouting in Studio to also score scene cuts, visual motion and audio energy peaks). Omit the topic to scan the whole transcript. With `--multimodal` and no topic, the scanner also proposes action in caption gaps of at least two seconds, even without a transcript. Video and audio are scanned in two-minute blocks across the recording. Check the returned `coverage` in microseconds. Uncaptioned candidates have null cue indices and empty text. Review their audio before publishing. Pass `allowUncaptioned: true` to `produce` to include them. Campaign caption warnings still apply. The local rules look for questions, concrete examples, reversals and sentence ends, surface each candidate's closing payoff alongside before/after context, and filter duplicate ideas into `rejectedDuplicates`. They use marked words where available and avoid splitting unmarked cues. Results include adjacent sentences, overlapping clip indices and the timing evidence. They can miss speakers, qualifications, advertising and repeated ideas. Review the recording before selecting.
2. Inspect any window with `npm run --silent fc -- context ID 200 100` (start at cue 200 and return up to 100 cues). Indices stay absolute. Omitting both numbers returns the entire transcript.
3. Save a private plan and run `npm run --silent fc -- produce ID .framecook/plan.json`. The service creates a separate project from the specified source revision, reusing the immutable source via a local hard link. It copies the transcript and the saved campaign. A plan can supply a different campaign snapshot or set it to null.

```json
{
  "version": 1,
  "name": "Interview selections",
  "autoFrame": false,
  "autoZoom": true,
  "render": false,
  "clips": [
    {
      "start": 5000000,
      "end": 35000000,
      "title": "The first call",
      "hook": "What would you ask first?",
      "hookMotion": "rise",
      "post": {
        "title": "What to ask on a first call",
        "description": "A question to understand the customer.",
        "hashtags": "#Sales"
      }
    }
  ]
}
```

The plan takes 1–20 edits in source microseconds. It rejects stale revisions, overlaps, repeated transcript text and ranges without captions. The scanner targets 16–48 seconds by default and honors campaign bounds up to 60 seconds. A manually provided plan may use other durations, which are checked against the campaign. The service defaults to two-word captions, centered framing and no music. A required saved logo is applied when available.

Enable `autoFrame` only with the optional local vision tools installed. It replaces horizontal framing and shots after analyzing each cut, up to 120 seconds per cut. Check the returned `uncertain` indices for group shots or frames without faces. `autoZoom` adds at most one suggested beat per clip when none was provided. Set `render` to true to queue the entire selection at creation. All switches default to false. Review the new project in Studio or with `batch` before delivery.

## Private delivery

Edit **Clip settings → Post copy** and save. In **Batch**, use **Analyze MP4** to check a render. Click a quiet interval, black frame or unusual word duration to replay it with 300 ms of context. Check one or more rendered clips, choose **Prepare package**, then download the ZIP. You can also select all kept clips. The folder remains on disk after closing Studio. Reopen **Batch → Past deliveries** or run `npm run --silent fc -- deliver ID` to find previous packages by revision.

Use `npm run --silent fc -- deliver ID VERSION 0,2` for a selection of completed cuts. The service checks that every render matches, audits one video at a time and returns a private folder under `.framecook/deliveries`. It refuses stale versions and incomplete selections. Keep Studio running to download a ZIP from `/api/deliveries/DELIVERY_ID`. Downloads stream from the saved snapshot.

Each numbered folder includes the MP4, SRT, ASS, review sheet, `post.txt`, platform-tailored drafts (`post-tiktok.txt`, `post-reels.txt` and `post-shorts.txt`) and `source.txt`. The manifest records source marks, rendered revision, campaign checks, platform copy checks, word timing, media measurements and the saved review state. Times use microseconds unless a field specifies seconds. Private notes travel with the archive. Only share the intended media and reviewed copy with a publisher.

Set the optional `post` object on an edit with `title`, `description` and `hashtags` strings, plus optional `platforms` overrides for `tiktok`, `reels` and `shorts` (for example a shorter YouTube Shorts title within 100 characters). Changing this text preserves the render and the cut review. Without explicit copy the clip title and visible hook form a draft. Use `npm run --silent fc -- post ID INDEX [tiktok|reels|shorts]` to read tailored platform drafts from the CLI. A delivery can include pending or flagged clips for review. Preparing a package never changes decisions or sends anything externally.

## Direct and verify a batch

The editor coordinates five local skills for [scouting](.agents/skills/framecook-scout/SKILL.md), [story structure](.agents/skills/framecook-storyteller/SKILL.md), [hooks](.agents/skills/framecook-hook/SKILL.md), [direction](.agents/skills/framecook-director/SKILL.md) and [final review](.agents/skills/framecook-critic/SKILL.md). These are instructions for an agent with access to this checkout. The server does not launch agents.

Run the optional commands below from the checkout with the same `FRAMECOOK_HOME` as the server.

```sh
bash speech/install.sh
npm run --silent fc -- align ID 0
npm run --silent fc -- overlay /path/to/authorized-artwork.png
npm run --silent fc -- audit JOB_ID
```

- Only `align` needs the speech installer. It uses uv, curl and FFmpeg to set up offline Spanish recognition. For clips up to 120 seconds the result pairs subtitle words with acoustic matches in source microseconds. A null `heard` means the suggested time is an estimate. Check word boundaries and pauses before applying changes with `edit`. Alignment leaves the project unchanged.
- Import a 1080 × 1920 RGBA PNG with a transparent background. Set the clip's `overlay` field to the returned hash via `edit`. Keep the asset in the private library for future renders. When an overlay supplies a fixed title card, a logo or both, declare it for that exact hash in Studio (**Fixed overlay**) or via `overlayDeclaration: {"overlay": "<hash>", "role": "title" | "logo" | "both"}`. A declared title card satisfies a campaign's title requirement while a logo alone does not; replacing the overlay invalidates the previous declaration until confirmed again. To keep a fixed title overlay and a brand logo independent, set `brandOverlay` to a second verified 1080 × 1920 PNG hash. In **Framing**, choose **Vertical** (`layout: "fill"`), **Fit + blur** (`"fit"`, preserving full horizontal width over a dimmed blurred background) or **Split** (`"split"`, stacking top `x` and bottom `splitX` panes for two-person shots), and toggle **Platform safe area** (`safePlatform`: `tiktok`, `reels` or `shorts`) to inspect caption and title margins. Enable **Caption band** (`captionBand: true`) to reserve the bottom of the frame for text and artwork. Recheck the crop and any shots after changing this setting.
- Run `audit` on a completed job. It decodes the MP4, measures loudness and peak level, reports potential black or silent intervals and writes `review.jpg` beside the export. Inspect the sampled frames, play fast passages and check the opening and closing words against the source before delivery.

## Local storage

The default library is `.framecook/` inside this directory. Back up the entire directory with the service stopped. This single-user service binds to loopback and has no login. Keep it private. Avoid running multiple servers against one library. For smoother editing on laptops, click **Proxy** in Studio (or run `npm run --silent fc -- proxy ID`) to build a 480p faststart edit proxy under `.framecook/proxies/` without touching the original file; final exports always read the original source and cache unchanged multi-segment fragments under `.framecook/cache/segments/`. After an interruption, restarting the service resumes waiting jobs automatically, and `npm run --silent fc -- resume [ID]` (or **Resume failed exports** in the Exports drawer) requeues failed jobs without duplicating finished cuts.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3210` | Local service port for the server and CLI |
| `FRAMECOOK_HOME` | `.framecook` | Private storage for copies, audio blocks, revisions and exports. Use the same path for the server and CLI. |
| `FRAMECOOK_CPU` | unset | Set to `1` to skip VA-API and encode with libx264 |

## Development

```sh
npm run check
npm run build
npx playwright install chromium
npm run smoke
```

The browser test runs an isolated service on port 3299 and synthesizes picture and audio. Set `CHROME_PATH` to use an existing Chromium executable. Rebuild after editing the web interface and restart the service after changing server code.

See [architecture](docs/adr/0001-local-studio.md), [opening edits](docs/adr/0003-opening-edits.md), [contribution guidelines](AGENTS.md), [MIT license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).

### Archive dependencies

ZIP downloads use [yazl](https://github.com/thejoshwolfe/yazl) by Josh Wolfe (MIT) and TypeScript declarations from [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped/tree/master/types/yazl) (MIT). Dependencies retain their own license files.
