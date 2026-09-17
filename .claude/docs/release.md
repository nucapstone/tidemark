# Release Cycle

Every week's release follows one path from the version bump to a published GitHub Release, and the steps below record it. Nothing is distributed, so a release is the version bump on a `release/<version>` branch, the draft with generated notes the `🌊 Draft` workflow cuts at the bump commit, two or three sentences of context written above the generated list, and the tag that publishing lands. A release ships once a week ahead of the Thursday class and takes the next minor, whereas a fix shipped mid-week takes a patch on the same line.

| **Piece** | **Value** |
|---|---|
| Branch | `release/<version>`, linked to a filed finalize issue in the open milestone |
| Worktree | `worktrees/release-<version>/` |
| Version | `[project].version` in `pyproject.toml`, the only version edit a release makes, with `CITATION.cff` audited against it |
| Milestone | Named for the minor line (*`0.2`*), holding the `0.2.0` release and any patch on it |
| PR | `[N] Finalize <version> release`, carrying the `⛵ tooling` label |
| Draft | Cut by the `🌊 Draft` workflow on the merge, at the bump commit, with generated notes grouped by the categories in `.github/release.yml` |
| Tag | Landed by publishing the draft, protected by the tag ruleset that covers every tag |

The tag and the manifest version are both plain numeric semver (*`0.2.0`*) with no pre-release suffix and no `v`, so the `uv` and PEP 440 spellings coincide and `gha:cut` compares versions as strings.

## The Steps

1. Create the release-shipping worktree per `.claude/docs/git-workflow.md` → Release-Shipping Worktree.

2. Bump `[project].version` in `pyproject.toml` and `version` in `CITATION.cff` to `<version>`, run `mise relock` so `uv.lock` records the new version (*and `.mise/mise.lock` in the same pass if `.mise/config.toml` changed*), then `mise x -- uv sync` and confirm `tidemark --version` reports the new version:

   ```bash
   mise x -- uv run tidemark --version
   ```

3. Sweep `docs/unfiled/` while the worktree is open, filing the folder whose milestone opens next, moving any spec that slipped into the following folder, and discarding what no longer applies, per `.claude/docs/git-workflow.md` → Documentation Ceremony.

4. Land the bump as a conventional commit (*`chore(build): bump version to <version>`*), open the PR as `[N] Finalize <version> release` with the `⛵ tooling` label, and squash-merge it per the standard merge strategy.

5. Let the merge fire `.github/workflows/draft.yml`, which runs on every push to `main`. Its `gha:cut` step reads the repository's releases for the version `pyproject.toml` carries and takes one of three paths from what it finds. It creates the draft with `gh release create --draft --generate-notes --target main` when no release carries that version, rewrites the notes onto an existing draft so the list covers every pull request merged since the last published release, and fails the run when a published release already carries it, where the fix is a version bump. The step summary names which path the run took. Open the draft from the Releases page, and recover a deleted draft either by letting the next merge land or through `workflow_dispatch` under **Actions → 🌊 Draft → Run workflow**.

6. Read the generated list back, write two or three sentences of context above it, push the combined body, and confirm the byte count, because a body that landed empty or truncated is invisible from the exit code alone. A later merge's refresh replaces the generated list and keeps whatever sits above it, so the context survives until the draft is published. The draft resolves by its bare tag name before any tag exists:

   ```bash
   gh release view <version> --repo nucapstone/tidemark --json body -q .body
   gh release edit <version> --repo nucapstone/tidemark --notes-file /tmp/release-body.md
   gh release view <version> --repo nucapstone/tidemark --json body -q '.body | length'
   ```

   The context is drafted in the conversation and reviewed there, and what it may open on is set by `.claude/docs/spec-writing.md` → Release-Notes Phrasing, which keeps the version and its ordinal out of the first sentence. The `--notes-file` flag reads the file it names, whereas a `gh api -f body=@file` call sends the literal `@` string as the field value, so the dedicated subcommand is the safe path.

7. Click *"Publish release"*, which lands the tag, then close the milestone, which does not auto-close even at 100% completion, and open the next one:

   ```bash
   gh api -X PATCH repos/nucapstone/tidemark/milestones/<M> -F state=closed
   gh api -X POST repos/nucapstone/tidemark/milestones -F title=<next minor> -F description="$(cat <<'EOF'
   <one line saying what the release is>
   
   ### 🌊 Tidings
   
   - <one sentence per spec the folder holds, opening on the deliverable and the literal verb and ending on the effect>
   EOF
   )"
   ```

   The description opens on one line saying what the release is, then a `### 🌊 Tidings` header over one bullet per spec the milestone's folder holds, each a sentence in the voice of `.claude/docs/writing-style.md`, and it passes through a single-quoted heredoc because a bare `-F` treats backticks as command substitution and the macOS bash parser fails on an apostrophe inside a heredoc within a command substitution, so the sentences carry none.

8. Remove the release worktree with `/cleanup <version>`.

## What GitHub's Draft Semantics Change

| **Flag** | **Effect** |
|---|---|
| `--draft` | Creates no tag, which lands only when the draft is published, so until then the Release URL takes the `releases/tag/untagged-<sha>` form, and GitHub regenerates that slug when the draft is edited, leaving the Releases page as the stable way to the draft after step 6 |
| `--generate-notes` | Runs at draft creation, populating the body with the PR list categorized through `.github/release.yml` immediately, so every PR merged that week sorts under its label's category in the file's priority order, a PR with two labels files under the earlier category, and an unlabeled PR lands under *Other*, which is the cue to label it before publishing |
| `--target` | Names the branch or commit the tag is created from, so passing `main` writes the tag at whatever `main` holds when the draft is published rather than at the commit the draft was made from |

## Patches and Milestones

- One milestone stays open at a time, named for the minor line, so a spec filed mid-week joins it and an issue that is not finished by release day moves to the next milestone rather than delaying the release
- A patch release skips the milestone close, because patch work files under its minor's milestone, which closed with the minor
- A patch's issues and PRs join that closed milestone by number (*`gh api -X PATCH repos/nucapstone/tidemark/issues/<n> -F milestone=<M>`*), since the `--milestone` title lookup on `gh issue edit` and `gh pr create` resolves against open milestones only

## Release Title

Leave the GitHub Release title as the bare version, matching the `uv` convention. The Release page is the announcement, its notes are what the checkin reads off, and no file attaches to it, because a reader reproduces the work from a clone rather than from a distribution.
