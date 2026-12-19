# What FrameCook can learn from OpusClip

The most useful comparison is the distance between a search result and a defensible cut. Give an agent a way to inspect what led up to the event and what established the outcome before it creates a project. Keep the original available during review.

## Four public examples

I inspected sampled frames from the four public MP4s linked by the demo pages and ran FrameCook's [media scan](../src/server/media.ts) over each complete demo file locally. Times below are approximate seconds **inside the published extracts**. The longer source timestamps on the pages use a different clock. The observations refer to visible content and computed signals. No listening test or new OpusClip generation was performed.

| Public demo | Observation from the extract | Strongest visual sample | Editorial test for FrameCook |
| --- | --- | --- | --- |
| [Football](https://www.opus.pro/demo/sports) | Play converges on goal around 16–19 s. By 23 s the picture is tight on celebrating players. | 23–23.5 s | Start far enough back to identify the path to goal. Test the vertical crop on the pass, ball and keeper before following the scorer. A celebration alone cannot establish how the goal happened. |
| [Gameplay](https://www.opus.pro/demo/gamer) | At 7.79 s a rock is visible. At 8.93 s the HUD shows damage. At 12.35 s it shows the kill. | 8–8.5 s | For a clip promising a kill, preserve the later confirmation. For a mechanics explanation, prioritize the throw and damage. Check the HUD after subtitle placement. |
| [Food](https://www.opus.pro/demo/food-vlogger) | Bite and facial response occupy the opening seconds. The image switches to a close view of meat being sliced around 15–16 s. | 18–18.5 s | The demo asks for a tasting reaction. Find the bite and response first. A cooking request could instead justify the later close-up. |
| [Podcast](https://www.opus.pro/demo/podcaster) | The interviewer gives way to the guest around 4–5 s. The visible captions move from the question into the answer. | 4.5–5 s | Check the antecedent and the complete answer in context. A speaker switch can be the setup for the useful observation. |

The first strongest audio bins in the same row order were 2–3, 8–9, 16–17 and 38–39 s. They measure relative waveform peaks, with ties possible. Identifying a cheer, impact or meaningful word requires listening. Half-second visual differences can capture camera movement, graphics or a cut. The [scanner](../src/moments.ts) now exposes the strongest overlapping windows for each proposal. The table uses whole files, so a shorter proposal can return a different maximum.

These are selected vendor examples. They cannot measure retrieval accuracy, rejected candidates, time saved, audience response or superiority to another editor. A [third-party single-video trial](https://contenttoolslab.com/reviews/opusclip-review/) describes useful material with weak boundaries and missing context. Treat that as an additional failure case to test.

## Which features transfer

| Product documentation | FrameCook decision |
| --- | --- |
| [ClipAnything prompt manual](https://help.opus.pro/docs/article/clip-anything-prompt-manual) separates searching for an event from styling it. [Timeframe](https://help.opus.pro/docs/article/select-timeframe) scopes processing. | Separate evidence, output constraints and treatment. FrameCook's `focus` matches normalized transcript substrings. For visual intent use unfiltered scouting and [scene inspection](cli.md#inspect-and-plan). Use the optional scout range to scan only a chapter. |
| [OpusSearch](https://help.opus.pro/docs/article/opussearch) indexes a library and offers topic, speaker and mood search. | Defer a persistent index. First check whether the authorized recording contains the event at all. Do not assume that a person or emotion was identified by a motion score. |
| [Subject tracking](https://help.opus.pro/docs/article/subject-tracking) distinguishes following a speaker from selecting another subject. [Scene layouts](https://help.opus.pro/docs/article/apply-the-layouts) can change within a clip. | Use `speakers` for turn evidence, `track` for a selected object and source-timed shots for a change of attention. Return to a wider view if the interaction needs both subjects. |
| [Recipes](https://help.opus.pro/docs/article/how-to-use-recipes) combine processing choices with optional brand assets. [Brand vocabulary](https://help.opus.pro/docs/article/brand-vocabulary) reuses corrected terms. | Keep existing [looks](editing.md) separate from campaign profiles. Review names, units and branded spellings against the current brief. Use the optional [campaign vocabulary check](campaigns.md#campaign-vocabulary) for confirmed spellings. Avoid global replacements across clients. |
| [Timeline anchoring](https://help.opus.pro/docs/article/timeline-anchoring) keeps many elements with their footage, with exceptions for items such as voice-over. | Reuse source anchors for on-screen evidence and output anchors for independently timed material. After a reorder, use [spot](editorial-direction.md#spot-picture-and-sound) to check their relationship. |
| [Auto SFX](https://help.opus.pro/docs/article/auto-sfx) selects library sounds and lets the editor audition, move or delete them. [B-roll](https://www.opus.pro/ai-b-roll) can attach to a sentence. [Speech cleanup](https://help.opus.pro/docs/article/speech-cleanup) exposes proposed removals. | Reuse the local soundbank, quote anchors, authorized inserts and `tighten` proposals. Start playback before the intervention. Check the uncovered face, original sound or untrimmed pause before keeping the change. |
| [AI Producer](https://help.opus.pro/docs/article/ai-producer-overview) is a separate chat editing product with its own input limits, including a single presenter use case. | Do not attribute every feature or limit to ClipAnything. Preserve FrameCook's multi-person and dialogue-free paths. Keep rendering local and publication with the owner. |

## What the numbers support

OpusClip's [research page](https://www.opus.pro/research/how-to-make-viral-video) describes more than 13.5 million processed clips from January–March 2026. Its hook table ranks usage in a smaller set of 3,185,590 clips. The methods report seven-day platform performance for TikTok and YouTube and overall distributions elsewhere. Frequency in that sample does not establish the effect of a hook, a causal lift from captions or a rule for Facebook or Instagram.

OpusClip's [score comparison](https://www.opus.pro/blog/best-ai-tools-to-predict-video-virality) frames its score as useful for ordering candidates from a source. Keep FrameCook's comparison tied to a named viewer, evidence time, strongest alternative and reason for rejecting it. No conversion to expected views or forced quota.

## Fair comparison on an authorized source

1. Use identical footage, language, delivery requirements, publication destination and time budget. Record unavailable settings. Separate a free search from a directed request for a particular event. External upload requires permission.
2. Compare the first few independent candidates before styling. Hide tool names and scores. Check which contain the requested event, how many repeat an idea, what context is missing and which valid moments were overlooked against a human coverage pass.
3. Then give both workflows the same interval. Compare recognition on mute, spoken qualifications, continuity, first readable proof, reaction, music and required artwork. Log manual corrections and elapsed editing time separately. Disqualify invented evidence or a violated brief.
4. Report disagreements and unresolved checks. Keep a single exercise private. This is an editorial comparison with no performance feedback loop.
