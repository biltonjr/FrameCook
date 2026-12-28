# Start or resume a session

## Campaigns

Use [AGENTS.md](../AGENTS.md) once. For an explicit continuation, the matching private `.framecook/<campaign>/HANDOFF.md` can establish the user's destination for that assignment. Never infer it from a brief, link, account or earlier campaign. Carry confirmed decisions across agents. Read only the steps needed for the request.

1. **Scout coverage.** Check the brief, references, authorized sources and exclusions. For new selections read the entire available transcript in order. Keep short block notes, resolve context across blocks and synthesize the full account before ranking. Check original picture and sound, including gaps and quiet action. Report coverage, missing material and unchecked ranges. On revisions reuse verified work for the same source and scope and recheck affected moments.
2. **Audience and selection.** Honor the requested niche or infer it from the scenes. Consult only relevant audience and destination guidance. Identify the viewer's question, the moment that answers it and why it matters. Check surrounding turns, source times and distinctness from prior picks. Analysis alone ends with findings.
3. **Direction.** Find the strongest truthful opening. Map the setup, turning point and payoff to the source. Decide what viewers should see and hear at each change. Follow faces smoothly within shots, reset at cuts and widen for meaningful gestures. Let supporting images tell part of the story. Time music, silence, sound effects and color changes to the speaker's delivery. Keep the voice clear.
4. **Production.** Work in a new private version folder. Use whichever tools serve the idea. Examples include OpenCV for tracking within shots, HyperFrames for custom graphics and FFmpeg for editing, mixing or export. No fixed stack or tool inventory is required. Keep scripts, timings and credits reproducible.
5. **Caption design.** Verify words, speakers, names, numbers and negation against the recording. Group speech by meaning and breath. Set type, line breaks, contrast and placement against the actual shots. Test a key phrase at phone size. Use weight, timing or subtle motion to follow vocal emphasis without revealing the answer early. Leave room for faces, gestures and platform controls. Avoid animating every word by default.
6. **Playback.** Watch the rendered captions muted for readability and rhythm. Play the full export with sound, checking framing, transitions, sync, joins and first and last syllables. Refine distracting moments. Mark unheard intervals and other gaps pending with times.
7. **Handoff.** Report version, file locations and outstanding checks. For ongoing production, leave a short private handoff with the assignment, confirmed destination, coverage, decisions, user feedback, reusable files and next step. Exclude credentials, signed URLs and transcript dumps.

## Repository development only

Run `git status --short --branch`. Check the [roadmap](roadmap.md), [architecture](architecture.md), relevant code and tests. For editorial tooling see [open pilots](editorial-roadmap.md#progress-and-next-action). Run targeted tests then `npm run check`. For UI run build and browser smoke. For motion run `npm run motion:check`. Report the verified revision, results and unresolved checks.
