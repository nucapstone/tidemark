---
title  : Bump the package to `<version>` so each merge refreshes the release draft
labels : [⛵ tooling]
---

Publishing a release leaves `[project].version` in `pyproject.toml` at a version a published release already carries, so the `gha:cut` step in the `🌊 Draft` workflow fails the run on every push to `main`, and `⚓ All Clear` with it, until the version moves. The `<version>` [draft](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository) lists each merge in its notes as the week goes on only when the bump merges at the start of the week rather than on release day.

Bump the package to `<version>`, so `tidemark --version` reports `<version>`, the merge creates the `<version>` draft, and each later merge refreshes its notes until publishing lands the tag.
