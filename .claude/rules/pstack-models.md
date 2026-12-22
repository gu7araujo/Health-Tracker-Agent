# pstack model configuration. One line per role. Delete a line to fall back to the skill default.

# `inherit-parent` or `auto` as a value: the role runs on the parent chat model (omit the `Agent` tool's `model` and spawn `general-purpose`). Alias entries in a panel list still count toward its fan-out.

# defaults: 3

# budget: small (medium)

feature, refactoring: opus medium
bug-fix: opus medium
perf-issue: opus medium
hillclimb: opus medium
judgment and prose: opus medium
arena runners: opus high, opus medium, inherit-parent
arena cross-judge pool: opus medium, inherit-parent
swarm workers: opus medium
interrogate reviewers: opus high, opus medium, inherit-parent
