# Start or resume a session

## Campaigns

Use [AGENTS.md](../AGENTS.md) once. For an explicit continuation, the matching private `.framecook/<campaign>/HANDOFF.md` can establish the user's destination for that assignment. Never infer it from a brief, link, account or earlier campaign. Carry confirmed decisions across agents. Read only the steps needed for the request.

1. **Scout coverage.** Check the brief, references, authorized sources and exclusions. For new selections read the entire available transcript in order. Keep short block notes, resolve context across blocks and synthesize the full account before ranking. Check original picture and sound, including gaps and quiet action. Report coverage, missing material and unchecked ranges. On revisions reuse verified work for the same source and scope and recheck affected moments.
2. **Audience and selection.** Honor the requested niche or infer it from the scenes. Consult only relevant audience and destination guidance. Identify the viewer's question, the moment that answers it and why it matters. Check surrounding turns, source times and distinctness from prior picks. Analysis alone ends with findings.
3. **Direction.** Plan each clip around what changes for the viewer. Decide where a gesture, pause, cutaway, change of scale, music cue, effect or silence helps. Use the brief and references to guide typography and pacing. Favor readable text and purposeful visuals.
4. **Production.** Work in a new private version folder. Use whichever tools serve the idea. Examples include OpenCV for tracking within shots, HyperFrames for custom graphics and FFmpeg for editing, mixing or export. No fixed stack or tool inventory is required. Keep scripts, timings and credits reproducible.
5. **Captioning and review.** For speech, verify words, speakers, names, numbers and negation against the recording. Time phrases to delivery. Inspect the rendered framing, text and transitions at delivery size. Play the full export with sound, checking sync, joins and first and last syllables. Mark unheard intervals and other gaps pending with times.
6. **Handoff.** Report version, file locations and outstanding checks. For ongoing production, leave a short private handoff with the assignment, confirmed destination, coverage, decisions, reusable files and next step. Exclude credentials, signed URLs and transcript dumps.

## Repository development only

Run `git status --short --branch`. Check the [roadmap](roadmap.md), [architecture](architecture.md), relevant code and tests. For editorial tooling see [open pilots](editorial-roadmap.md#progress-and-next-action). Run targeted tests then `npm run check`. For UI run build and browser smoke. For motion run `npm run motion:check`. Report the verified revision, results and unresolved checks.
