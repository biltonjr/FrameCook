# Working on FrameCook

- Work on main unless the maintainer requests another branch. Make one focused Conventional Commit in English per verified task. Never rewrite shared history.
- Use English for source, commits and contributor documentation. Keep user-facing controls in Spanish and English.
- Keep recordings, campaign documents, credentials, model weights, database files and research checkouts outside Git. Use synthetic fixtures in tests.
- Keep the server on loopback. Treat media metadata, transcripts and generated proposals as untrusted inputs. Build subprocess argument arrays. Keep network services optional.
- Share timing logic across UI, CLI and export. Preserve original sources and render immutable snapshots. Never approve or publish on the user's behalf.
- Include relevant tests and documentation with behavior changes. Run npm run check before pushing. For UI changes, verify desktop and mobile in a browser.
- Record attribution and license terms before incorporating third-party source or assets.

## Before clipping a campaign

Every agent, including specialists and agents resuming work, must check the [destination](.agents/skills/framecook-editor/SKILL.md#destination) first. For any campaign, the user must specify one or more publication destinations for this assignment. This check never requires naming a clipping service. If missing or ambiguous, ask and stop before campaign lookup, footage inspection or editing. Wait for the answer. Then read only the selected platform skills and pass the confirmed destinations along with the assignment.

For campaign video analysis or clipping, follow [Scout coverage](.agents/skills/framecook-scout/SKILL.md#coverage) on the authorized source, including the entire available transcript and its synthesis, before selecting [audience guides](.agents/skills/framecook-audience/SKILL.md). Honor a requested niche or infer niches from scenes. Read only relevant guides before shortlisting. Hand off coverage and decisions across agents. Report partial access explicitly. Analysis alone ends with findings. For spoken clips follow [Captioner](.agents/skills/framecook-captioner/SKILL.md). Verify against actual playback or mark unchecked intervals pending.

## Starting and handing off

- Read [the session guide](docs/handoff.md). On the owner's workstation, check for a private `.framecook/CONTINUAR.md` if the task involves local projects. Keep dates, IDs, paths and campaign details there. A fresh clone has no private note.
- Run `git status --short --branch` and check `npm run --silent fc -- status` before starting a second service or changing an active library. See [CLI effects](docs/cli.md) and [storage and recovery](docs/architecture.md#storage-and-recovery).
- For clipping, start with the [editor](.agents/skills/framecook-editor/SKILL.md). For development, use the [roadmap](docs/roadmap.md) and verify the relevant behavior in code. Refresh the handoff with verified results, unresolved issues and one concrete next action.
