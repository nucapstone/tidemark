---
title  : Bump the package to `<version>` so each merge refreshes the release draft
labels : [⛵ tooling]
---

Publishing a release leaves `[project].version` at the version it shipped, so `gha:cut` fails the `🌊 Draft` workflow on every push to `main` until the version moves. Bump the package to `<version>`, so the merge creates the `<version>` [draft](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository) and each later merge refreshes its notes until publishing lands the tag.
