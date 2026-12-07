# MultiCam Agent

## 1. Project overview

**Ask MultiCam** is an embedded research agent for exploring how people and machines assemble timber. It uses the MultiCam archive of 15 architectural assembly cases, 536 annotated events, and 106 observation boards. A visitor can ask about the board or comparison already on screen, or describe a design problem in the standalone workspace and follow the answer back to its source.

![The standalone MultiCam workspace showing a question about placing a cassette on a turntable, the V26 evidence card, and links to observation boards 65 and 66.](docs/workspace.png)

*A recorded example from the standalone workspace. The visitor asks in everyday language, then opens the original observation board from the answer.*

### Quick Start

[Run the agent locally](#6-run-locally) · [Try a visitor question](#2-questions-and-evidence) · [See how it works](#3-how-one-question-reaches-the-evidence) · [Browse the public research website](https://yixumochi.github.io/multicam-assembly/)

## 2. Questions and evidence

| Where to start | Try asking | What to look for |
| --- | --- | --- |
| **Design references** | “Is there a board that shows a cassette being placed on a turntable?” | See the recorded action and open the original source. The recorded example found [V26 board 65](https://yixumochi.github.io/multicam-assembly/observation/index.html#V26/65). |
| **Observation boards** | “What holds the timber steady here?” | On [V29 board 19](https://yixumochi.github.io/multicam-assembly/observation/index.html#V29/19), the record shows a gripper holding the timber and a hand steadying it while someone uses a power tool. The related [board 17](https://yixumochi.github.io/multicam-assembly/observation/index.html#V29/17) records the tool action. |
| **Assembly space** | “Where did people use more space?” Then swap one case and ask “What about these two?” | The agent compares recorded area in square metres. It can carry the last comparison metric forward and use the two cases now on screen. |
| **Action names and turning** | Select an action pair, then ask “Which one turned farther?” | The answer can compare the two image-plane angle changes and cite the separate name similarity score. |

Open **Ask MultiCam** on an observation board, space comparison, or action-pair page. After asking about an observation board, use **Continue in assistant** to open the same chat in the standalone workspace with its source attached.

Each answer is anchored in the indexed records. For instance, a board titled “Attempt joint insertion” supports an attempt. Insertion depth needs separate evidence. A search with no supported match explains what the records are missing.

## 3. How one question reaches the evidence

![Four swimlanes trace a visitor question through the browser, application, Pi runtime, and read-only evidence tools.](docs/assistant-runtime.svg)

1. The browser sends the message, the current page selection, and an existing conversation ID when available. Clicking a source link or changing a case selector stays in the browser until the visitor sends a question.
2. The server creates or resumes a Pi SDK session. It classifies the question and can select a domain Skill for space comparison, action names and turning, or design references. The SDK expands the selected Skill. The `before_agent_start` hook records the expansion.
3. Pi uses OpenAI `gpt-5.5` and can call the application’s read-only query tools. The tool results record measurements, source links, and missing conditions. The server sends the answer and structured tool results back to the browser.

[Server and routing](server.mjs) · [Skill expansion trace](extensions/spatial-skill-trace.ts) · [Domain Skills](skills/)

| Evidence tool | What it reads |
| --- | --- |
| `compare_spatial_cases` | Area measurements for two selected cases |
| `get_action_pair_turning` | Action names, name similarity, and image-plane turning |
| `count_action_name_pairs` | Pair counts under the selected case, scope, and similarity threshold |
| `lookup_case_action` | Case timeline annotations, board titles, and matching event records |
| `find_design_references` | Relevant cases and boards, with the conditions the records can support |

### Conversation context and history

The live Pi session keeps recent messages and the last successful comparison or search context in server memory. The workspace shows the topic or board and the recorded turn count in **Conversation memory**. Answered chats and archives are saved in the browser, where tabs on the same origin synchronize them. After a server session expires, the saved transcript is still readable and the workspace offers a new chat. [Chat history store](site/ask/chat-history-store.js) · [Board handoff](site/ask/observation-continuation.js)

## 4. What the evaluation found

| Run | Result |
| --- | --- |
| Frozen v1.2 single turns, all three Skills off vs. on | Both arms scored **10/17** on complete, grounded first responses and **11/18** with one technical retry. Both scored **6/6** on action turning. On design references, both found the correct lead source on **1/5** and gave **0/6** complete, grounded answers. |
| Frozen space follow-ups, continuation on vs. off | With all three Skills enabled, the first answer after switching a case passed **1/6** with continuation and **0/6** without it. |
| Targeted repairs on known questions | Design references selected the correct lead source on **5/5** evidence-bearing prompts. The absent-source case returned zero cards. Space follow-up completion reached **6/6** on the same six prompts. |
| First held-out set | **3/4** complete on the first run. Two later deployment checks passed on the original prompts. |
| Second held-out set | **1/2** complete on the first run. Both prompts passed later rechecks. |

The frozen study used 24 tasks across 48 independent conversations and 60 scheduled visitor messages. These were 36 messages for the single-turn Skill comparison and 24 for the dual-turn continuation comparison. A credential-lock permissions error prevented the arm A response to `S01`, so the table reports the technical retry separately. The evaluation includes the frozen questions, scoring rubric, historical receipts in Chinese, and separate results for repairs, holdouts, and context compression. [Evaluation materials](eval/README.md)

## 5. Repository layout

| Location | Contents |
| --- | --- |
| [`site/`](site/) | Standalone workspace, embedded panels, and reference pages |
| [`server.mjs`](server.mjs) | Pi sessions, routing, and the local web server |
| [`extensions/`](extensions/) and [`skills/`](skills/) | Evidence tools and optional domain Skills |
| [`data/`](data/) | Case catalogue, evidence index, and published asset inventory |
| [`tests/`](tests/) and [`eval/`](eval/) | Regression checks and recorded evaluation material |

## 6. Run locally

Use Node.js 22.19 or later. Set `OPENAI_API_KEY` or sign in through Pi’s standard user store. The commands below enable the three domain Skills for a local run.

```sh
git clone https://github.com/yixumochi/multicam-agent.git
cd multicam-agent
npm ci
npm test
ENABLE_SPATIAL_SKILL=1 ENABLE_ACTION_TURNING_SKILL=1 ENABLE_DESIGN_REFERENCE_SKILL=1 npm start
```

On PowerShell, run the same clone, install, and test commands, then start the server as follows.

```powershell
$env:ENABLE_SPATIAL_SKILL = '1'
$env:ENABLE_ACTION_TURNING_SKILL = '1'
$env:ENABLE_DESIGN_REFERENCE_SKILL = '1'
npm start
```

[Open the local workspace](http://127.0.0.1:8787/) · [Open the local research home](http://127.0.0.1:8787/index.html) · [Start on V29 board 19](http://127.0.0.1:8787/observation/index.html#V29/19)

Set `PORT` to run a second instance. Set `SPATIAL_METRIC_CONTINUATION=0` to test the continuation switch. Observation board previews and representative action images are included. The server forwards requests for additional published videos, board PDFs, and large assets to their credited research locations. Set `MULTICAM_SITE_ROOT` to a complete local archive to serve those assets locally.

The public MultiCam research site hosts the catalogue and source material. The agent’s interactive endpoints run with the local Node.js service. [MultiCam Assembly](https://github.com/yixumochi/multicam-assembly) · [Research reproduction code](https://github.com/yixumochi/multicam-reproduce)
