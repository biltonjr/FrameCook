# From campaign brief to private delivery

[Studio](../README.md) · [Commands](cli.md) · [Editing](editing.md) · [Agent workflow](handoff.md)

For campaign clipping, resolve the [publication destinations](../.agents/skills/framecook-editor/SKILL.md#destination) with the user first. Read the current brief, including visual examples, before choosing footage. Record the authorized source, exclusions, target platforms, aspect ratio, copy requirements and unresolved questions privately. Compare the visible pages of a revised PDF with extracted text. Hold anything with conflicting source permissions outside the submission shortlist. A profile is a saved checklist. It cannot verify a channel, read the current campaign, certify rights, or confirm approval.

## Campaigns and batch review

In Studio, **Batch** saves outstanding clip edits and opens a list with a player. Expand the campaign name to set the rules. Saving a profile creates a project revision. A matching mood suggests a track in the editor. Use the checkboxes to queue exports, or **Edit clip** to correct a single cut. Select a decision, enter notes and click **Save review** before leaving the panel. Each save adds the time this clip was selected with the tab visible. The summary shows the total for kept clips.

Use `npm run --silent fc -- profiles` to list the most recent private profile per name across current projects. Save a profile with `edit` under `campaign` or detach it with `null`. A project stores a copy. Editing it leaves other projects alone.

```json
{
  "version": 1,
  "campaign": {
    "name": "Interview",
    "briefDate": "2026-01-01",
    "minSeconds": 10,
    "maxSeconds": 60,
    "requireTitle": true,
    "requireCaptions": true,
    "requireLogo": false,
    "audio": "optional",
    "mood": "focus",
    "notes": "Review the opening in context."
  }
}
```

When `requireLogo` is enabled, set `logo` to a private overlay hash to require that exact asset. Verify the artwork visually. In **Fixed overlay**, declare its role. For example, set `overlayDeclaration` to `{"overlay":"<same hash as overlay>","role":"both"}` when the image supplies a title and logo. Choose `title` or `logo` for one role. A valid title declaration or visible timed hook satisfies `requireTitle`. A replacement invalidates the old declaration. Legacy undeclared artwork can satisfy a logo check, so always verify the actual image.

Timing bounds are inclusive. Audio rules (`optional`, `required` or `forbidden`) refer to added background music. A caption check establishes only that the style is enabled and a retained cue exists. It cannot prove that every spoken word has a caption.

### Campaign vocabulary

For a brief with verified names, add an optional list to the campaign snapshot via `edit`. For example, `"vocabulary": [{"term":"FrameCook","variants":["Frame Cook"]},{"term":"Río Azul","variants":["Rio Azul"]}]`. Use up to 32 terms with up to eight literal variants each. Keep each spelling unique across the campaign ignoring case. Case differences are detected automatically. Supply alternate accents explicitly.

If the entire scout focus matches a term or one of its variants, the search considers all declared forms as whole phrases. With this profile, `scout ID 8 "FrameCook"` can find “Frame Cook” without matching “SuperFrameCook”. Other queries retain normalized substring search.

`review` reports `vocabulary` suggestions by field, with the first output cue or element start in microseconds where applicable, observed spelling, preferred spelling and occurrence count. Review checks retained transcript cues individually, including replacement audio, the opening text and badge, callouts and saved publication fields. It cannot check names split across cues or text baked into images. Check the recording and brief before correcting anything. The delivery manifest carries outstanding suggestions. No transcript or approval changes automatically.

### Publication copy

The on-screen title, internal clip name and social post are separate. Set `post.title`, `post.description` and `post.hashtags` on the clip. Under `post.platforms`, override individual fields for `tiktok`, `reels` or `shorts`. Without explicit copy the clip title and visible hook provide a fallback draft. Keep the Shorts title within the editor's 100-character check.

Store optional rules under `campaign.postRules`. An existing profile keeps its original behavior until edited.

| Configured rule | Default                                                      | With `strictTitle: true`                                     |
| --------------- | ------------------------------------------------------------ | ------------------------------------------------------------ |
| `requireTitle`  | If enabled, require an explicit post title                   | Always require an explicit title                             |
| `titlePrefix`   | Start the title with this phrase                             | Same                                                         |
| `allowedVerbs`  | Match a listed phrase in the title after any required prefix | Start with the verb or place it immediately after the prefix |
| `source`        | Match in the title or description                            | Match in the title                                           |
| `finalMention`  | End the combined copy, allowing trailing hashtags            | End the title                                                |
| `hashtags`      | Find all required tags anywhere in the copy                  | Same                                                         |

For example, with prefix “Alex”, verb “explains”, source “Demo Show” and mention “@alex”, a strict title can read “Alex explains the shortcut on Demo Show @alex”. Moving the show and mention into the description would fail both checks.

Check the base text and every destination override. `npm run --silent fc -- post ID INDEX shorts` returns the tailored draft, including `campaignChecks`. Platform length warnings are separate. Editing only the copy keeps matching renders and decisions. Verify clickable mentions in the destination app.

### Publication outcomes

Use `npm run --silent fc -- outcomes ID` to list logged publication outcomes or `outcomes ID FILE` to record one manually. In **Batch → Outcomes**, log URL, campaign, optional creator, niche, tested variable, variant label and experiment ID, platform, version, date, 24 h / 72 h views, available retention, approval status and rejection reason. Campaign/MCP approval records stay separate from platform analytics entered manually from each social network, missing metrics stay explicitly `null`/missing, and summary medians require at least three records so a single post is never treated as causal proof.

Use `npm run --silent fc -- insights` (with optional `--niche`, `--platform`, `--creator`, `--campaign` or `--variable` filters) or the **Cross-project memory** tab in **Batch → Outcomes** to aggregate recorded outcomes across the local library. FrameCook connects each outcome to its saved revision snapshot, auto-detects single-variable A/B pairs via `diffVariants` without double-counting reposts, flags sparse samples (`< 3`) and surfaces supported patterns strictly as creative hypotheses (`HYPOTHESES_NOT_RULES`)—helpful memory without restricting creative exploration.

### Review and A/B comparison

Use `npm run --silent fc -- batch ID` to inspect flags, matching exports and decisions. Use `npm run --silent fc -- batch ID VERSION 0,2` to enqueue selected zero-based indices together.

In Studio's **Batch → Compare A/B** tab, compare two rendered revisions at a shared source timestamp. A timestamp cut from one version cannot align. **Match loudness** attenuates the louder preview when both measurements are available. Neither export changes. The comparator tracks callouts and the progress bar independently. Hook Lab rejects identical, inactive and multi-variable variants before saving or rendering the batch. Other review warnings allow draft renders. A matching export can be played across revisions if the edit, index and relevant cues still match. A review also requires the same campaign. Decisions and cumulative review seconds are stored locally against that combination. Nothing is published.

[Hook Lab](cli.md#hook-lab) appends variants to the same project. Compare one changed category at a time. A/B drafts of one passage count as alternatives when choosing what to publish.

## Finding moments and producing a draft

In **Batch → Find moments**, enter an optional phrase and click **Search**. Select a passage to play the source and read the lines on either side. Check the ranges to include, adjust the names and opening text and choose **Create project**. Automatic framing, zoom and immediate MP4 exports are optional. The source project remains intact. For agent-created selections, follow the CLI workflow below.

1. Check `npm run --silent fc -- reading ID`. For captioned sources complete the [whole-transcript review and synthesis](reading.md), inspect picture and sound, then apply the relevant audience guides. Reconsider each block for the confirmed destination. Shortlist from this evidence even when a scene never appears in search results.
2. Choose a search mode. Use `npm run --silent fc -- scout ID 10 "pricing"` to find a topic, optionally adding `--multimodal` for scene, motion and audio evidence. Use `npm run --silent fc -- scout ID --multimodal` without a topic for action, even with no transcript.
   For each proposal, optional `media.visualWindow` and `media.audioWindow` locate the earliest strongest overlapping sample in each channel. Their `start` and `end` are source microseconds. The full sample can cross a proposed boundary. Visual changes use half-second bins, audio uses one-second bins normalized within each scan block (up to 120 s). These are approximate search locations. A missing window means no retained sample. Check the lead-in, action and result in playback.
3. Inspect any window with `npm run --silent fc -- context ID 200 100` (start at cue 200 and return up to 100 cues). Indices stay absolute. Omitting both numbers returns the entire transcript.
4. Save a private plan and run `npm run --silent fc -- produce ID .framecook/plan.json`. The service creates a separate project from the specified source revision, reusing the immutable source via a local hard link. It copies the transcript and the saved campaign. A plan can supply a different campaign snapshot or set it to null.

```json
{
  "version": 1,
  "name": "Interview selections",
  "autoFrame": false,
  "autoZoom": true,
  "render": false,
  "clips": [
    {
      "start": 5000000,
      "end": 35000000,
      "title": "The first call",
      "hook": "What would you ask first?",
      "hookMotion": "rise",
      "post": {
        "title": "What to ask on a first call",
        "description": "A question to understand the customer.",
        "hashtags": "#Sales"
      }
    }
  ]
}
```

### Reading the results

The local search scores questions, examples, reversals and sentence ends. Check the closing payoff, context, overlapping clip indices and `rejectedDuplicates`. Marked words improve boundaries. Text heuristics can miss speakers, qualifications, ads and repeated ideas.

Multimodal analysis scans in two-minute blocks across the source. Check `coverage.videoUs` and `coverage.audioUs`. Without a topic, caption gaps of at least two seconds can produce action suggestions when media signals support them. These have `uncaptioned: true`, null cue indices and empty text. Check for missing speech and intentional pauses. Pass `allowUncaptioned: true` to `produce` only for reviewed ranges. Campaign caption warnings still apply.

The plan takes 1–20 edits in source microseconds. It rejects stale revisions, shared retained footage and duplicate normalized transcript text. Uncaptioned ranges require `allowUncaptioned: true`. The default dialogue search targets 16–48 seconds. Uncaptioned action uses windows up to 24 seconds by default. Campaign bounds can adjust the windows within a 60-second search ceiling. A manually provided plan may use other durations, which are checked against the campaign. The service defaults to two-word captions, centered framing and no music. A required saved logo is applied when available.

Enable `autoFrame` only with the optional local vision tools installed. It replaces horizontal framing and shots after analyzing the outer source span of each cut, up to 120 seconds. Review discarded sections that might influence framing. Check the returned `uncertain` indices for group shots or frames without faces. `autoZoom` adds at most one suggested beat per clip when none was provided. Set `render` to true to queue the entire selection at creation. All switches default to false. Review the new project in Studio or with `batch` before delivery.

## Private delivery

Edit **Clip settings → Post copy** and save. In **Batch**, use **Analyze MP4** to check a render. Click a quiet interval, black frame or unusual word duration to replay it with 300 ms of context. Check one or more rendered clips, choose **Prepare package**, then download the ZIP. You can also select all kept clips. The folder remains on disk after closing Studio. Reopen **Batch → Past deliveries** or run `npm run --silent fc -- deliver ID` to find previous packages by revision.

Use `npm run --silent fc -- deliver ID VERSION 0,2` for a selection of completed cuts. The service checks that every render matches, audits one video at a time and returns a private folder under `.framecook/deliveries`. It refuses stale versions and incomplete selections. Keep Studio running to download a ZIP from `/api/deliveries/DELIVERY_ID`. Downloads stream from the saved snapshot.

Each numbered folder includes the MP4, SRT, ASS, review sheet, `post.txt`, platform-tailored drafts (`post-tiktok.txt`, `post-reels.txt` and `post-shorts.txt`) and `source.txt`. The manifest records source marks, rendered revision, campaign checks, platform copy checks, word timing, media measurements and the saved review state. Times use microseconds unless a field specifies seconds. Private notes travel with the archive. Only share the intended media and reviewed copy with a publisher.

A delivery can include pending or flagged clips for review. Preparing a package never changes decisions or sends anything externally. Recheck [destination copy](#publication-copy) when preparing another delivery from an earlier render.
