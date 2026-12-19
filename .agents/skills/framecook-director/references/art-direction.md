# Art direction and visual treatment by niche

Use the matrix as audition options after identifying the audience. A genre label alone cannot choose the look. Treat motion and sound options as alternatives. Choose each accent by the [actual scene](scene-effects.md) and protect the original recording. Keep each campaign’s identity separate.

To audition a Studio look, choose one from `capabilities.styles` and run [`style ID INDEX NAME`](../../../../docs/cli.md#inspect-and-plan). Save the output to a separate private draft. Compare against the same interval, checking the first readable word, the decisive detail and any branding. Use `--full` only to test the combined treatment. Review its added sounds and moves in `spot` and remove any that preempt the action.

## Niche styling matrix

In a split view, consider a zoom if the upper reaction changes the meaning. For a decisive move in the lower pane, check the HUD and switch to a gameplay shot if the action is too small. Check each choice with `preview-frames` and keep an uninterrupted shot when it reads more clearly.

| Niche | Opening template + badge | Caption theme & font | Primary / keyword color | Camera & transition accents |
| --- | --- | --- | --- | --- |
| **Gaming & streamers** | `kinetic` or `impact` + state badge (`1 HP · 1v4`) | `highlight` or `punch` · `bold` / `modern` · window `1` | `#c1fa52` or `#ffd364` / `#ff4d4d` alert | `split` (`splitRatio: 32` + `camRect`), `snap`/`shake` zooms, `whip` for movement or a `rewind` sound for replay |
| **Vlogs, travel & adventure** | `headline` or `kinetic` + place badge (`TIBET · 4,600M`) | `highlight` or `pill` · `modern` · window `2` | `#ffd364` or `#ff5c5c` / `#38bdf8` or `#ff4d4d` | `fill ↔ fit` dynamic switch, `drift` on scenic holds, `whip` on a pan or `whoosh` for a change of location, `lower` location tags |
| **Podcasts & interviews** | `headline` or `marker` + role/topic badge | `highlight` or `pill` · `modern` · window `2` | `#ffd364` or `#71e1d6` / `#ff4d4d` or `#4ade80` | `fill` speaker cuts (`speakerShots`), `smooth`/`drift` zooms, floating `card` B-roll, `lower` guest tag |
| **Education, science & tech** | `headline` or `editorial` + proof badge (`$5 VS $200`) | `pill` or `highlight` · `modern` / `mono` · window `2` | `#38bdf8` or `#71e1d6` / `#ffd364` or `#4ade80` | `fit` for diagrams/screens, floating `card` proof inserts, `stat` callout or `tap` on the proof |
| **Finance & business** | `editorial` or `headline` + metric badge (`$10K MISTAKE`) | `pill` or `editorial` · `modern` / `serif` · window `2` | `#71e1d6` or `#ffd364` / `#ff4d4d` loss or `#4ade80` gain | Clean `smooth` zooms, `stat` callouts for key math, `lower` source/caveat tags, `voice: "clean"` |
| **Reactions & comedy** | `kinetic` + minimal context badge (never spoil the joke) | `highlight` or `punch` · `modern` · window `1–2` | `#ffd364` / `#ff4d4d` | `snap` zoom on deadpan face, `split` reaction layout, crisp `pop`/`hit` (keep pre-punchline pause silent) |

## Check composition and color on the cut

1. Freeze the frame where the viewer must first recognize the evidence. At phone size, identify the first thing that draws the eye. If it is a bright wall, badge or unrelated face, try a different crop or quieter graphic. Leave space ahead of a gaze or movement. Check the destination's safe-area sheet with real subtitles and branding in place.
2. Pick a representative source frame as a reference. Compare the incoming shot beside it, then play through the join. Look at skin, neutral objects, shadow detail and the brightest patch. If a daylight insert makes an indoor conversation look like a different occasion, choose a better match or identify the time change explicitly. Preserve meaningful differences in color demonstrations.
3. Sample a restrained accent from the brand or scene. Reserve a second color for a distinction with meaning. Pair it with text or shape so the distinction survives grayscale. Test text over the brightest and busiest frames. Try a plate, outline or relocation before increasing saturation.
4. Check long words, punctuation, accents and units at their true reading duration. A number and its unit should resolve together. Test a static comparison if animated text forces the viewer to chase the speaker and the evidence at once.

For authorized custom fonts, the renderer passes the private library’s `fonts/` directory to FFmpeg when it contains `.ttf` or `.otf` files. Verify the rendered glyphs. Keep brand files outside Git.
