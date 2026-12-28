# Studio editing guide

[Start Studio](../README.md#run-locally) · [CLI reference](cli.md) · [Finding moments](campaigns.md#finding-moments-and-producing-a-draft) · [Quote direction](editorial-direction.md)

All commands run from the checkout root. Prefix abbreviated commands such as `align ID INDEX` with `npm run --silent fc --`. **Save** records a revision. Changes in the browser can remain local until saved. Check the exported MP4 before relying on line wrapping or audio balance.

## Assisted editing

The studio works without Python. For optional local analysis on Linux, install [uv](https://github.com/astral-sh/uv), curl and FFmpeg, then run the following command in the project root.

```sh
bash vision/install.sh
```

The installer creates a private Python environment and verifies the YuNet model checksum. To reuse a local copy, pass its path as the first argument. Run the script once per installation. Media analysis runs locally.

- Select a clip between 0.5 and 120 seconds long. Under **Framing**, click **Analyze shots and pauses**. Click a row to jump to the shot. Click **Apply framing** to stage the proposed crop and **Save** to commit the revision. The proposal replaces the current shot list. Check manual work first.
- Review yellow entries in source view. The detector estimates positions from faces and scene cuts. When two faces are well separated, lower-face motion may suggest a speaker shot or a split view. Check against the soundtrack. A laugh, camera pan or listener reaction can fool the estimate. Expand **Action and reactions** to jump to detected silent actions, visual bursts and facial reactions, each with confidence and review flags. Zoom suggestions depend on available space around a face. Zoom affects the full clip.
- For deeper local inspection from the CLI without modifying revisions, use `track ID INDEX X Y W H` to follow one normalized target across continuous motion (stops at camera cuts, flags occlusions and preserves manual framing when uncertain), `ocr ID INDEX [COUNT]` to detect on-screen text bands and title/caption collisions (uses optional local Tesseract with `spa`/`eng` or `FRAMECOOK_OCR_LANG` and falls back to edge-density bands; treat extracted text as untrusted evidence), and `speakers ID INDEX [--with-vision]` for audio-based speaker attribution, overlapping speech detection and cross-checks against face motion (`off_camera_speech` and `visual_without_audio`).
- A silent action requires a measured pause or a source without an audio track. Missing captions alone leave the action unconfirmed. OCR samples retained frames in playback order, including the opening, and returns both source and output times. Check vertical collision estimates against the cropped picture. To enable local OCR, put Tesseract's Apache-licensed Spanish and English language packs in `.framecook-tools/tessdata/` or configure `TESSDATA_PREFIX` before starting Studio.
- Check each pause in context. Edge trimming leaves a small amount of room for speech. Internal pauses are preserved. On a camera change in the final half-second, try holding the last picture over the remaining audio. Changing the trim resets that hold.
- Under **Karaoke** choose **1** for the current word or **2** for the previous and current words. Neither mode reveals upcoming words. **4** retains the original grouped display. Use **Caption size** to adjust text from 75% to 150% of the theme size. **Save style** remembers the word window, size and caption height in the browser. Plain SRT exports remain phrase based.
- For timing, prefer WebVTT with one inline timestamp between each pair of words. FrameCook uses complete, increasing timestamps within each cue and displays each cue's provenance (`VTT`, `Aligned`, `Estimated` or `Manual`) in the transcript alongside uncaptioned gap markers (`>= 1 s`) so you can audition gaps without assuming missing speech. Phrase-only SRT and incomplete timings use estimates.
- Editing a cue opens **Loop** playback and per-word `−`/`+` 50 ms onset adjustments (which switch that cue to `Manual`), while figures paired with units stay together in 4-word groups. Use **Check burned-in text** under **Captions** to scan for likely embedded captions in the source.

## Framing and artwork

Choose `fill` for a portrait crop, `fit` for full-width footage over a blurred background, `split` for two stacked crops from the source, or `split-photo` for a 50/50 stack of the video over a reusable still panel. A `split-photo` clip references a private 1080 × 960 PNG in `panelImage`, imported with `panel FILE [NAME]` or Studio's layout picker. On import, PNG, JPG and WebP images are center-cropped to fill the panel, hashed and verified before each export. The video pane uses `x`/`y` framing and its zoom beats; captions normally display in the upper half (`position` up to `60`) above the seam title (`hookTop` around `45`, default `45`), and the fixed panel sits in the lower half. Use optional `y` (`0–100`, default `50`) on the clip or individual shots to adjust vertical framing. In split mode, `x` controls the top, `splitX` the bottom, `splitRatio` (`20–70`, default `50`) controls the top pane height percentage (for example `32` for a gaming facecam over 68% gameplay), and optional `camRect` (`{x, y, w, h}` normalized `0–1`) crops a corner webcam directly into the top pane. A shot can override layout, `y`, `splitX` and `splitRatio`. In Studio, pick **Split + image**, choose a saved panel or upload a PNG, JPG or WebP (up to 25 MiB). Choosing the layout sets captions to the upper half (59%) when they were lower; the hook defaults to the seam (45%). The caption band reserves space below the action. Recheck framing after toggling it. Use platform guides for TikTok, Reels or Shorts while editing and `safe-sheet JOB_ID PLATFORM` on the finished file.

Use `overlay PNG` to register an authorized 1080 × 1920 RGBA image. Attach its hash as `overlay` on the clip. A second `brandOverlay` can carry a separate logo. Verify each asset visually and [declare its role](campaigns.md#campaigns-and-batch-review). Custom compositions imported as flattened videos keep their baked artwork even after those settings change.

## Caption emphasis

In **Captions → Karaoke**, select up to 12 words from the clip. Suggestions rank title terms, numbers, length and repetitions locally. Review them in context. A selected word appears in capitals while spoken. Choose Still, Keywords or All for a short pulse on selected words or every spoken word. Words under 100 ms skip the pulse. Short windows reveal one or two words using the existing word clock. Phrase-only SRT import preserves the supplied cue boundaries and estimates word starts. Motion travels with visual styles while the keyword list stays with the clip.

Agent edits accept `captionMotion` values `still`, `keys` and `all`, and a `keywords` array of individual words. Matching ignores case and outer punctuation and preserves accents. Only the video and ASS rendering use these effects. SRT text stays unchanged.

### Caption themes and mid-clip graphics

Choose `classic`, `pill`, `highlight`, `punch` or `editorial` in `captionTheme`, plus optional `captionFont` (`auto`, `modern`, `bold`, `serif` or `mono`) and secondary `keywordColor` (`#rrggbb`) to highlight focused karaoke keywords in a distinct accent color. Authorized `.ttf`/`.otf` fonts placed in `.framecook/fonts` load automatically into FFmpeg via `fontsdir`. Use `classic` for a simple outlined style, `pill` for a full-line dark pill, or `highlight` for an accent box tracking only the active karaoke word. Inspect the rendered colors against the brief when matching a title accent. `progressBar` toggles the built-in indicator. A custom animated track in imported footage is part of that recording.

**Mid-clip callouts** accepts up to eight timed cards. Each uses a source timestamp `at`, a duration of 400000–6000000 µs, text up to 48 characters and optional subtext up to 72. Choose `stat`, `quote`, `alert` or `lower` (a left-aligned speaker/context lower-third with slide-in animation) and place at `top`, `middle` or `bottom`. Check for collisions with subtitles, faces and persistent campaign graphics after rearranging segments.

**Animated layers** (`layers`, up to 64 per clip) extends the output timeline beyond opening hooks to reusable mid-clip graphics with `id`, `kind` (`explanation`, `pointer`, `mask` with `spotlight`/`highlight`/`obscure`, `counter`, or `motion`), normalized canvas coordinates `x`/`y` (`0–100`), `scale` (`0.4–2.5`), non-destructive `visible` toggle, `order` (`0–100`, where `< 50` composites behind subtitles and `>= 50` above subtitles), optional `anchor` (`output` default, or `source` so layers follow segment reorders and speed changes), and optional `path` keyframes (`{at, x, y}`) to track moving objects. Studio and FFmpeg share the same drawing instructions for position, motion, opacity, counters and stacking. Paths interpolate at trimmed edges. Equal orders use list order. HyperFrames titles and fixed brand artwork sit above the timeline layers. Animation samples use a 30 fps clock with centisecond ASS boundaries. Check precise glyph placement in Final preview.

For [editable HyperFrames projects](../motion/README.md#edit-native-projects-directly), use `motion-render DIR --attach=ID:VERSION:INDEX:LAYER` to save a source snapshot and replace just that layer. Restore the pinned `scene` with `motion-source`.

For bespoke **transparent motion graphics** (`kind: "motion"`), import a pre-rendered RGBA `.mov`, `.webm`, `.png`, or `.webp` via Studio's **Animated layers → Motion** uploader (`POST /api/motion-assets`) or `npm run --silent fc -- motion-asset FILE [NAME]`, or render a standalone local HyperFrames HTML scene offline via `npm run --silent fc -- motion-render ENTRY_HTML [--width=W] [--height=H] [--duration=S] [--name=NAME] [--props=JSON]`. Assets normalize into SHA-256 verified 30 fps lossless `qtrle` `.mov` files (for FFmpeg export compositing) plus companion VP9 `yuva420p` `.webm` previews (for synced Studio live preview) under `.framecook/motion-assets`. Reference the asset hash in `asset` with optional `path` tracking (shared by live preview and export), `offset`, `width`/`height` (`0–100%`), `x`/`y`, `opacity`, `order` (`< 50` behind subtitles, `>= 50` above), and `anchor`. Custom code runs only locally via the CLI—never on the HTTP server. Keep fast native layers (`explanation`, `pointer`, `mask`, `counter`) for standard cues and reserve custom HyperFrames `motion` assets for bespoke 2–6 s hero moments.

## Editorial zoom

In split layout, timed zoom beats apply to the top pane, including a cropped facecam. The lower pane and divider stay fixed. The static zoom control only affects fill. Final preview skips older exports that predate support for split zooms when the draft uses that feature. Historical exports stay unchanged.

In the karaoke word panel, **Add zooms** creates editable 6% pushes on selected words. Each starts 420 ms early, peaks as the word is spoken and ends before a hard cut, freeze or clip end. Automatic starts stay four seconds apart and avoid existing pushes. Inspect each result in Framing. Zooms are independent source-time anchors after creation. Changing a keyword does not retime existing edits.

In **Framing**, use **Zoom here** at a phrase or **Suggest** to try an emphasis based on pauses, questions and contrasts in the transcript. Check faces and gestures at peak magnification. A mint mark on the timeline shows each active interval. Click its timestamp to check the peak. Adjust boost and duration, or remove it with the trash button.

For agents, set up to 12 sorted `zoomBeats` entries per clip. Each takes an absolute source time `at`, a `duration` of 500000 to 5000000 microseconds, an `amount` of 1 to 15 percentage points above base zoom, and an optional `mode`: `smooth` (default cosine ramp), `snap` (fast 80 ms punch-in), `drift` (steady slow push-in) or `shake` (damped impact tremor with overscan). Dynamic zoom beats run in `fill`, `fit`, the top pane of `split` and the top pane of `split-photo`. Effective zoom is capped at 130%. The ramp returns to base before another beat, a hard shot change, a held image or the clip end. Beats outside the selection or with less than half a second available stay inactive. `review` returns active spans and a possible next beat. Check a suggestion in context before saving it.

## Images and B-roll

In **Images and B-roll**, choose a local JPG, PNG, MP4 or WebM up to 100 MiB. Studio stores a silent, center-cropped-at-playback MP4 of up to the first eight seconds. Choose **Full screen** or **Floating card** (an upper-middle picture-in-picture frame with a white border and slide-in entrance that keeps the speaker visible below), adjust the media offset and visible duration, move the main playhead and click **Insert here**. Up to six non-overlapping inserts can cover the picture while narration, captions, titles and campaign artwork continue. Toggle between `full` and `card` or remove and reinsert at any time. Trims and reordered spoken openings preserve source offsets. The original file stays untouched.

For agent use, POST a multipart `media` file to `/api/cutaways`. Save its returned content hash in a clip's ordered `inserts` list. Each entry has `asset`, absolute source time `at`, insert `offset`, `duration` in microseconds and optional `mode` (`full` or `card`). Keep offset plus duration within the returned length. The private normalized files in `.framecook/cutaways` may be referenced by old revisions. Keep them with the project's other media.

## Voice and keyword sounds

Voice presets apply to the source mix before music and added effects. Use `voice: "off"` for the original level, `clean` for filtered, compressed and normalized speech or `punch` for stronger compression and presence. Existing background sounds on the recording are processed too. Listen for pumping and run `audit` after export.

Hook, keyword, join and directed sounds support `tap`, `air`, `whoosh`, `riser`, `hit`, `pop`, `ding`, `rewind`, `boom`, `glitch` and `chime`. Check the lead-in for a sweep, rewind or riser and the tail of a boom or chime at a cut.

Choose a sound after selecting a karaoke keyword. Auto uses a short air sweep centered on a word during a zoom and a tap at other onsets. Use the time buttons to cue playback 600 ms ahead. The source recording and opening sound stay independent. Set `wordSound` to `auto`, a sound listed above or `off` (default) and `wordLevel` to a peak between −36 and −18 dBFS (default −29). The automatic keyword scheduler adds accents up to a total of 12 events, at least 2.5 s apart and 900 ms from a hook sound. Switching away from karaoke silences keyword accents. Sounds on directed steps are independent.

## Background music

In **Clip settings → Background music**, expand **Import music**, choose a mood and select an audio file. Select it in the track list. **Music off** keeps your mix for comparison. Adjust gain, attenuation, fades and loop bounds while playing. Source view and mute silence the background track. Save to include the mix in the next export.

Use `npm run --silent fc -- music FILE focus` to import authorized audio, and `npm run --silent fc -- music` to list the private library. Choose `neutral`, `calm`, `focus` or `energy`. The service decodes WAV, MP3, M4A, AAC, Ogg, WebM or FLAC into stereo WAV, keyed by content. The first import supplies the name and mood. Input limits are 100 MiB and 0.5 to 300 seconds. Music is off by default.

A clip can store a `music` object with `track` (library ID), `enabled`, `start` and `end` (loop bounds in track microseconds), `gain` (-48 to 0 dB), `duck` (0 to 24 dB of extra attenuation), and `fadeIn` and `fadeOut` (0 to 10000000 microseconds). Clips with music can run up to five minutes.

Mixes are trimmed or padded with silence to the cut length, including clips with just an opening sound. With voice processing off, the original mix keeps its level until peak limiting. Ducking follows transcript timing, merging brief gaps. Without a transcript it estimates activity from source level, so noise or existing music can also trigger attenuation. Review the final MP4 for intelligibility and peaks.

For **custom timed audio** (local SFX stings or voiceovers), open **Custom audio** in Studio or run `npm run --silent fc -- sound FILE` (`POST /api/audio`, 0.05–120 s, stored as SHA-256 verified 48 kHz stereo WAV under `.framecook/audio`). Attach up to 16 entries in `audioClips` with `id`, `asset`, `at`, optional `anchor` (`output` or `source`), `offset`, `duration`, `gain` (`-48` to `+6` dB), `fadeIn`, `fadeOut` and `muted`. Custom audio mixes deterministically into export and schedules in sync during Studio preview.

## Opening titles

### Reusable visual styles

Open **My styles** above Captions. Podcast pairs a two-beat underline with two-word captions. Gaming pairs a short Impact title with one word at a time. Editorial uses line reveals and white captions. Finance, Sports and Comedy round out the six built-in looks. They can change caption theme, progress bar, voice treatment and effects. Check the style and Full edit switches before applying a batch. Choose **Apply to clip** or confirm **To batch** to change every clip in the open project. **Undo style** restores the previous settings until the next clip edit or project save.

Enable **Full edit** to also apply the opening sound, keyword accents and automatic zooms. Review the proposed words, active zoom count and scheduled sound effects for the current clip. Podcast uses two-word captions and 5% pushes. Gaming uses single-word reveals and 10% pushes. Editorial uses white captions, subtle 3% pushes and no added effects.

Existing keyword selections and zooms take precedence. Branded clips with a caption band retain their caption height in Full edit mode. Each batch item uses its own transcript and avoids adding zooms over inserts. Keep footage and music decisions specific to each clip.

New named presets also remember the keyword count, first zoom strength and sound settings. These only apply in Full edit mode. Legacy presets remain visual-only.

Name the current clip's look to reuse it across projects in this browser. The library uses local storage on the Studio origin. Clearing site data removes these presets. Applied settings travel with the saved project. Looks set title design, timing, position and subtitle appearance. Visual mode keeps the wording, camera, caption band, branding, audio settings, publication draft and keyword selection of each clip. Hidden titles and captions stay hidden. Check the framing after changing position or the number of visible words.

### Animated hooks

For independent word reveals and custom colors, install the [optional HyperFrames renderer](../motion/README.md) and review its license. The lightweight title path remains the default. Preview and export use the same 30 fps title clock.

In Studio, open **Hook → HyperFrames** and choose Marker for a hand-drawn underline, Impact for bold angled lettering, Editorial for line reveals, Headline for a high-contrast card with a top accent bar, or Kinetic for springy word pops with a tilted focus sticker. Optionally set a short top `badge` (up to 32 characters) for instant context, choose the emphasis word, accent, caption matching and entrance speed. Use the frame controls to inspect an entrance or replay the opening with sound. Two beats splits the animation at a line break. Choose Basic to return to the lightweight renderer. The export queue indicates when it reuses a cached animation.

On a clip, set `graphics` to an object such as `{"template":"headline","color":"#ff5c5c","pace":1.1,"matchCaptions":true,"badge":"TIBET · 4,600M","focus":1}`. Choose `marker`, `impact`, `editorial`, `headline` or `kinetic`. The optional `badge` stays clip-specific when applying saved looks. The optional focus is a zero-based word index across the full title. Each phrase without the specified word emphasizes its last word. Pace accepts 0.6–1.6 and controls entrance speed within the existing title duration. Matching uses the accent for gold subtitles or active karaoke words. Omit `graphics` for the original renderer.

### Basic controls

Under **Clip settings → Hook**, choose a style, adjust duration and top inset, then click **Replay opening** to try the first five seconds (or the full clip if shorter). Switch styles to return to the first frame. Save the preferred version before exporting. The caption preset stays independent.

Set a clip's `hook` text and optional `hookStyle` via `edit`. Choose `classic` (the default), `card` (dark type on gold), `split` (two successive phrases) or `off` (keep the draft hidden). Insert a line break in a split title to choose the transition. Otherwise FrameCook picks a word boundary near the middle. A single word stays on screen for the full interval.

`hookDuration` is in microseconds, from 500000 through 5000000, default 3000000. A shorter clip limits the visible duration. `hookTop` sets the inset from the top as a percentage from 3 through 50. Omit it for automatic placement (45 on `split-photo`, 68 on caption-band clips and 18 elsewhere). The `openingTitle` field in `review` lists the visible phrases and their clip-relative times. Title styles leave speech and clip boundaries unchanged.

Use **Text entrance** to animate each phrase independently. The optional `hookMotion` is `still` (default), `fade`, `rise` or `pop`. The effect runs for up to 210 ms and at most one third of each phrase. Scrubbing, pausing and replaying use the clip clock.

**Hook sound** optionally adds a synthesized accent. Set `hookSound` to `off` (default) or a [supported sound](#voice-and-keyword-sounds), with optional `hookLevel` from -36 to -18 dBFS peak (default -27) and `hookSoundAt` set to `auto` (default, 40 ms after the last phrase or up to 400 ms before it for a riser), `open` (fires right at `0.0 s`, including on textless cold opens), `turn` (fires on the second phrase) or `both` (fires on `0.0 s` and on the second beat of a `split` hook). Hidden or empty titles stay silent in `auto` mode. Use **Replay opening** with sound enabled and check the final mix on headphones.

## Segments and spoken openings

For non-linear edits keep `start` and `end` equal to the outer source bounds. The sum of retained lengths gives playback duration. For example, play seconds 8–10 before seconds 2–6 by setting `start` to 2000000, `end` to 10000000 and `segments` to `[{"start":8000000,"end":10000000},{"start":2000000,"end":6000000}]`. At output second 1 the source is at second 9. At output second 2 it jumps back to source second 2. Seconds 6–8 remain unused.

`tighten ID INDEX` proposes removals using measured silence and cue boundaries. Tightening and Hook Lab teasers retain segment speeds and outgoing join effects. Savings use playback duration. Default pause threshold is 650 ms with 140 ms of padding. Audition every join, especially interruptions, breaths and meaningful pauses. Save selected ranges through Studio or an explicit edit. Use the original continuous recording for `lead` and check the outer source span before analysis. [Timing details](editorial-direction.md#timing-and-safeguards) cover direction marks across cuts.

In **Clip settings → Trim**, use **Split here** or **Add segment** to build a non-linear clip directly in Studio without creating a separate copy. Review, scouting exclusions and batch validation compare only retained footage. Segments are ordered non-overlapping source ranges (`segments: [{"start": ..., "end": ...}]`, up to 12 per clip, at least 200 ms each, 500 ms total). Any segment can set `speed` (`0.5` to `2.0`, pitch-preserved via `atempo` in export and synchronized in preview) while keeping camera tracking, subtitles and source-anchored layers or custom audio locked to the scaled output clock. Any segment before a cut can also set `joinTransition` (`none`, `flash`, `zoom` or `whip`) and `joinSound` (`off` or any of the 11 synthesized sounds above) without shifting total clip duration or subtitle sync.

Reorder segments with the arrows to move a teaser or payoff to the start, remove filler ranges, choose per-join transitions or sounds, and click **Join** to audition each transition. Studio preview, subtitles, karaoke highlights, music ducking, accents and FFmpeg export all map source intervals onto the same output clock.

In **Hook → Spoken opening**, select the first and last transcript phrases to move. **Create version B** saves the current edit and creates a separate local project with an editable H.264/AAC source at 30 fps. The selected speech moves to the front, followed by the remaining retained footage in playback order. Choose complete cues inside a retained segment. If a cut would leave a source layer fragment shorter than 200 ms or exceed 16 layers, adjust the selection or the layer first. Source layers, paths, callouts and sounds move with the footage. Output anchors stay fixed and segment speeds carry over. The selected audio only plays once. The title starts hidden, with the draft retained. Review both joins, subtitle timing and any change in meaning before export. The copy requires additional disk space and a transcode. Prefer creating alternatives from the original project to avoid repeated encoding.

For a saved clip with audio up to 120 seconds long, use `npm run --silent fc -- lead ID VERSION INDEX FIRST_US LAST_US`. Both times are absolute **starts** of complete cues, inclusive. Use the same start twice for one cue. Select 0.3 to 10 seconds and leave at least 0.3 seconds on both sides, including room for a short breath. The result records the source project, revision, clip index and ordered intervals in `origin`. All subsequent edits use the new clip clock.

## Transcribe long recordings in blocks

For short recordings import timed text directly. For Spanish word checks install the optional helper with `bash speech/install.sh` using uv, curl and FFmpeg. Then run `npm run --silent fc -- align ID 0` on a clip spanning up to 120 seconds. Vosk compares the transcript with local audio. A null `heard` leaves a word unconfirmed. The overall timing remains estimated unless every caption word has an anchor. Check `unmatchedAudio` for possible missing speech even when all written words matched. Noise and recognition errors can appear there too. Use original source times for this diagnostic. The aligner checks the outer recording span. Use `listen` for the actual mix, especially with replacement audio or reordered segments. Apply reviewed starts explicitly, preserve the original words and set `timingSource` to `aligned` or `manual` as appropriate. Alignment assumes a transcript exists.

```sh
npm run --silent fc -- audio ID
# Save block-001.srt, block-002.srt, etc. beside the corresponding MP3s.
npm run --silent fc -- stitch ID DIRECTORY
npm run --silent fc -- captions ID DIRECTORY/joined.srt
```

Use the directory returned by `audio`. It contains a manifest and mono MP3 files up to 29 minutes and 50 seconds long with five seconds of shared audio. Transcribe them manually with a service such as TurboScribe or an offline tool. FrameCook does not upload them.

`stitch` expects every SRT and writes a new file without changing the project. It reconciles matching phrases in the overlap. Review the reported join times for split or repeated sentences before importing. A pre-existing `joined.srt` must be moved aside before another run.

### Source dialogue across picture cuts

In Studio open **Source dialogue** below the segment controls. Set the output playhead, choose **Replace at playhead**, search the transcript or enter source seconds, then listen in context and apply. Each row lets you play across the join, edit the range or relink. The editor uses Final preview while a replacement is active. Use Source to inspect the unedited recording.

Use `sourceAudio` on a clip to replace the recording's sound for part of the output. For example, `[{"at":0,"start":8000000,"end":9500000}]` plays the original recording from 8 to 9.5 seconds over the first 1.5 seconds of picture. All times are integer microseconds. The replacement plays once at normal speed even across cuts. Captions, karaoke and SRT follow it. At the end, linked sound resumes at the current picture position and speed. Custom sounds and music still mix separately.

Supply up to 16 ranges in output order, each at least 50 ms, with no overlaps or overhangs. Remove a range to restore sync. Check `fc review` for both the picture segments and the effective audio segments. Review both original passages before using a juxtaposition. The legacy spoken-opening copy changes the source recording and requires linked sound.

### Compare audiovisual openings

Open **Batch → Compare A/B → Hook Lab**. Pick a base clip, choose **Replace at start** and enter source times in seconds. Use the creative alternative for a new shot with a separately chosen line. Creating a variant appends a draft. Exporting is optional. Return to **Compare A/B**, select the two drafts or previous renders, then choose **Prepare comparison** for drafts. Only the selected previews are prepared, one at a time.

**From start** compares elapsed output time up to the shorter cut, including completely different openings. **Shared footage** follows matching source moments when available. Switch between A and B or mute both, replay the join, and expand **Source ranges** to inspect the picture and dialogue clocks. Loudness matching requires two exports. **Mark preferred** stores a local bookmark for this revision in the browser. Review decisions and project history remain untouched.

For a focused desktop and mobile check after building, run `node --import tsx test/studio-openings.mjs` with Chromium installed.

In the edited view the transcript highlights the audible line. Clicking a borrowed phrase seeks its first retained occurrence in the montage. Keyword zooms follow the visible shot under that word. Source mode and the cue loop still address the original recording.

### Spoken captions

In **Captions → Two words · Active background**, pick a preset to switch to karaoke. The controls report estimated timing, fast passages and full-phrase counts. **Save style** includes the font, theme and highlight colors.

New imports and new karaoke proposals default to `style: "karaoke"`, `captionTheme: "highlight"`, `wordWindow: 2`. The first word stands alone until the second begins. Existing edits and explicit choices stay intact. The optional `highlightColor` sets the active background without recoloring graphics or progress bars. A specific keyword color still takes priority. Test the following starting points against the scene. Change them when footage, branding or audience needs warrant it.

| Preset | Starting point | Trade-off to check |
| --- | --- | --- |
| Sun | Interview, general dialogue | Warm yellow can compete with a branded title |
| Tide | Travel, nature, field demonstrations | Check turquoise over water |
| Ink | History, reflective storytelling | Dark background, serif details need room |
| Byte | Technology, code, technical explainers | Monospace takes space on long tokens |
| Pulse | Sport, action, gaming | Every word pulses, compare against still text during fast play |
| Pop | Comedy, reactions | Mark keywords selectively to preserve the punch line |

### Check caption load

`review` returns `captionCheck` for visible captions and `produce` / `direct` return `captionChecks` per cut. Each warning includes the affected cue count and the highest value with its output interval in microseconds. `preview-frames` samples those intervals. The static White and Gold modes show a complete cue, even with a word window (`CAPTION_WINDOW_IGNORED`) or a highlight theme (`INACTIVE_HIGHLIGHT`). Karaoke can report `ESTIMATED_ONSETS` when individual words have no timing.

More than four simultaneous words (`DENSE_CAPTION`) and more than 20 characters per second including spaces (`FAST_CAPTION`, peak rounded up) are local review prompts. Check the rendered frame and listen at normal speed. A fast speaker can exceed this pace even with a two-word window. Preserve meaning, pauses and speaker changes. A clean report cannot establish transcription accuracy.

## Picture and voice from multiple videos

Import the videos into the library. Save any pending work, then open **Projects → Multi-source montage**. The first shot starts with the current clip's raw source bounds. Each row references original media and a caption revision. Use the source selector, in/out seconds and playback speed to prepare a shot. Set a starting focus and optional end focus on either axis in percent. Leave an end blank to keep a fixed crop. Only overflowing axes move. Linked audio and captions follow speed. Add shots in order, move them with the arrows or switch off **Active** to keep unused takes. Muting a shot silences its linked sound.

The upper bar shows active shots and the lower bar shows dialogue. Use **+ Voice** to place a line from any video at an absolute time in seconds. The line replaces dialogue across picture cuts and carries its captions. After a reorder check those fixed positions. **Create new montage** opens an independent project for playback, captions, graphics and export.

Reopen the panel on a saved montage to change the recipe. **Create variant** copies the saved clips and layers when total duration matches. Changing the sound rebuilds captions. When changing length, choose **Match by shot** to line up corresponding shot boundaries or **Scale timeline** for a proportional fit. The default starts fresh. Review mapped layers, motion, dialogue and captions before export. The previous project remains available. See the [recipe format and limits](cli.md#multi-source-montages).

### Volume automation

In Studio, expand **Volume curve** under the selected music or custom audio. Pause at each change and choose **+ Point here**. Adjust its relative level or remove it with the minus button. The graph uses the sound's local time. Check the whole mix in Final, including custom audio.

Set `gainCurve` on `music` or any `audioClips` item. Points carry a microsecond `at` and a relative `db` from −60 to 0. Supply 1–64 strictly increasing times, or omit the field for constant gain. Levels interpolate linearly in dB and hold at either end. Fades, base gain and music ducking still apply.

For example, `"gainCurve":[{"at":0,"db":-18},{"at":1900000,"db":-18},{"at":2200000,"db":0}]` raises the sound over 300 ms. Music follows elapsed clip time across loops. An audio item starts its clock when it plays, independent of its file offset. Trimming hides later points and preserves them for future extensions.
