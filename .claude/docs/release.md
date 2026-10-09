# The Weekly Release

Every week's release follows one path from the version bump to a published GitHub Release, which ships once a week ahead of the Thursday class and takes the next minor version. `.github/CONTRIBUTING.md` → Releasing Every Week holds the steps a teammate takes, from the bump issue in the open milestone to its merge, beside the conventions the bump, the version, the tag, and the milestone keep. This file holds the steps the user runs through a session, which file the bump issue, publish the draft, and roll the milestones over, since each one writes to GitHub and waits on the user's approval.

The tag and the manifest version are both plain numeric semver (*`0.2.0`*) with no pre-release suffix and no `v`, so the `uv` and PEP 440 spellings coincide and `gha:cut` compares versions as strings.

## Opening the Week

1. File the bump issue through `/file` with the next minor release (*`/file 0.5.0`*), which fills the one fixed body at `.claude/skills/file/bump.md` with that version and files it into the milestone the last rollover opened, then create its worktree per `.claude/docs/git-workflow.md` → Creating an Issue Worktree.

2. Take the bump from its branch to its pull request per `.github/CONTRIBUTING.md` → Releasing Every Week, and confirm the version the package reports once `mise bump` has run:

   ```bash
   mise x -- tidemark --version
   ```

   The user squash-merges it ahead of every other pull request that week, per `CLAUDE.md` → Hard Rules, because `gha:cut` fails every push to `main` from the moment a release is published until the version moves, and the draft that lists the week's merges exists only once the bump has merged. Remove the worktree with `/cleanup <N>` once it merges.

3. Open the draft from the Releases page once the merge fires `.github/workflows/draft.yml`, whose paths `.claude/docs/ci.md` → The Draft on Every Merge sets out, and recover a deleted draft either by letting the next merge land or through `workflow_dispatch` under Actions → 🌊 Draft → Run workflow.

## Shipping the Release

1. Click *"Publish release"* on the draft as `🌊 Draft` left it, which lands the tag, since the generated list is the whole body of the release.

2. Write the two milestone descriptions into scratch files, one for the next milestone and one rewriting the released milestone's tidings to what shipped, carrying each tiding whose issues are still open into the next milestone's. Each opens on one line saying what the release is, then a `### 🌊 Tidings` header over a few bullets naming the major changes a reader would notice (*a page, a data source entering the pipeline, an analysis step*), each a sentence in the voice of `.claude/docs/writing-style.md`. Related issues that land as one change share a bullet, and tooling cleanup, fixes, and small pages take none. Start each file from the released milestone's live description, read back through `.claude/docs/gh-retrieval.md`, since a line opening on `#` cannot pass through a tool parameter.

3. Print the rollover without sending it, and set the plan it prints and both descriptions before the user in the approval modal. A session holds no terminal, so `--yes` ahead of the task name answers the task's confirm prompt:

   ```bash
   mise run --yes gha:roll -- --dry-run --opening <next description> --closing <shipped description>
   ```

   The task refuses a description that fails `drafts:lint` or holds no text, because a description sent from a file never written blanks the milestone's. It reads the open milestone named for the minor line of the latest published release (*`0.4` for `0.4.0`*), and refuses where no such milestone has a due date, which holds once the rollover has run.

4. Once the user approves, run the same command without `--dry-run`. The task opens the next minor release's milestone (*`0.5` after `0.4`*), due a week after the released one, moves every open issue and pull request into it by number, and then closes the released milestone, which does not close on its own even at 100% completion. It sends the due date at noon UTC, because GitHub keeps only the calendar date of `due_on` and a midnight UTC timestamp reads back as the day before, and it stops before moving anything where GitHub reads the date back as another day.

## GitHub's Draft Semantics

| **Flag** | **Effect** |
|---|---|
| `--draft` | Creates no tag, which lands only when the draft is published, so until then the Release URL takes the `releases/tag/untagged-<sha>` form, and GitHub regenerates that slug when the draft is edited, leaving the Releases page as the stable way to the draft |
| `--generate-notes` | Runs at draft creation, populating the body with the PR list categorized through `.github/release.yml` immediately, so every PR merged that week sorts under its label's category in the file's priority order, a PR with two labels files under the earlier category, and an unlabeled PR lands under *Other*, which is the cue to label it before publishing |
| `--target` | Names the branch or commit the tag is created from, so passing `main` writes the tag at whatever `main` holds when the draft is published rather than at the commit the draft was made from |

## Milestones

An issue or a pull request joins a closed milestone by number (*`gh api -X PATCH repos/nucapstone/tidemark/issues/<n> -F milestone=<M>`*), since the `--milestone` title lookup on `gh issue edit` and `gh pr create` resolves against open milestones only.

## Release Title

Leave the GitHub Release title as the bare version, matching the `uv` convention. The Release page is the announcement, its notes are what the checkin reads off, and no file attaches to it, because a reader reproduces the work from a clone rather than from a distribution.
