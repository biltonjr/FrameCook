# FrameCook

A local editor for turning interviews into vertical clips. Find a line in a transcript, set the cut, reframe each shot and export a subtitled MP4. A person in the browser and an agent in the terminal can edit the same project.

**Early preview** · Spanish and English interface · Tested on Linux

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

## Work with an agent

The [editor skill](.agents/skills/framecook-editor/SKILL.md) guides selection, framing and review in an active agent session. Start the service and try a request like this one.

> Find two self-contained answers under 30 seconds. Explain each choice, preserve the speaker's qualifications and save the strongest one for me to review.

FrameCook has no built-in model or automatic publishing step. Only share transcripts that you have permission to send to your chosen agent.

Run these commands in a second terminal. Replace `ID` and `VERSION` with values from the responses.

```sh
npm run --silent fc -- projects
npm run --silent fc -- import /path/to/interview.mp4
npm run --silent fc -- captions ID /path/to/interview.srt
npm run --silent fc -- context ID
npm run --silent fc -- get ID VERSION
npm run --silent fc -- render ID VERSION 0
npm run --silent fc -- jobs
```

The CLI returns JSON. `edit ID -` reads a patch on stdin. Supply the current version and the complete arrays you change. Read the latest project after a conflict. Clip indexes start at zero. Source times are integer microseconds except for the optional offset argument to `captions`, which uses seconds.

## Transcribe long recordings in blocks

```sh
npm run --silent fc -- audio ID
# Save block-001.srt, block-002.srt, etc. beside the corresponding MP3s.
npm run --silent fc -- stitch ID DIRECTORY
npm run --silent fc -- captions ID DIRECTORY/joined.srt
```

Use the directory returned by `audio`. It contains a manifest and mono MP3 files up to 29 minutes and 50 seconds long with five seconds of shared audio. Transcribe them manually with a service such as TurboScribe or an offline tool. FrameCook does not upload them.

`stitch` expects every SRT and writes a new file without changing the project. It reconciles matching phrases in the overlap. Review the reported join times for split or repeated sentences before importing. A pre-existing `joined.srt` must be moved aside before another run.

## Local storage

The default library is `.framecook/` inside this directory. Back up the entire directory with the service stopped. This single-user service binds to loopback and has no login. Keep it private. Avoid running multiple servers against one library.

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

See [architecture](docs/adr/0001-local-studio.md), [contribution guidelines](AGENTS.md), [MIT license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
