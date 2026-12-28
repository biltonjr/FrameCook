---
name: framecook-motion
description: Create, edit or troubleshoot HyperFrames layers in FrameCook. Find the installed HyperFrames guides for native scenes, CLI operations and media.
---

# Motion in FrameCook

For campaign clipping first check the [destination](../framecook-editor/SKILL.md#destination). If unclear, ask and wait.

Identify what the viewer might miss. Verify values and distinguish illustrations from source evidence. Consider a native pointer, mask, counter or callout for a single detail.

## Choose the relevant guide

Run `npm run --silent fc -- capabilities motion` once. For the task at hand, open the matching original `SKILL.md` at the path in `localSkills.files`. Resolve its references relative to that file. Read further sections only as needed.

| Task | Key |
| --- | --- |
| Author or revise a native HTML composition, timing or animation | `hyperframes` |
| Preview a timeline, inspect frames or diagnose a CLI failure | `hyperframes-cli` |
| Prepare authorized media, fonts or assets for a scene | `media-use` |

For routine template reuse skip the upstream manuals. If a file is unavailable, use [local examples](../../../motion/README.md#local-skill-discovery). Check `runtime.motion` separately before rendering. Null runtime means Studio is unreachable.

Use these guides for technical details. Keep FrameCook in charge of editorial choices, source permissions, timing, review and export. Keep previews on loopback. Looking up guides needs no installation, updates or uploads. Leave publication to the user. Render only trusted, reviewed HTML.

## Build and review

- **Reusable captions and nameplates.** Use [templates](../../../motion/README.md#parameterized-templates) with `--props=FILE`.
- **Native scenes.** Edit a dedicated private folder. For a saved layer restore its pinned source with `fc motion-source SCENE NEW_DIR`. Use [native editing](../../../motion/README.md#edit-native-projects-directly) for placement and revisions.
- **Small custom layers.** See [fragments and layer examples](references/fragments.md) for `drawFrame`, transparency, stacking, source anchors and sound timing.

Here `fc` means `npm run --silent fc --`. Render silent alpha with `fc motion-render DIR_OR_HTML_OR_TEMPLATE`. For a draft keep both the returned asset ID and scene hash. For an authorized save add `--attach=ID:VERSION:INDEX:LAYER`. Use `--at=SECONDS` for new placement and omit it to preserve an existing layer's timing.

Check `fc preview-frames ID INDEX [PLAN] --compact` at entry, midpoint and exit. Play the mix and check the first meaningful frame, contrast, caption clearance and safe areas at phone size.
