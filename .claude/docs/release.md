# The Weekly Release

Every week's release follows one path from the version bump to a published GitHub Release, and the steps below record it. Nothing is distributed, so a release is the version bump at the start of the week, the draft with generated notes the `🌊 Draft` workflow creates on that bump's merge and refreshes on every merge after it, two or three sentences of context written above the generated list, and the tag that publishing lands. A release ships once a week ahead of the Thursday class and takes the next minor.

| **Piece** | **Value** |
|---|---|
| Bump | `mise bump`, which moves `[project].version` in `pyproject.toml` to the next minor release and writes the same version into `uv.lock` and `CITATION.cff`, whose version `mise audit` then checks against the manifest's |
| Branch | `<N>/version-bump`, linked to the bump issue filed in the release's milestone |
| PR | The bump issue's title after `[N]`, carrying the `⛵ tooling` label and merged ahead of every other pull request that week |
| Milestone | Named for the minor line (*`0.2`*), holding the `0.2.0` release, and due on the Thursday that release ships |
| Draft | Created by the `🌊 Draft` workflow on the bump's merge and refreshed on every merge after it, with generated notes grouped by the categories in `.github/release.yml` |
| Tag | Landed by publishing the draft, protected by the tag ruleset that covers every tag |

The tag and the manifest version are both plain numeric semver (*`0.2.0`*) with no pre-release suffix and no `v`, so the `uv` and PEP 440 spellings coincide and `gha:cut` compares versions as strings.

## Opening the Week

The bump merges first each week, because `gha:cut` fails every push to `main` from the moment a release is published until the version moves, and the draft that lists the week's merges exists only once the bump has merged.

1. File the bump issue into the milestone opened on the last release day, titled for what it does (*"Bump the package to `0.2.0` so each merge refreshes the release draft"*) and labeled `⛵ tooling`, and create its worktree per `.claude/docs/git-workflow.md` → Creating an Issue Worktree.

2. Run `mise bump`, which reads the due date of the open milestone named for the next minor release (*`0.3` for `0.3.0`*) and writes the new version and that date into `CITATION.cff` as its `version` and `date-released`. It then runs `uv version`, so `pyproject.toml`, `uv.lock`, and the installed package all take the new version, and then prints `git diff --stat` for the three files. Where no open milestone of that name has a due date, the task stops before changing any file. Confirm the version the package now reports:

   ```bash
   mise bump
   mise x -- tidemark --version
   ```

3. Sweep `docs/unfiled/` while the worktree is open, filing the folder named for the release's milestone through `/file`, moving any spec that slipped into the following folder, and discarding what no longer applies, per `.claude/docs/git-workflow.md` → Documentation Ceremony.

4. Land the bump as a conventional commit (*`chore(build): bump version to <version>`*), open the PR under the bump issue's title with the `⛵ tooling` label, and remove the worktree with `/cleanup <N>` once the user squash-merges it ahead of every other pull request that week, per `CLAUDE.md` → Hard Rules.

5. Let the merge fire `.github/workflows/draft.yml`, which runs on every push to `main`. Its `gha:cut` workflow step reads the repository's releases for the version `pyproject.toml` carries and takes one of the paths below from what it finds. It creates the draft with `gh release create --draft --generate-notes --target main` when no release carries that version, rewrites the notes onto an existing draft so the list covers every pull request merged since the last published release, and fails the workflow run when a published release already carries it, which holds from the moment a release is published until the next bump merges. The workflow step summary names which path the workflow run took. Open the draft from the Releases page, and recover a deleted draft either by letting the next merge land or through `workflow_dispatch` under Actions → 🌊 Draft → Run workflow.

## Shipping the Release

1. Read the generated list back, write two or three sentences of context above it, push the combined body, and confirm the byte count, because a body that landed empty or truncated is invisible from the exit code alone. A later merge's refresh replaces the generated list and keeps whatever sits above it, so the context survives until the draft is published. The draft resolves by its bare tag name before any tag exists:

   ```bash
   gh release view <version> --repo nucapstone/tidemark --json body -q .body
   gh release edit <version> --repo nucapstone/tidemark --notes-file /tmp/release-body.md
   gh release view <version> --repo nucapstone/tidemark --json body -q '.body | length'
   ```

   The context is drafted in the conversation and reviewed there, and what it may open on is set by `.claude/docs/spec-writing.md` → Release-Notes Phrasing, which keeps the version and its ordinal out of the first sentence. The `--notes-file` flag reads the file it names, whereas a `gh api -f body=@file` call sends the literal `@` string as the field value, so the dedicated subcommand is the safe path.

2. Click *"Publish release"*, which lands the tag, then open the next milestone, due on the Thursday a week later, which is the date `mise bump` reads when the next week starts. Move each open issue and pull request into it by number, rewrite the released milestone's tidings to what shipped while carrying each tiding whose issues moved into the next milestone's, and then close the released milestone, which does not auto-close even at 100% completion:

   ```bash
   gh api -X POST repos/nucapstone/tidemark/milestones -f title=<next minor> -f due_on=<YYYY-MM-DD>T12:00:00Z -F description=@<next description>
   gh api -X PATCH repos/nucapstone/tidemark/issues/<n> -F milestone=<next M>
   gh api -X PATCH repos/nucapstone/tidemark/milestones/<M> -f state=closed -F description=@<shipped description>
   ```

   The due date is sent at noon UTC, because GitHub keeps only the calendar date of `due_on` and a midnight UTC timestamp reads back as the day before. `mise bump` writes the date the API returns into `CITATION.cff`, so read it back from the response before moving on. The description opens on one line saying what the release is, then a `### 🌊 Tidings` header over a few bullets naming the major changes a reader would notice (*a page, a data source entering the pipeline, an analysis step*), each a sentence in the voice of `.claude/docs/writing-style.md`. Related issues that land as one change share a bullet, and tooling cleanup, fixes, and small pages take none.

   Each description travels as a file, which `-F` reads wherever its value opens on `@`, so no backtick, apostrophe, or header line passes through the shell. Run `mise run drafts:lint` over the file and send it only on the lint's own clean exit and a non-empty file, since a `PATCH` sent from a file that was never written blanks the milestone's description.

## GitHub's Draft Semantics

| **Flag** | **Effect** |
|---|---|
| `--draft` | Creates no tag, which lands only when the draft is published, so until then the Release URL takes the `releases/tag/untagged-<sha>` form, and GitHub regenerates that slug when the draft is edited, leaving the Releases page as the stable way to the draft once its context is written |
| `--generate-notes` | Runs at draft creation, populating the body with the PR list categorized through `.github/release.yml` immediately, so every PR merged that week sorts under its label's category in the file's priority order, a PR with two labels files under the earlier category, and an unlabeled PR lands under *Other*, which is the cue to label it before publishing |
| `--target` | Names the branch or commit the tag is created from, so passing `main` writes the tag at whatever `main` holds when the draft is published rather than at the commit the draft was made from |

## Milestones

- One milestone stays open at a time, named for the minor line and due on the Thursday its release ships, so a spec filed mid-week joins it and an issue that is not finished by release day moves to the next milestone rather than delaying the release
- The version on `main` names the week's release from the moment its bump merges, so a fix merged mid-week ships in that release rather than as a patch on the release already published
- An issue or a pull request joins a closed milestone by number (*`gh api -X PATCH repos/nucapstone/tidemark/issues/<n> -F milestone=<M>`*), since the `--milestone` title lookup on `gh issue edit` and `gh pr create` resolves against open milestones only

## Release Title

Leave the GitHub Release title as the bare version, matching the `uv` convention. The Release page is the announcement, its notes are what the checkin reads off, and no file attaches to it, because a reader reproduces the work from a clone rather than from a distribution.
