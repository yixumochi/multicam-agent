---
name: multicam-design-references
description: >-
  Find recorded assembly references in MultiCam for a visitor's component, connection,
  or installation problem. Search directly when the requested detail is already clear.
triggers:
  - A description of a component, joint, or installation problem
  - Are there any human-led examples?
  - New question followed by a different method
non_triggers:
  - A greeting or opening the page
  - Changing the selected view without a question
  - Comparing a spatial coverage metric
  - Asking about the count or turning of action pairs
version: "1.1"
paradigm: operator
disable-model-invocation: true
---

# Find design references

1. Use `find_design_references` when the visitor describes an action, component, connection, or installation constraint. A bare request for a timber joint calls for one clarification about the joint's shape or how to hold the timber steady. A request for a particular method, section, or dimension is specific enough to search.
2. Send the visitor's original sentence as `query`, with separate English `aspects` for each condition. Choose precise words for the requested action, object, and location. Keep outcomes and measurements separate. For example, use `machine`, `mill`, or `cut` together with `end` for timber end machining. Do not let the word `edge` imply a shape, or a generic fastening or movement verb replace the specified action.
3. Include a case ID only when the visitor requested it. A follow-up requesting a human-led example retains the original query and aspects with `role: human`. A new design question starts a new search.
4. Use the returned evidence and ordering. Present the conclusion once and cite only actual links in the reply. The linked title concerns the stated action and component. A thumbnail or title alone cannot establish dimensions, force, quantities, a finished shape, or the sequence of concurrent actions.
5. For a partial match, identify the useful record and the unsupported conditions. For an empty search or read failure, use the tool's message. A search miss describes the searchable source records. If suggesting a next sketch, separate that proposal from the source observation.
