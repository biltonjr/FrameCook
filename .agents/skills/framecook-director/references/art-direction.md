# Art direction and visual treatment by niche

Use the matrix to establish a consistent look within the brief. Treat motion and sound options as alternatives. Choose each accent by the [actual scene](scene-effects.md) and protect the original recording. Keep each campaign’s identity separate.

## Niche styling matrix

In a split view, time a zoom to the upper subject's reaction. For a decisive move in the lower pane, check the HUD and switch to a gameplay shot if the action is too small. Check each choice with `preview-frames` and keep an uninterrupted shot when it reads more clearly.

| Niche | Opening template + badge | Caption theme & font | Primary / keyword color | Camera & transition accents |
| --- | --- | --- | --- | --- |
| **Gaming & streamers** | `kinetic` or `impact` + state badge (`1 HP · 1v4`) | `highlight` or `punch` · `bold` / `modern` · window `1` | `#c1fa52` or `#ffd364` / `#ff4d4d` alert | `split` (`splitRatio: 32` + `camRect`), `snap`/`shake` zooms, `whip` for movement or `rewind` for replay |
| **Vlogs, travel & adventure** | `headline` or `kinetic` + place badge (`TIBET · 4,600M`) | `highlight` or `pill` · `modern` · window `2` | `#ffd364` or `#ff5c5c` / `#38bdf8` or `#ff4d4d` | `fill ↔ fit` dynamic switch, `drift` on scenic holds, `whip` on a pan or `whoosh` for a change of location, `lower` location tags |
| **Podcasts & interviews** | `headline` or `marker` + role/topic badge | `highlight` or `pill` · `modern` · window `2` | `#ffd364` or `#71e1d6` / `#ff4d4d` or `#4ade80` | `fill` speaker cuts (`speakerShots`), `smooth`/`drift` zooms, floating `card` B-roll, `lower` guest tag |
| **Education, science & tech** | `headline` or `editorial` + proof badge (`$5 VS $200`) | `pill` or `highlight` · `modern` / `mono` · window `2` | `#38bdf8` or `#71e1d6` / `#ffd364` or `#4ade80` | `fit` for diagrams/screens, floating `card` proof inserts, `stat` callout or `tap` on the proof |
| **Finance & business** | `editorial` or `headline` + metric badge (`$10K MISTAKE`) | `pill` or `editorial` · `modern` / `serif` · window `2` | `#71e1d6` or `#ffd364` / `#ff4d4d` loss or `#4ade80` gain | Clean `smooth` zooms, `stat` callouts for key math, `lower` source/caveat tags, `voice: "clean"` |
| **Reactions & comedy** | `kinetic` + minimal context badge (never spoil the joke) | `highlight` or `punch` · `modern` · window `1–2` | `#ffd364` / `#ff4d4d` | `snap` zoom on deadpan face, `split` reaction layout, crisp `pop`/`hit` (keep pre-punchline pause silent) |

## Contrast and visual hygiene rules

- **Two-color discipline:** Pick one primary accent (matching the hook card and active karaoke word) plus at most one secondary `keywordColor` reserved for high-stakes words, numbers or warnings. Never mix four unrelated neon colors in one clip.
- **Safe-zone hierarchy:** Keep the top band (`14–22%`) for opening titles, the middle (`35–55%`) for faces or floating `card` B-roll, `64%` (`bottom` callout) for `lower` tags, and `24–30%` from the bottom for captions so nothing collides with TikTok/Reels/Shorts chrome.
- **Typography readability:** Prefer `modern` (`Open Sans`) or `bold` (`Open Sans Condensed`) for fast vertical feeds, `serif` for calm editorial commentary, and `mono` for code/HUD callouts. Check long Spanish words with accents (`¿¡áéíóúñ`) in preview before export.
- **Custom brand fonts:** Authorized `.ttf`/`.otf` creator fonts placed in the private `.framecook/fonts/` folder load automatically into FFmpeg via `fontsdir` without committing assets to Git.
