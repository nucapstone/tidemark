### 🌊 Quick Summary

Bumps the package to `<version>`, so the merge creates the `<version>` draft and each later merge refreshes its notes until publishing lands the tag.

---

### 🗺️ Key Changes

- Moves `[project].version` in `pyproject.toml` to `<version>` through `mise bump`, which writes the same version into `uv.lock`
