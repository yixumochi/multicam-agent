# MultiCam Assistant

MultiCam Assistant is a Pi SDK application for exploring 15 architectural assembly cases with 536 annotated events and 106 observation boards. Ask for an assembly reference in plain language, compare the space used by two cases, or inspect differences in action names and image-plane turning.

## What you can do

| Workspace | Try asking | What you get |
| --- | --- | --- |
| [Design references](site/ask/index.html) | “Is there a board that shows a cassette being placed on a turntable?” | The recorded action and a link to the observation board. This example leads to V26 board 65. |
| [Assembly space](site/spatial/compare.html) | “Which of these cases uses more space during assembly?” | Recorded areas for the two selected cases. Switch one case and ask a follow-up to reuse the comparison metric. |
| [Names and turning](site/action-pair-summary/index.html) | “Which action in this pair turns farther?” | The selected pair’s name similarity and measured image-plane angle changes. |

After an observation-board question has an answer, **Continue in assistant** opens the standalone workspace with the current board and its conversation. Opening an evidence link, changing a comparison filter, and archiving a chat are browser actions. Sending a question starts an agent turn.

## Architecture

![Four swimlanes trace a question from the browser through the application and Pi session to the read-only evidence tools and back.](docs/assistant-runtime.svg)

### One visitor turn

1. The browser submits `POST /api/chat` with the message, page context, and an existing conversation ID when available. Page context names the selected board, comparison cases, or action pair. The visitor can therefore ask “What about these two?” without copying the case IDs. [Request handling](server.mjs)
2. The server validates the request, creates or resumes a Pi SDK session, and classifies the question using the current page and relevant prior context. With a matching Skill flag enabled, it adds the selected `/skill:` command before calling the SDK. The `before_agent_start` hook records whether the Skill expanded for this request. [Session and routing](server.mjs) · [Skill expansion trace](extensions/spatial-skill-trace.ts)
3. The SDK runs the conversation with OpenAI `gpt-5.5`. When the model requests a tool, the SDK invokes the registered handler and returns the result to the same conversation. The application defines the tool inputs and scope. [Tool extensions](extensions/) · [Pair-count tool](action-pair-tool.mjs)
4. The server returns the completed reply, tool results, and turn sequence. For design searches, the browser renders the tool’s factual conclusion and source links. For example, the tool can return a board showing an attempt to insert a joint and explicitly say whether the record establishes that it went all the way in. [Design lookup](design-reference-query.mjs) · [Evidence rendering](site/ask/design-references.js)

### Where Skills and tools fit

The three Skills give the model domain-specific instructions for space comparison, action wording and turning, and design references. The application opts into each Skill with its own flag. All five query tools remain available when the Skills are disabled, which makes the Skill comparison possible.

| Tool | Reads and returns |
| --- | --- |
| `compare_spatial_cases` | Reads two cases and returns recorded area metrics. These measurements support area comparisons. Claims about people counts, posture, or detours need separate evidence. |
| `get_action_pair_turning` | Reads the selected pair’s action names, cosine similarity, and image-plane angle changes. It preserves the distinction between a recorded zero and a missing angle. |
| `count_action_name_pairs` | Counts pairs that meet the selected case filter, scope, and similarity threshold. |
| `lookup_case_action` | Reads the case’s action timeline and, where supplied, resolves the selected board and event to its recorded intervals. |
| `find_design_references` | Looks up a design question in the catalogue. It returns evidence links, conditions the record supports, and conditions it cannot establish. |

### Conversation context and browser history

The `Conversation memory` panel shows the current topic or board and the recorded turn count. The Pi session keeps messages in server memory, along with the previous successful space metric, turning topic, or design search context. A new chat starts a separate SDK session.

The browser stores answered chats and their archive state locally. Tabs on the same origin synchronize through storage events and use Web Locks when available. They use the returned turn sequence to order replies. A saved transcript stays readable after the active server session expires, when the workspace offers to start a new chat. [Browser history store](site/ask/chat-history-store.js) · [Board handoff](site/ask/observation-continuation.js)

## Evaluation

| Comparison | Result |
| --- | --- |
| Frozen v1.2 single turns, all three Skills off vs. on | Both scored **10/17** on completeness and grounding for questions with two valid first responses. Including the successful technical retry, both scored **11/18** and selected the correct source on **10/15**. Both scored **6/6** on action turning. On design references, both selected the correct source on **1/5** and scored **0/6** on complete, grounded answers. |
| Frozen v1.2 space follow-ups, continuation on vs. off | Both configurations had all three Skills on. First-response completion after a case change was **1/6** with continuation and **0/6** without it. |
| Targeted repairs on known questions | Design selected the correct first source on **5/5** evidence-bearing questions. The absent-source case returned no cards. Space follow-up completion rose from **1/6 to 6/6** on the same six prompts. |
| First held-out set | **3/4** complete on first run. **2/2** passed in a separate deployment recheck using the original questions. |
| Second held-out set | **1/2** complete on first run. Both questions passed their subsequent rechecks. |

The frozen study covered 24 tasks across two comparisons. The Skill comparison scheduled 36 messages across two runs of the 18 single-turn tasks. A local credential-lock error prevented one first response, so the successful retry is reported separately. The continuation comparison scheduled 24 messages across two runs of six two-turn tasks. Together they cover 48 independent conversations and 60 scheduled visitor messages. The historical receipts preserve the original Chinese prompts and replies. The repair, holdout, compression, and cross-tab runs each test separate behaviors. [Evaluation report, scoring rubric, receipts and figures](eval/README.md)

## Run locally

Requires Node.js 22.19 or later. OpenAI credentials can come from the SDK's standard Pi user store or the `OPENAI_API_KEY` environment variable.

```sh
npm ci
npm test
ENABLE_SPATIAL_SKILL=1 ENABLE_ACTION_TURNING_SKILL=1 ENABLE_DESIGN_REFERENCE_SKILL=1 npm start
```

On PowerShell:

```powershell
npm ci
npm test
$env:ENABLE_SPATIAL_SKILL = '1'
$env:ENABLE_ACTION_TURNING_SKILL = '1'
$env:ENABLE_DESIGN_REFERENCE_SKILL = '1'
npm start
```

Open [MultiCam Assistant](http://127.0.0.1:8787/). The research home is at [`/index.html`](http://127.0.0.1:8787/index.html). The server defaults to port `8787`. Set `PORT` to run a comparison on a separate port. Set `SPATIAL_METRIC_CONTINUATION=0` to test the continuation toggle.

Observation board previews and representative action images are included. Each image matches its blob in the published research catalogue. Videos, board PDFs, and other large assets use their credited research locations. The local server forwards requests for known published assets that are absent from the package. Set `MULTICAM_SITE_ROOT` to a complete local site directory for a fully local asset source. [MultiCam Assembly research project](https://github.com/yixumochi/multicam-assembly)

## Repository layout

| Location | Contents |
| --- | --- |
| [`server.mjs`](server.mjs) | Pi SDK sessions, tool routing, and site hosting |
| [`extensions/`](extensions/) and [`skills/`](skills/) | Five base query tools and three optional domain Skills |
| [`site/`](site/) | Standalone assistant and supported research page panels |
| [`data/`](data/) | Case and evidence catalogue, with the upstream asset inventory |
| [`tests/`](tests/) and module tests | Query and spatial routing checks |
| [`eval/`](eval/) | Published evaluation protocol, redacted evidence, and figures |
