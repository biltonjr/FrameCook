# HyperFrames

Install the root dependencies with `npm ci`. For animated titles and custom HTML, install the optional HyperFrames CLI (`npm install -g hyperframes@0.10.62`, Apache-2.0) and its Chromium runtime locally. Put `hyperframes` on PATH or set `FRAMECOOK_HYPERFRAMES` to the executable path before starting Studio and the CLI. Verify with `npm run motion:check`. Basic titles and previously imported overlays work without it.

Studio bundles the shared SVG title and local typeface on demand and caches transparent strips by plan and bundle. FrameCook runs HyperFrames at 30 fps with one worker and converts PNG frames to lossless alpha video.

Use only trusted local HTML. Keep scenes self-contained. The CLI executes code and provides no security sandbox. Never interpolate transcripts into HTML. Example fragment for `.framecook/badge.html`:

```html
<div id="badge" style="font: bold 80px sans-serif;color:white"></div>
<script>
  window.drawFrame = (frame, props) => {
    const badge = document.getElementById('badge')
    badge.textContent = props.label ?? 'LIVE'
    badge.style.opacity = Math.min(1, frame / 6)
  }
</script>
```

Run `npm run --silent fc -- motion-render .framecook/badge.html --width=600 --height=320 --duration=1`. Optionally pass a JSON object file via `--props=FILE`. A complete native HTML document can instead define its own timeline, dimensions and duration matching the flags. Props are for fragments only. Existing JSX scenes need porting before re-rendering.

## Local skill discovery

Run `npm run --silent fc -- capabilities motion` to locate the optional guides that ship with the local HyperFrames npm package. The [motion skill](../.agents/skills/framecook-motion/SKILL.md) explains which file to open. Only this CLI topic returns `localSkills.version` and the readable `SKILL.md` paths in `localSkills.files`. Keep local paths private. Discovery follows the configured executable through npm symlinks on every call. It reads package metadata without running HyperFrames, loading the guides or installing anything.

The local lookup works with Studio offline. `runtime.motion` separately describes the running Studio. A standalone wrapper, missing CLI or unrecognized package can return `localSkills: null`. A recognized package can expose only some guides. Use the available files and FrameCook's examples below. To point at a different installation use the package executable in `FRAMECOOK_HYPERFRAMES`.

## Edit native projects directly

Use a dedicated, private HyperFrames folder for each editable composition. Keep its `index.html`, styles, scripts, local fonts and other dependencies together. Work directly in those files. For a visual check run `hyperframes preview .framecook/scratch/chart --no-open` on loopback. Keep dynamic labels in data and render them with `textContent`. The source is executable code. Only render trusted, reviewed projects.

With the CLI and server pointed at the same `FRAMECOOK_HOME`, run these commands from the repository. Substitute the current project UUID, revision and zero-based clip index.

```sh
npm run --silent fc -- motion-render .framecook/scratch/chart --attach=ID:VERSION:INDEX:hero_chart --at=4
npm run --silent fc -- motion-source SCENE .framecook/scratch/chart-v2
```

The first command reads size and duration from the native project, renders silent alpha and attaches one layer at four seconds. It returns the new revision, the rendered asset ID, a source hash (`scene`) and a cache flag. Without `--attach` it only registers the asset and saves the source. Source hash and media ID are distinct. The second command restores the pinned scene into a new directory. Edit it and run the first command with the new folder and current revision. Omit `--at` to preserve an existing layer's timing, placement, path, opacity, visibility and stacking. Supply `--at` to reset its start and span to the rendered duration within the clip. Verify the ending when shortening an animation. Reusing a layer ID of another kind fails. Concurrent project changes raise `CONFLICT`.

The CLI snapshots regular files, excluding dotfiles, `node_modules` and `renders`. Symlinks are rejected. Bundle dependencies locally. The source hash covers nested files. Deterministic scenes reuse registered media when source, renderer version, geometry and clock match. A single HTML fragment is saved as a runnable native document including its supplied properties. A flattened import has no recoverable source. The server never executes custom HTML. Preserve `motion-scenes/` and `motion-assets/` together with the project database. Saved scenes and registered media are outside the disposable render cache.

## Parameterized templates

Use a private JSON file and reuse the same animation across cuts. Run
`npm run --silent fc -- motion-render @captions --props=.framecook/words.json`.
Both templates return editable scenes, support the same attachment flags and default to a 920 × 240 transparent strip. Place it inside the destination guide. Disable duplicate captions on the same interval.

```json
{"accent":"#ffa6d4","cues":[{"start":0,"end":450000,"text":"One more"},{"start":450000,"end":1100000,"text":"try","emphasis":true}]}
```

Use up to 600 ordered, non-overlapping cues in microseconds relative to the layer. Each must appear for at least one frame. Gaps are transparent. Duration defaults to the last cue rounded up to a frame, with a 200 ms minimum. Keep phrases short. The strip scales long lines to fit.

For a nameplate use `@lower-third` with e.g. `{"title":"Ana","subtitle":"Host","accent":"#80efff"}`. Only title is required. Duration defaults to three seconds. Use `--duration=SECONDS` for an explicit length. Both templates accept an optional six-digit hex accent. Text fields have a 70-character limit and are rendered as plain text.
