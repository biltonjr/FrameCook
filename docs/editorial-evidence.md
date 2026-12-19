# Editorial evidence for FrameCook

Use this reference to resolve a choice or check its basis. For routine work start with the [editor](../.agents/skills/framecook-editor/SKILL.md) and [story review](editorial-direction.md#review-the-story). The examples below are editorial hypotheses. An observation is something a reviewer can locate in the source. A hypothesis explains why that detail might matter to a particular viewer.

## Architecture and skill audit

| Area inspected | Failure mode | Change and remaining judgment |
| --- | --- | --- |
| [Discovery](../src/moments.ts) and Scout | Text matches, motion and audio peaks favor detectable events. The quiet choice before the peak can carry the story. | Scout compares a quieter alternative for the same audience. The agent checks what happened and who acted. Keep the heuristic as a search tool. |
| Editor, Hook and [art direction](../.agents/skills/framecook-director/references/art-direction.md) | Niche advice arrived after selection and conflated viewer motivation with templates. Fixed timing and mystery rules competed with proof-first openings. | [Choose a viewer](../.agents/skills/framecook-audience/SKILL.md) after coverage and before selection. Compare an experience, a prediction or a mechanism. Keep styling downstream. |
| [Direction](../src/direction.ts), Storyteller and Critic | Valid quote anchors can coexist with early text, replaced speech or missing visual evidence. The full review repeats large amounts of technical detail. | Reuse intent, reasons and rejection check. [Story](../src/review.ts) projects one compact comparison. [Beat warnings](../src/editorial.ts) also drive preview sampling. A human or agent still checks meaning in playback. |
| Director, Motion and Sound Designer | A cut on a face can lose the cause. A flourish can imply a result before it happens. | Trace attention across the edit. Keep animation for relationships the image cannot show. Reuse the existing comparison at matched voice volume and verify the recorded cause. |
| [Copy](../src/post.ts), [schema](../src/server/store.ts) and delivery | Three saved keys cannot separate four editorial contexts. A copy check says little about authorship. | Use four on-demand guides. Keep Facebook notes apart from the Instagram override. No change to saved revisions, export or publication. |

The agent makes the editorial decision. The local service resolves anchors and renders snapshots. No background model, engagement score or past performance is needed. Preserve an empty shortlist when the evidence cannot support a satisfying cut.

For a comparison with a commercial clipping workflow, see the [OpusClip audit and four demo inspections](opusclip.md).

## What platforms disclose

These are public descriptions of selected signals and product changes. They do not specify a reproducible ranking function. Separate permission, recommendation eligibility, personalization and monetization. Recheck the linked disclosures when a policy decision depends on them.

| Destination | Public evidence | Decision to test |
| --- | --- | --- |
| [Shorts](../.agents/skills/framecook-shorts/SKILL.md) | [YouTube](https://support.google.com/youtube/answer/11914225?co=YOUTUBE._YTVideoType%3Dshorts) describes selection, continued viewing and satisfaction separately. [Starts and replays](https://support.google.com/youtube/thread/333869549?hl=en) can count as views without a minimum duration. | Does the first picture work without the search title? Does the final explanation justify choosing to watch? Never infer retention from a public count. |
| [TikTok](../.agents/skills/framecook-tiktok/SKILL.md) | [TikTok](https://support.tiktok.com/en/using-tiktok/exploring-videos/how-tiktok-recommends-content) distinguishes interactions on For You from query relevance in search. | Keep the cause of the action for discovery. For search verify that the exact claimed procedure is shown. |
| [Instagram Reels](../.agents/skills/framecook-instagram-reels/SKILL.md) | [Originality and discovery](https://about.fb.com/ltam/news/2024/05/ayudando-a-los-creadores-a-encontrar-nuevas-audiencias/) and [Friends](https://about.fb.com/news/2025/08/new-instagram-features-help-you-connect/) describe different paths to viewers. | Does a non-follower understand the situation? Would a friend have a particular reason to send it? Check for an existing original independently. |
| [Facebook Reels](../.agents/skills/framecook-facebook-reels/SKILL.md) | Meta describes [interest and freshness](https://about.fb.com/news/2025/10/finding-sharing-reels-facebook-just-got-easier-more-fun/) and [how it treats repackaging](https://about.fb.com/news/2026/03/rewarding-original-creators-on-facebook/). | Identify who produced the work. Locate any substantive new contribution. Retain the time and place needed for a fair reading beyond the Page. |

## Psychology and attention

Read across one row. The last column is a way to challenge the proposed edit before export. None of these studies supplies an optimal cut frequency, watch-time target or universal viewer profile.

| Evidence and scope | Editing hypothesis | Countercheck |
| --- | --- | --- |
| [Kang et al.](https://authors.library.caltech.edu/records/9f1n0-x0z52) found greater willingness to spend scarce time or tokens on more intriguing trivia answers and better later recall of surprising answers. | Give the viewer enough context to form a guess. An unfamiliar instrument needs a visible task before its strange reading matters. | Pause before the reading. If only an expert can tell what is at stake, show a normal reading first or explicitly target experts. |
| [Bezdek et al.](https://doi.org/10.1016/j.neuroscience.2015.06.055) observed reduced peripheral processing during increasing suspense in film excerpts. | Establish the decisive edge detail before the collision or keep it close to the ongoing action. | Hide the pointer. If the information still requires reading a corner while tracking fast action, change the preceding shot. |
| [Magliano and Zacks](https://pubmed.ncbi.nlm.nih.gov/21972849/) found action discontinuities particularly salient in viewers' event segmentation. | Carry the same action across changes of scale. A hand reaching in one shot should find its object in the next. | If a join implies that two different attempts were one, keep chronology or signal the change. |
| [Spoiler experiments](https://pubmed.ncbi.nlm.nih.gov/30115003/) reported differing enjoyment effects for television episodes and short stories. Neither medium establishes a rule for feeds. | Reveal the result when the method is a second reward. Delay a punchline when the false expectation carries the joke. | Show the last frame first. If there is still a specific reason to watch, test that opening. Otherwise protect the reveal. |
| [Berger and Milkman](https://doi.org/10.1509/jmr.10.0353) studied sharing of news articles and experimentally examined activation. High-arousal emotions can encourage transmission. | Preserve the cause of awe or relief, such as scale or a hard-won attempt. | Remove the added score. If the event no longer supports the implied danger, drop that framing. Quiet connection is also a valid aim. |
| [Barasch and Berger](https://doi.org/10.1509/jmr.13.0238) found differences between communicating to one person and to many across six studies. Recipient usefulness mattered more in one-to-one sharing. | For a private send, keep the detail that solves a friend's problem. A public reaction may instead express a position or identity. | Finish “I sent this to ___ because ___.” If the only reason is a request to share, remove the request. |
| [Kalyuga](https://www.cambridge.org/core/books/abs/cambridge-handbook-of-multimedia-learning/expertise-reversal-principle-in-multimedia-learning/F6793786D8F79519A22E967FC2563839) reviews how instructional support can become redundant with expertise. | Test a label for newcomers against a version that retains specialist detail for peers. | If the label merely repeats a legible control and obscures the hand, remove it. Transfer beyond learning tasks is uncertain. |
| [Zannettou et al.](https://arxiv.org/abs/2301.04945) examined 9.2 million recommendations from 347 TikTok donors. Daily use and their completion measure behaved differently. Likes also differed with following status. | Test a stranger's reading separately from a fan's. | This observational sample cannot isolate the effect of an edit. Completion cannot tell us whether a viewer felt rewarded. |

## Craft in the edit room

- [Walter Murch's rule of six](https://bpb-us-w2.wpmucdn.com/portfolio.newschool.edu/dist/2/14941/files/2017/06/Murch-Walter-in-the-blink-of-an-eye-RULEofSIX-1tly3uz.pdf) is a professional ordering of priorities. Compare the emotional effect and story clarity before polishing continuity. Trace the last point of attention into the new frame. A technically smooth move that leaves the critical face too early can lose the scene.
- [J and L cuts](https://www.adobe.com/uk/creativecloud/video/discover/j-cut-and-l-cut.html) separate picture and sound changes. Try an actual line continuing over a contemporaneous reaction. With `sourceAudio`, check the intended spoken clock, the displaced audio and the return to sync. Reject manufactured agreement.
- [Jenny Hoyos and Todd Sherman](https://blog.youtube/creator-and-artist-stories/youtube-shorts-deep-dive/) discuss both small stories and short moments. Treat the advice on immediate hooks as practitioner experience. Try entering on a meaningful sound or recognizable pattern when a question card would flatten the performance.

### Timing picture and sound

**Experimental evidence.** In [Ansani et al. (2020)](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2020.02242/full), changing the music under an ambiguous film scene changed judgments about the character and expectations about the scene. This supports testing whether music introduces a reading the recording cannot support. It establishes no universal genre choice, ideal cue length or ranking benefit.

**Professional practice.** These are transferable decisions with different production constraints.

- The [film editors' roundtable](https://blog.frame.io/2022/03/29/oscars-2022-best-editing-roundtable/) discusses cutting dialogue around reactions. Compare staying with the listener through the last word against following the speaker. Documentary clips need evidence that the reaction belongs to that exchange.
- [Berklee's scoring handbook](https://assets.online.berklee.edu/handbooks/berklee_online_music_for_film_TV_and_games_handbook.pdf#page=73) treats starts, stops and emphasis as decisions to make against the scene. [Paul Machliss on Baby Driver](https://blog.frame.io/2017/07/31/baby-driver-workflow/) illustrates the exceptional case where music was known during production. For existing footage, test whether a musical grid would displace the real event.
- [Berklee on Foley](https://online.berklee.edu/careers-in-music/roles/foley-artist) describes listing needed sounds before performing to picture. [The sound team on A Quiet Place](https://www.asoundeffect.com/a-quiet-place-sound/) describes changes of listening perspective. A factual clip can foreground a recorded cue by withdrawing an added layer. Fabricated evidence invalidates the comparison.
- [Adobe's shot matching workflow](https://helpx.adobe.com/uk/premiere/desktop/correct-color/add-color-effects/match-color-between-shots.html) compares a reference frame with the incoming shot. Use that comparison for inserts, light and graphic contrast. FrameCook does not perform Premiere color matching.

**Public skill references.** Reviewed for design patterns only. FrameCook uses original instructions and its own timing functions. No third-party prompts, code, media or dependencies were imported.

| Author and reference | Repository license at review | Decision tested here |
| --- | --- | --- |
| Calesthio, [Sound Design and Foley](https://skills.sh/calesthio/generative-media-skills/sound-design-foley) | [MIT](https://github.com/calesthio/generative-media-skills/blob/main/LICENSE) | Mark sync points and listening perspective before searching the library. |
| whaleyxbt, [Claude Motion sound design](https://github.com/whaleyxbt/claude-motion/tree/main/.claude/skills/sound-design) | [MIT](https://github.com/whaleyxbt/claude-motion/blob/main/LICENSE) | Derive sound timing from the actual edit. |
| guia-matthieu, [Clawfu film sound](https://github.com/guia-matthieu/clawfu-skills/tree/main/skills/audio/sound-design-film) | [MIT](https://github.com/guia-matthieu/clawfu-skills/blob/main/LICENSE) | Change foreground priority as the scene turns. |
| HeyGen, [HyperFrames music-to-video](https://skills.sh/heygen-com/hyperframes/music-to-video) | [Apache-2.0](https://github.com/heygen-com/hyperframes/blob/main/LICENSE) | Check a musical phrase against an action when music leads. |

## Four public cases

The first three observations use sampled frames from the linked Guardian edits. Times are approximate on those copies. Sampling supports visual observations only. The fourth case uses reporting. These selected successes have no matched controls. News coverage, creator reach, music and distribution are competing explanations. No media is bundled or cleared for reuse.

### An interruption at the edge

**Observed.** In the [BBC interview carried by the Guardian](https://www.theguardian.com/commentisfree/2017/mar/13/nanny-bbc-interview-robert-kelly-small-children), a child appears at frame right around 3 s. The studio view briefly reduces the interview to a screen. By about 19 s an adult enters behind the guest. Around 36–38 s a hand reaches back to close the door. The article documents the clip's circulation and mistaken identity assumptions.

**Try.** The viewer can notice the interruption while the guest maintains the interview. Compare a centered portrait with `fit` through the entrance and final reach. A face-only crop can discard both the setup and the last joke. Keep the two planes readable. Avoid assigning a role to the adult from appearance.

### A change in group size

**Observed.** [New Zealand Police reported](https://www.police.govt.nz/news/featured/hip-hop-cops-take-world) over 40,000 shares within a day on Facebook. In the [Guardian cut](https://www.theguardian.com/world/video/2016/may/04/new-zealand-police-use-running-man-to-attract-new-recruits-video) the car establishes the setting, officers move forward around 7–11 s, more dancers fill the frame around 15–23 s, then one remains prominent around 25–35 s.

**Try.** Preserve the contrast between an official setting and a collective performance. A dancer might value unobstructed feet and the handoff to a solo. A newcomer might need the car and uniforms first. Starting on the largest group removes the escalation. This predates Facebook Reels and cannot validate current ranking.

### When a replay changes the apparent facts

**Observed.** In the [viral water-break excerpt](https://www.theguardian.com/world/video/2013/feb/16/marco-rubios-water-break-video), the speaker reaches sideways around 27 s, drinks around 28–29 s and returns to center. The edit repeats the sequence from roughly 34 s, with further repetitions visible around 40 s.

**Try.** Preserve enough formal delivery for the lateral reach to break a pattern. A tight tracking crop can neutralize the contrast. A replay may help a comedy cut if clearly identified. For a factual excerpt show the event once so the viewer cannot mistake repetitions for multiple incidents.

### A mood instead of a puzzle

**Reported.** [TikTok's US roundup](https://newsroom.tiktok.com/the-year-on-tiktok-top-100/?lang=en) identifies [Nathan Apodaca's clip](https://www.tiktok.com/@420doggface208/video/6876424179084709126). [TikTok's account](https://newsroom.tiktok.com/doggface-gives-the-world-a-smile-with-juice-a-skateboard-and-all-the-vibes?lang=en) and [the Guardian interview](https://www.theguardian.com/lifeandstyle/2020/oct/23/im-just-coasting-viral-sensation-doggface-on-the-video-that-gave-2020-some-joy) describe the ride, drink, music and imitations. The breakdown of his car is context from reporting. The video stream was unavailable for direct inspection.

**Try.** When the reward is joining a mood, compare an uninterrupted glide to an explanatory card that recasts it as adversity. Keep a gesture someone could recognize or imitate. Check the actual music clearance and avoid implying that the backstory was shown.
