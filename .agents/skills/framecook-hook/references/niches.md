# Niche hook playbooks for clipping

Load only the section matching the current campaign or creator. Every pattern below is a truthful clipping hypothesis to adapt to actual footage—never fabricate claims, drop caveats or rewrite what the speaker actually proved.

## 1. Gaming and streamers

- **Viewer mindset:** Fast visual scanning, competitive stakes, disbelief and insider mechanics.
- **Visual and cut move:** Prefer a *peak-first* teaser (0.5–1.5s of the scream, 1 HP clutch, fail or glitch) with a sharp transition back to the 2–4s setup, or enter directly mid-fight. Never start on menus, loading screens or *"hey chat"*.
- **Badge + headline patterns:**
  - State badge (`1 HP · 1v4`, `RANKED 3 AM`, `FINAL CIRCLE`) + disbelief or contrast headline (*"How did he miss this?"*, *"He thought it was over..."*).
  - Mechanic/discovery badge (`BUGGED?`, `PATCH TEST`) + concrete condition (*"Why pros stopped picking this weapon"*—only if the clip proves why).
- **Exit rule:** Cut cleanly right after the clutch, laugh or reaction peak lands.
- **Truthfulness guardrail:** Do not label custom lobbies, staged matches or clips from old patches as current ranked play.

## 2. Vlogs, travel and storytime

- **Viewer mindset:** Voyeurism, physical stakes, odd discoveries and narrative closure.
- **Visual and cut move:** Start *in media res* at the physical obstacle, strange object or moment of tension. Show the environment clearly on Frame 0 so muted viewers immediately sense the setting.
- **Badge + headline patterns:**
  - Place/stakes badge (`TIBET · 4,600M`, `DAY 12`, `TYPHOON WARNING`) + open mystery (*"Why a lighter stops working here?"*, *"10 minutes after ignoring the warning..."*).
  - Avoid spoiling the physical explanation or ending in the card.
- **Exit rule:** End right when the demonstration completes or the story twist lands, before travel wrap-up chatter.
- **Truthfulness guardrail:** Keep real altitudes, prices, distances and safety conditions accurate; never imply arrest, injury or danger the footage does not show.

## 3. Podcasts and interviews

- **Viewer mindset:** Contrarian insight, candid confessions, social friction and status/authority contrast.
- **Visual and cut move:** Skip long host intros and multi-clause questions (keep the host question only if under ~2s and essential for referent clarity). Open on the guest's sharp claim, pushback or visible emotional reaction.
- **Badge + headline patterns:**
  - Topic/role badge (`EX-FOUNDER`, `UNPOPULAR TAKE`, `HIRING MISTAKE`) + tension or decision frame (*"Why he rejects top resumes"*, *"The clause most freelancers miss"*).
  - When the guest opens with the answer directly, put the missing decision or objection in the card.
- **Exit rule:** Keep any condition, exception or price/scope limit that qualifies the advice, then exit before the host paraphrases the same point.
- **Truthfulness guardrail:** Never attribute the host's words to the guest or remove a qualifier (*"in B2B"*, *"sometimes"*, *"only when..."*) to make a claim sound absolute.

## 4. Education, science and tutorials

- **Viewer mindset:** Fast utility, myth-busting and visual proof before theory.
- **Visual and cut move:** Lead with the visible failure, surprising result or before/after demonstration within the first 2 seconds instead of a title lecture.
- **Badge + headline patterns:**
  - Proof/contrast badge (`$5 VS $200`, `30-SEC FIX`, `LAB TEST`) + clear problem/myth hook (*"Stop doing this before exporting"*, *"Why the faster method fails"*).
  - Anchor on one specific mechanism or mistake rather than a broad syllabus title.
- **Exit rule:** Cut right after the verifiable result or actionable takeaway.
- **Truthfulness guardrail:** Preserve scope, edge cases, units and safety disclaimers; do not turn a single demonstration into a universal scientific claim.

## 5. Finance, business and trading

- **Viewer mindset:** Loss aversion, concrete math, real trade-offs and skepticism of hype.
- **Visual and cut move:** Open directly on the specific number, mistake or decision fork—never motivational throat-clearing. Pair key numbers with compact visual callouts only when they clarify the spoken math.
- **Badge + headline patterns:**
  - Stakes/metric badge (`$10K MISTAKE`, `1% RULE`, `CASH FLOW`) + concrete scenario (*"The fee eating half your margin"*, *"Why profitable shops still run out of cash"*).
- **Exit rule:** Keep every risk caveat, timeframe or tax/jurisdiction condition that changes the math, then exit cleanly.
- **Truthfulness guardrail:** Never fabricate returns, promise income, omit disclaimers or present personal anecdotes as financial advice.

## 6. Reactions and comedy

- **Viewer mindset:** Anticipation of the punchline, shared disbelief and timing.
- **Visual and cut move:** Show ~1s of the triggering clip, object or setup line so the viewer sees what the reaction is about before the laugh or meltdown hits.
- **Badge + headline patterns:**
  - Context badge (`WAIT FOR HIS FACE`, `LIVE REACTION`, `BAD IDEA`) used sparingly—never telegraph the joke itself.
  - Short contrast framing (*"He really tried to defend this"*, *"Read the sign twice"*).
- **Exit rule:** Protect the comedic beat/pause right before the punchline, then cut immediately on the laugh peak before awkward aftermath kills the replay.
- **Truthfulness guardrail:** Keep source attribution intact and never present obvious satire, skits or edited parodies as real breaking events.

## Platform packaging nuances (hypotheses to test in `post` and `outcomes`)

- **TikTok:** Prioritize immediate Frame 0 legibility on mute, zero dead air and clean payoff exits that encourage completion and rewatches.
- **Instagram Reels:** Favor relatable, shareable framing (*"send this to..."*-worthy tension without begging for shares) and a clean opening frame that reads well as a grid/preview cover.
- **YouTube Shorts:** Keep the premise readable in one glance at the top safe band, avoid trailing outros that trigger final-second drop-offs, and keep the separate publication `post` title concise and non-redundant with the on-screen card.
