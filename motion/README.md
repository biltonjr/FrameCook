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

## Edit native projects directly

Use a dedicated, private HyperFrames folder for each editable composition. Keep its `index.html`, styles, scripts, local fonts and other dependencies together. Work directly in those files. For a visual check run `hyperframes preview .framecook/scratch/chart --no-open` on loopback. Keep dynamic labels in data and render them with `textContent`. The source is executable code. Only render trusted, reviewed projects.

With the CLI and server pointed at the same `FRAMECOOK_HOME`, run these commands from the repository. Substitute the current project UUID, revision and zero-based clip index.

```sh
npm run --silent fc -- motion-render .framecook/scratch/chart --attach=ID:VERSION:INDEX:hero_chart --at=4
npm run --silent fc -- motion-source SCENE .framecook/scratch/chart-v2
```

The first command reads size and duration from the native project, renders silent alpha and attaches one layer at four seconds. It returns the new revision, the rendered asset ID, a source hash (`scene`) and a cache flag. Without `--attach` it only registers the asset and saves the source. Source hash and media ID are distinct. The second command restores the pinned scene into a new directory. Edit it and run the first command with the new folder and current revision. Omit `--at` to preserve an existing layer's timing, placement, path, opacity, visibility and stacking. Supply `--at` to reset its start and span to the rendered duration within the clip. Verify the ending when shortening an animation. Reusing a layer ID of another kind fails. Concurrent project changes raise `CONFLICT`.

The CLI snapshots regular files, excluding dotfiles, `node_modules` and `renders`. Symlinks are rejected. Bundle dependencies locally. The source hash covers nested files. Deterministic scenes reuse registered media when source, renderer version, geometry and clock match. A single HTML fragment is saved as a runnable native document including its supplied properties. A flattened import has no recoverable source. The server never executes custom HTML. Preserve `motion-scenes/` and `motion-assets/` together with the project database. Saved scenes and registered media are outside the disposable render cache.
