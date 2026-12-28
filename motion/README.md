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
