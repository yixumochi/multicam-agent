---
name: multicam-action-turning
description: >-
  Compare name wording and image-plane turning for the selected MultiCam action pair.
  Use for angular differences, the largest turning stage, or a follow-up about the pair.
triggers:
  - The names sound similar. Do the parts turn by a similar amount?
  - Which phase has the largest change?
  - How many degrees apart are the two sides?
  - What about this pair?
non_triggers:
  - A greeting or opening the assistant
  - Selecting a pair without a question
  - Counting action-name pairs or changing the count scope
  - Comparing footprints or assembly activity areas
version: "1.0"
paradigm: operator
disable-model-invocation: true
---

# MultiCam action turning

1. Use the selected `pairId`. Ask the visitor to select a pair if it is missing. Follow the requested topic or the supplied `continuedTopic`. Call `get_action_pair_turning` for the current pair.
2. Explain name cosine as wording similarity. Angle values describe movement of a component axis in the image plane. These values do not establish physical 3D rotation or a construction cause.
3. Keep each signed stage change separate from the difference between the magnitudes of the two start-to-end angles. Report a recorded 0° as zero. If one side lacks a start-to-end angle, give the available side and explain that the turning difference cannot be calculated.
4. Link the actual pair and report unreadable or absent records. Mention a camera cut only if the returned case note describes it for this pair.
