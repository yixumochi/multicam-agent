# MultiCam evaluation records

The exports preserve the scored prompts, visitor-visible replies, selected tool fields, and opened evidence. Chinese text in the receipts is quoted from the actual interactions. Website URLs beginning with `/` resolve from the root of the running MultiCam site. The portable exports preserve the original measurements. The historical source hashes apply to the implementation frozen for v1.2.

## v1.2 frozen ablation

The evaluation scheduled 24 tasks across 48 independent conversations and 60 visitor turns. The first 59 model answers were accompanied by one missing first response in arm A on S01, caused by a credential-lock permissions error. The same prompt was retried once, bringing the number of HTTP requests to 61. The primary analysis preserves the missing round. The sensitivity analysis includes the retry. All arms used the same underlying tools, evidence policies, `openai/gpt-5.5` model, and Pi SDK version `0.85.1`.

| Comparison | Change | First responses | Sensitivity analysis or breakdown |
| --- | --- | --- | --- |
| A vs. B, single turn | Toggle all three skills together. Continuation remains enabled in both arms. | Each arm scored 10/17 on complete, evidence-grounded answers for the tasks with both first responses. | With the S01 retry, each scored 11/18 overall and 10/15 on lead-source matches. Each scored 6/6 on rotation and 0/6 on design references. |
| B vs. C, two turns | Toggle spatial metric continuation. Both arms keep all three skills enabled. | Both arms established the correct first-turn metric 6/6 times. | After switching one case, arm B answered directly 1/6 times and arm C 0/6 times. |

The single-turn source denominator excludes three questions with no matching evidence. The two-turn evaluation requires keeping the established metric, querying the newly selected cases, and answering directly. The A/B comparison measures the combined skill switch. The B/C comparison measures continuation on the frozen implementation. The later repair used a separate test run.

- [Frozen questions](frozen-v1.2/questions.json), [scoring rubric](frozen-v1.2/answers.json), and [configuration](frozen-v1.2/config.json)
- [Aggregate results](frozen-v1.2/summary.json), [per-turn scores](frozen-v1.2/scores.json), and [browser receipts](frozen-v1.2/receipts.json)
- [Skill ablation chart](figures/skill-comparison.svg) and [case-switching chart](figures/continuation-comparison.svg)

## Targeted repairs and holdouts

Each holdout set fixed its questions and acceptable evidence before testing. First results and later checks of known prompts are reported separately. The repair checks and holdout comparisons all kept the three skills and metric continuation enabled.

| Scope | Before repair or on first run | Targeted regression or follow-up |
| --- | --- | --- |
| D13–D18 and S04–S05 | On frozen v1.2, D13–D18 scored 0/6 on complete answers. | Eight original prompts passed targeted checks. D13–D17 matched the lead source 5/5 times. D18 returned no recommendation cards and subsequently named the missing conditions in the deployed reply. |
| Case-switching follow-ups M01–M06 | The continuation-on arm answered directly 1/6 times on frozen v1.2. | After repair, all six follow-ups queried the newly selected cases and answered directly. M06 also explained that area alone does not establish that a worker took a detour. |
| First holdout, three design questions and one two-turn spatial question | 3/4 on the first run, with 2/3 on design and 1/1 on spatial continuation. | Two deployment checks passed. F-D02 first found V24 board 22 but omitted whether the evidence supported constant speed. The follow-up clarified the limit. |
| Second holdout, two evidence-boundary questions | 1/2 on the first run. The waterproofing prompt opened the relevant board but omitted the missing condition. | Both prompts passed targeted follow-ups. The records retain the initial waterproofing failure and an intermediate follow-up that recommended an unrelated nailing action for the metal-detector question. |

D17 asks for an attempted joint insertion. The repaired response links to V30 board 17, which supports an attempt and leaves full insertion depth unconfirmed. D14 links to the V11 record of an access-scaffold move and a verifiable interval. The product reply now adds that the indexed record cannot establish that it happened while assembling the grid frame. D18 and the metal-detector follow-up identify the requested conditions and show no recommendation cards. Eleven historical inputs were replayed through the repaired search tool, and the existing design-retrieval checks passed.

[Holdout questions and expected evidence](holdout-questions.json) · [Targeted checks, first runs, and follow-up receipts](retest-receipts.json)

## Eight-turn context compression

In a separate experiment, the test arm lowered the automatic-compression threshold to 6,000 tokens. It included the cost of the summary call. The eight-turn conversation did not reach the product's default threshold.

| Metric | Compression off | Compression on at the lowered threshold |
| --- | ---: | ---: |
| Key questions answered | 4/4 | 4/4 |
| Recall-round context tokens | 6,646 | 4,061 |
| Noncached input tokens | 12,853 | 18,130 |
| Cache-read tokens | 58,368 | 44,032 |
| Output tokens | 935 | 1,978 |
| Total SDK tokens, including cache reads | 72,156 | 64,140 |
| End-to-end time | 25.4 seconds | 42.1 seconds |

Recall context shrank by about 39%. Noncached input and latency increased. Computing financial cost requires the price for each token category. Conversations longer than the default threshold remain untested. [Context compression chart](figures/context-compression.svg)

## Browser reliability

In one browser, the standalone assistant uses Web Locks to coordinate local-history writes when supported and listens to `storage` events for view updates. The history sorts records with a `turnSequence` by the server-provided sequence and deduplicates copies by `requestId`. Controlled Edge checks covered six scenarios across design and observation chat, with eight explicit POST submissions and no extra submissions on opening, refreshing, or synchronizing tabs.

In the CDP test, the browser received response 2 after response 3. Both tabs and a reload restored 1, 2, 3. A separate real-model observation check returned sequences 1 and 2 in the same Pi session and called `lookup_case_action` on both turns. Controlled expiry checks preserved both the returned question and the unsent draft. The earlier engineering handoff recorded 19 passing Node tests. The checkout's tests can be run separately. [Browser acceptance excerpts](browser-acceptance.json)
