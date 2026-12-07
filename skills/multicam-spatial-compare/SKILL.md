---
name: multicam-spatial-compare
description: >-
  Compare the finished footprint, assembly activity area, or recorded human, machine,
  and part coverage of two MultiCam cases. Continue a comparison after the case pair changes.
triggers:
  - Which case takes up more space during assembly?
  - Are the finished footprints similar?
  - How do the recorded human or machine coverage areas compare?
  - What about these two?
non_triggers:
  - A greeting
  - Opening the assistant or selecting a case
  - Switching observation boards
  - Counting action-name pairs
version: "1.0"
paradigm: operator
disable-model-invocation: true
---

# MultiCam spatial compare

1. Use the two cases named in the request when there are two distinct IDs. Otherwise use the current page pair. Explain any missing, duplicate, or unsupported case selection.
2. Use the requested metric. A supplied `continuedMetric` carries over the last successful comparison to the current cases. Call `compare_spatial_cases` for this pair and use the returned value and unit for each side.
3. Report which is larger and the absolute difference when available. Similarity thresholds are 20% for finished footprint and 15% for total activity area or part coverage. The 1.5× large-difference label applies to total activity area. Human and machine coverage have neither label. Report recorded zero coverage as zero area without inferring physical absence or calculating a ratio with zero.
4. Link the comparison. Explain any missing, unreadable, or incomparable measurements. Keep measured activity, construction clearance, and the cause of an area difference distinct. If using a part count, include the tool's counting scope.
