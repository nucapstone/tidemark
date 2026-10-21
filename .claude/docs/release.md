# The Weekly Release

Every week's release follows one path from the version bump to a published GitHub Release, and `.github/CONTRIBUTING.md` → Releasing Every Week holds its conventions, meaning the weekly cadence, the bare version, the tag, the milestone, and the release itself, beside the steps a teammate takes with the bump. This file holds the steps the user runs through a session, which file the bump issue, roll the milestones over, and place an issue in the open milestone, since each one writes to GitHub and waits on the user's approval.

## Opening the Week

1. File the bump issue through `/file bump`, which fills the fixed body at `.claude/skills/file/bump.md` with the version the open milestone ships, its title padded to three parts (*`0.5.0` for `0.5`, `1.0.1` for `1.0.1`*), then create its worktree per `.claude/docs/git-workflow.md` → Creating an Issue Worktree.

2. Take the bump from its worktree to its pull request per `.github/CONTRIBUTING.md` → Releasing Every Week, opening the pull request through `/deliver`, which fills the bump's fixed body in place of drafting one, and remove the worktree with `/cleanup <N>` once the user merges it. A bump into a major release runs `mise bump -- --major` in place of `mise bump` (*`0.5.0` to `1.0.0`*), and one into a patch release runs `mise bump -- --patch` (*`1.0.0` to `1.0.1`*).

3. Open the draft from the Releases page once the merge fires `.github/workflows/draft.yml`, whose paths `.claude/docs/ci.md` → The Draft on Every Merge sets out, and recover a deleted draft either by letting the next merge land or through `workflow_dispatch` under Actions → 🌊 Draft → Run workflow.

## Shipping the Release

1. Write both milestone descriptions from the released milestone's live one by naming two files that do not exist yet. A session holds no terminal, so `--yes` ahead of the task name answers the task's confirm prompt:

   ```bash
   mise run --yes gha:roll -- --dry-run --closing <scratch>/shipped.md --opening <scratch>/next.md
   ```

   The task writes the live description into each missing file and sends nothing.

2. Rewrite `shipped.md` to what the release shipped, and `next.md` for the next milestone, carrying each tiding whose issues are still open into `next.md`. Each opens on one line saying what the release is, then the Tidings header the file already carries over a few bullets naming the major changes a reader would notice (*a page, a data source entering the pipeline, an analysis step*), each a sentence in the voice of `.claude/docs/writing-style.md`. Related issues that land as one change share a bullet, and tooling cleanup, fixes, and small pages take none.

3. Run the same command again, and set the plan it prints and both descriptions before the user in the approval modal. The task refuses a description that fails `drafts:lint` or holds no text, because an empty description sent to GitHub blanks the milestone's. A roll into a major or a patch release adds `--next <title>` to this run, the next, and any run finishing one that stopped partway (*`--next 1.0` after `0.5`, `--next 1.0.1` after `1.0`*), so the plan names that milestone. The title takes a major and a minor version or one with a patch as well, and a patch of zero is left out of the milestone it opens (*`--next 1.0.0` opens `1.0`*), so each release ships from one milestone title. The task refuses a title of any other form and one naming no later version than the released milestone's.

4. Once the user approves, run it without `--dry-run`. The task reads the open milestone of the lowest version as the released one (*`0.4`*), then:

   - Runs the `🌊 Data` workflow where the draft of its version (*`0.4.0`*) lacks one of the tars a `Pack` names, as `.claude/docs/ci.md` → The Data on Each Release sets out, watching the run until it ends and, where it fails, asking at its prompt whether to publish the draft without the tars it lacks, and with no terminal to answer it, publishing nothing
   - Publishes the draft as `🌊 Draft` left it, which lands the tag
   - Opens the next minor release's milestone (*`0.5`*), or the one `--next` names ahead of a major or a patch release (*`1.0` after `0.5`, `1.0.1` after `1.0`*), due a week after the released one, or on the date `--due` gives for a week with no release
   - Moves every open issue and pull request into it by number
   - Closes the released milestone, which does not close on its own even at 100% completion

   It sends the due date at noon UTC, because GitHub keeps only a calendar date for `due_on`, read in a time zone behind UTC, so a midnight UTC timestamp reads back as the day before, and it stops before moving anything where GitHub reads the date back as another day. A run that stopped partway finishes on the next one, which skips each step the earlier run took rather than sending it again.

## The Data Environments

The `🛰️ Expert` and `🛰️ Unsmoothed` jobs of `🌊 Data` log in to NASA Earthdata with the username and password the repository's `earthdata` environment holds as secrets, and the `🛰️ Level 3` job logs in to AVISO+ with the username and password the `aviso` environment holds, so both environments are set up once before the first release that carries data, and again whenever an account's password changes:

1. Run `mise run --yes gha:sync:rulesets` once the user approves, which creates each environment `.github/settings.toml` declares, with its deployment branch policy limited to `main`
2. Set each secret from a terminal, where `gh` prompts for the value rather than reading it from the command line:

   ```bash
   gh secret set EARTHDATA_USERNAME --env earthdata --repo nucapstone/tidemark
   gh secret set EARTHDATA_PASSWORD --env earthdata --repo nucapstone/tidemark
   gh secret set AVISO_USERNAME --env aviso --repo nucapstone/tidemark
   gh secret set AVISO_PASSWORD --env aviso --repo nucapstone/tidemark
   ```

## Placing an Issue in the Open Milestone

An issue or a pull request opened without a milestone, such as one filed in the browser, joins the open milestone when the user approves `mise run --yes gha:place`, after `-- --dry-run` has printed each one the run would place.

## GitHub's Draft Semantics

| **Flag** | **Effect** |
|---|---|
| `--draft` | Creates no tag, which lands only when the draft is published, so until then the Release URL takes the `releases/tag/untagged-<sha>` form, and GitHub regenerates that slug when the draft is edited, leaving the Releases page as the stable way to the draft |
| `--generate-notes` | Runs at draft creation, populating the body with the PR list categorized through `.github/release.yml` immediately, so every PR merged that week sorts under its label's category in the file's priority order, a PR with two labels files under the earlier category, and an unlabeled PR lands under *Other*, which is the cue to label it before publishing |
| `--target` | Names the branch or commit the tag is created from, so passing `main` writes the tag at whatever `main` holds when the draft is published rather than at the commit the draft was made from |

## Milestones

An issue or a pull request joins a closed milestone by number (*`gh api -X PATCH repos/nucapstone/tidemark/issues/<n> -F milestone=<M>`*), since the `--milestone` title lookup on `gh issue edit` and `gh pr create` resolves against open milestones only.
