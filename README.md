# MultiCam Assistant

MultiCam Assistant is a Pi SDK application for exploring 15 architectural assembly cases with 536 annotated events and 106 observation boards. Ask for an assembly reference in plain language, compare the space used by two cases, or inspect differences in action names and image-plane turning.

## Standalone workspace

Open the application to find design references or move directly to the space and action comparison workspaces. On an observation board, **Continue in assistant** brings the conversation and the current board into the standalone workspace.

The **Conversation memory** panel shows the current topic or board and the recorded turn count. The active Pi session carries context between turns. Chat history and archives are stored in the current browser. A new chat starts a separate session. If the server session expires, its saved transcript remains available in the browser and the assistant offers to start a new chat.

## Architecture

```mermaid
flowchart LR
    subgraph Base["1. Pi conversation and evidence tools"]
        UI["Standalone assistant and research page panels"]
        PI["Pi SDK · OpenAI gpt-5.5"]
        TOOLS["Space comparison, action turning, pair counts,<br/>board lookup, design references"]
        UI --> PI --> TOOLS
    end
    subgraph Domain["2. Domain guidance and context"]
        SKILLS["Space, turning, and design reference Skills"]
        CONTEXT["Current page and previous space metric"]
        EVIDENCE["Supported findings, missing conditions,<br/>and links to original records"]
    end
    subgraph Browser["3. Browser reliability and evaluation"]
        HISTORY["Local history and archives"]
        SYNC["Cross-tab synchronization and turn ordering"]
        EVAL["Frozen ablations, targeted regression,<br/>and held-out questions"]
        HISTORY --> SYNC
    end
    SKILLS --> PI
    CONTEXT --> PI
    TOOLS --> EVIDENCE --> UI
    UI --> HISTORY
    SKILLS --> EVAL
    CONTEXT --> EVAL
    EVIDENCE --> EVAL
```

- **Assembly space** uses the two cases selected on the page and can reuse the metric from the previous successful comparison. The resulting area describes recorded coverage. People counts, posture, and route length require their own evidence.
- **Names and turning** reads published cosine scores and image-plane angles. A recorded zero and a missing measurement have different meanings.
- **Design references** link to the matching action, board, or case interval. The visible response identifies conditions the record cannot establish, such as whether an assembly attempt was completed or whether a tool left a particular result. A search with no suitable record returns the scope and the requested conditions.

## Evaluation

| Comparison | Result |
| --- | --- |
| Frozen v1.2 single turns, all three Skills off vs. on | Both scored **10/17** on questions with two valid first responses. Including the one successful technical retry, both scored **11/18** on completeness and grounding and **10/15** on source selection. Both scored **6/6** on action turning. |
| Frozen v1.2 space follow-ups, continuation on vs. off | Both configurations had all three Skills on. First-response completion after a case change was **1/6** with continuation and **0/6** without it. |
| Targeted repairs on known questions | Design selected the correct first source on **5/5** evidence-bearing questions. The absent-source case returned no cards. Space follow-up completion rose from **1/6 to 6/6** on the same six prompts. |
| First held-out set | **3/4** complete on first run. **2/2** passed in a separate deployment recheck using the original questions. |
| Second held-out set | **1/2** complete on first run. Both questions passed their subsequent rechecks. |

The frozen study used 24 tasks, 48 independent conversations, and 60 scheduled visitor messages. The repair and holdout runs address specific failure modes. The long-dialogue compression results and the cross-tab checks are documented separately. [Evaluation report, scoring rubric, receipts and figures](eval/README.md)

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
