# FrameCook

For current campaign work, FrameCook is the workspace for creative direction, audiovisual resources, review and version history. Agents produce clips directly from authorized files with tools chosen for each scene. Follow [AGENTS.md](AGENTS.md) and the [session guide](docs/handoff.md). The Studio material below documents the historical editor workflow and is outside the active production process.

## Historical Studio reference

FrameCook turns local recordings into vertical clips. A person edits in a bilingual Spanish/English browser studio. An agent can use the same projects from a terminal to find moments, plan cuts, render alternatives and inspect the results. It works with interviews, demonstrations and action footage, including scenes without dialogue.

**Early preview · Linux · Single user**. React and Express share TypeScript editing logic. SQLite keeps revisions. FFmpeg renders 1080 × 1920 MP4s. The base editor runs locally without Python, a model account or a campaign integration. The publisher makes the final decision.

| I want to…                                                  | Start here                                                                                         |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Resume an existing session or switch agents                 | [Handoff and working agreements](docs/handoff.md)                                                  |
| Edit in the browser, time captions or prepare audio blocks  | [Studio guide](docs/editing.md)                                                                    |
| Check a brief, find clips, compare drafts and deliver files | [Campaign workflow](docs/campaigns.md)                                                             |
| Automate a task safely                                      | [CLI reference](docs/cli.md) · [Quote-based direction](docs/editorial-direction.md)                |
| Understand the code or choose the next task                 | [Architecture](docs/architecture.md) · [Roadmap](docs/roadmap.md) · [Contributor rules](AGENTS.md) |

## Run locally

Use Node.js 24 or newer, npm, a browser that can play your footage, FFmpeg, FFprobe and DejaVu fonts. The pipeline needs libass, libx264, AAC and libmp3lame. On Ubuntu the system packages are `ffmpeg` and `fonts-dejavu-core`.

For a fresh checkout, run from the directory containing `package.json` and `src/cli.ts`.

```sh
npm ci
npm run build
npm start
```

Open [Studio on loopback](http://127.0.0.1:3210). For an existing installation, check `npm run --silent fc -- status` first. One service owns a library. Leave it running during exports. The browser can close.

### First clip

1. Import an authorized video. H.264/AAC in MP4 is a practical starting point. Studio copies the file and reserves 5 GiB of free space for imports. The first editable clip covers up to 30 seconds.
2. Import UTF-8 SRT or WebVTT for dialogue. Optional [YouTube subtitle retrieval](docs/cli.md#youtube-subtitle-tracks) stages an authorized track for review. New projects use [two-word highlights](docs/editing.md#spoken-captions). Import replaces the track in a new revision. For visual action try **Batch → Find moments** with the topic empty and video/audio analysis enabled. It can run without captions.
3. Review the surrounding footage, set in and out with **I** and **O**, or assemble ordered segments. Check framing in 9:16. For dialogue try Karaoke with a two-word window. Check the brief before adding graphics or music.
4. Save and export. Inspect the MP4, captions and audio. The queue offers MP4, SRT and ASS. Browser wrapping and the final render can differ. A draft or delivery can still have warnings.

### Historical Studio agent workflow

Start a second terminal in the same checkout. The following queries leave the project unchanged.

```sh
npm run --silent fc -- status
npm run --silent fc -- projects
npm run --silent fc -- jobs
```

An example request for an agent with access to this workspace follows.

> Find a self-contained moment and a second one with a different payoff. Check the current campaign brief and the original footage. Save a separate draft, tell me which version to review and flag anything you could not verify.

Start with the [session guide](docs/handoff.md) and [Editor](.agents/skills/framecook-editor/SKILL.md). Run `npm run --silent fc -- capabilities creative` once for the menu, then request a topic such as `capabilities motion` or `capabilities audio`. Resume a known project with [`handoff ID`](docs/cli.md#project-handoffs). An active agent session supplies editorial judgment. No background language model runs in Studio. Share only material authorized for your chosen tool. Campaign lookup, full transcription and publishing are separate workflows.

Choose the [destination guide](.agents/skills/framecook-editor/SKILL.md#destination) for YouTube Shorts, TikTok, Instagram Reels or Facebook Reels. After inspecting the footage, the [audience skill](.agents/skills/framecook-audience/SKILL.md) selects relevant niche guides for a second pass. Specify an audience to focus the search or let the agent infer audiences from the scenes. Use `npm run --silent fc -- story ID INDEX` for a [compact editorial review](docs/editorial-direction.md#review-the-story). The [research notes](docs/editorial-evidence.md) separate platform disclosures, studies, public examples and editing hypotheses.

Browse six original effects and five musical themes with `npm run --silent fc -- soundbank`. [Search by scene or emotion](docs/cli.md#offline-soundbank), audition a WAV offline and import just the selected take.

## Optional capabilities

| Capability                                                   | Setup from the repository root                                                                                                                                              |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scene, motion and audio scouting                             | Included with FFmpeg. Use `scout ID --multimodal`.                                                                                                                          |
| Face framing, two-person shot suggestions and pauses         | `bash vision/install.sh`                                                                                                                                                    |
| Spanish timing checks against a transcript                   | `bash speech/install.sh`                                                                                                                                                    |
| Animated opening titles and custom transparent motion layers | Read the [HyperFrames setup and license notes](motion/README.md) for the optional CLI. Basic titles use ASS; custom HTML scenes render locally via `fc motion-render`. |

Both Python installers use uv, Python 3.12, curl and checksum verification. Each accepts an optional local model file as its first argument. The tools share `.framecook-tools/`. See [third-party notices](THIRD_PARTY_NOTICES.md). Inspect `status` for capability hints and try a small example before a long job.

## Local storage

Keep this unauthenticated loopback service private. Back up the entire library with Studio stopped, preserving hard links if possible. Include the original recordings, assets and SQLite files. Browser-local named looks require separate care when clearing site data. See [recovery and cache behavior](docs/architecture.md#storage-and-recovery).

| Environment variable       | Purpose                                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `PORT`                     | Service and CLI port, default `3210`.                                                                           |
| `FRAMECOOK_HOME`           | Library, default `.framecook` in the working directory. Use the same absolute location for the CLI and service. |
| `FRAMECOOK_CPU=1`          | Skip VA-API and encode with libx264.                                                                            |
| `FRAMECOOK_CHROME`         | Explicit local Chromium executable for the optional renderer.                                                   |
| `CHROME_PATH`              | Executable for browser tests and fallback for the renderer.                                                     |
| `PLAYWRIGHT_BROWSERS_PATH` | Alternate browser cache searched by the renderer.                                                               |

## Development

```sh
npm run check
npm run build
npx playwright install chromium
npm run smoke
```

`check` runs TypeScript and the Node test suite. The browser smoke test uses synthetic footage, an isolated library in the checkout and port 3299. Leave the import reserve free on that filesystem. With Chromium installed, set `CHROME_PATH` and skip the browser download. Run `npm run motion:check` separately after optional renderer setup.

Rebuild for browser changes. Restart the running service for server changes after checking active jobs. [CI](.github/workflows/ci.yml) exercises the core install. FrameCook's original contributions use the [MIT license](LICENSE).
