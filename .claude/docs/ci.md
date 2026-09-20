# CI and Build Infrastructure

The workflows under `.github/workflows/`, the composite action under `.github/actions/provision/`, and the registries under `.github/` are the source of truth for what CI runs and what the repository enforces. This file holds the shape of that machinery and the decisions behind it, each one reviewed with the user and settled, so a tightening or cruft round never re-proposes what is recorded here as declined.

## The Workflows

| **Workflow** | **Fires On** | **Jobs** |
|---|---|---|
| `🌊 CI` (*`ci.yml`*) | Every pull request, with no path filter, and `workflow_dispatch` | *The `check` matrix, one row per concern, then the `⚓ All Clear` gate* |
| `🌊 Draft` (*`draft.yml`*) | Every push to `main`, and `workflow_dispatch` | *One `🌊 Draft` job that creates, refreshes, or denies the draft release, then the `⚓ All Clear` gate that renders the step summary* |
| `🌊 Pages` (*`pages.yml`*) | A push to `main`, and `workflow_dispatch` | *A `🌊 Build` job that runs the suite under coverage and writes the total to `_site/coverage.json`, a `🌊 Pages` job that deploys it, then the `⚓ All Clear` gate* |
| `🌊 Warm` (*`warm.yml`*) | A push to `main` touching the composite action, the workflow itself, the mise pins, or either manifest, and `workflow_dispatch` | *A `🧽 Sweep` job that runs `mise ci` so the caches are saved, a `🧹 Prune` job that holds `actions: write` and deletes the replaced entries, then the `⚓ All Clear` gate that renders the step summary* |

The CI rows, each a `mise run` of one task:

| **Row** | **Task** | **Local Alias** | **Fails When** |
|---|---|---|---|
| `🪝 Lockfile` | `lock:check` | `mise lockfile` | `uv.lock` or `.mise/mise.lock` drifts from its manifest |
| `🦈 Audit` | `repo:audit` | `mise audit` | Any check below fails |
| `🪻 Prose` | `py:check` | `mise check` | The formatter reports a rewrite or a lint finding, each rendered as an annotation on the changed line through `--output-format github` |
| `🤿 Suite` | `py:coverage` | `mise coverage` | A test fails under coverage, or the project total falls below the 95% `fail_under` target |

- The `hooks:hook` task is the one `uv run` that opens on `--no-sync` rather than on `--exact --locked`, because it runs on every editing tool call and a lockfile lagging its manifest would otherwise fail the hook, which the `|| exit 1` in `.claude/hooks/hook.sh` turns into a non-blocking error and so disables every denial until the relock lands. It is declared inline in `.mise/config.toml`, which is also why the audit's sweep over `.mise/tasks/` does not reach it. The flag means the hooks read the environment as it stands, so a clone that has not run `uv sync` yet reports a non-blocking error on each tool call until it does
- Each concern takes its own row because the user chose a distinct red check per cause, and folding two into a broader row would leave one red check that no longer names which cause broke
- A lint finding from the `🪻 Prose` row is fixed in the source or held out with a `# prose: skip` trailing the construct where its shape carries meaning the tool cannot see, per `.claude/docs/python-style.md`

### What the Audit Row Checks

- The README's Python badge diverges from `requires-python`
- The `CITATION.cff` version, authors, license, or repository address diverges from the manifest's
- The title or copyright holders of `LICENSE.md` diverge from the manifest's license or authors
- The hatchling build requirement is not an exact pin
- The Jinja version the summary task declares diverges from the one `uv.lock` resolves
- An action is pinned to two different commits in two homes
- The label registry and `release.yml` disagree in either direction, or a registry label sits in more than one category
- The registry carries a key beside its rows, a row leaves out its name, description, or color, a row carries a further key, or a color is not six lowercase hex digits
- Two labels share a name or a color
- The label table in `.github/CONTRIBUTING.md` diverges from the registry
- A workflow ends on no gate job, a gate job sets no name or does not wait for every other job, or a required check names no gate job
- A job other than a gate, or a step inside a composite action, writes to the step summary
- An action manifest carries a YAML anchor, which the runner's manifest parser rejects
- A task fails `mise tasks validate`
- A `uv run` a task invokes does not open its arguments on `--exact --locked`, or on `--exact --script` for a script declaring its own dependencies

## The All Clear Gate

`ci.yml` ends on a `⚓ All Clear` job that runs `if: always()`, reads the `needs` context as JSON, renders a step summary, and exits with the verdict. The ruleset therefore requires one check per workflow rather than one per row, and a reader opens the run summary to see what passed in one line.

- The gate provisions the toolchain through the composite action and then runs `mise run gha:summarize ci`, because `summarize.py` renders its template through jinja2, which it declares in its own inline script metadata and reaches through the `uv run --exact --script` shebang rather than on the runner's interpreter
- The `ci` subcommand reads the whole `check` matrix as one result, so any failed row fails the gate, and the `draft` subcommand names which of the created, refreshed, and denied paths the cut took and exits nonzero on the denied path and on a run that reached none of them
- The `🦈 Audit` row confirms that the context the ruleset requires is the name of a gate job some workflow carries, so renaming the gate fails the pull request before it can strand the ruleset
- `ci.yml` carries no path filter, because a required check whose workflow a filter skipped stays pending and blocks the merge, so a docs-only pull request would never land

## Provisioning Runs Through One Composite

Every matrix row installs its tools through `.github/actions/provision`, which reads the `min_version` floor from `.mise/config.toml`, installs that mise, and runs `mise install` against the pins and the checksums in `.mise/mise.lock`, so a version moves in one file and every row follows.

- The composite takes a `save` input defaulting to `false`, which becomes `cache_save` on `jdx/mise-action` and selects `actions/cache/restore` or `actions/cache` for uv's download cache and the formatter's cache under `.cache/prose`. Every caller therefore restores whatever it finds, and only a caller passing `save: 'true'` writes anything back
- `🌊 Warm` is that one caller, whereas every row of `🌊 CI` and the `🌊 Build` job of `🌊 Pages` take the default. A run restores what its own branch or the default branch wrote and never what another branch wrote, so a cache a pull request saved would reach no other pull request

## Caches and Schedules

| **Declined** | **Because** |
|---|---|
| *The paid cache SKU, larger runners, or any other billed product* | The repository runs on the organization's plan and uses no paid add-on, so the per-repository cache ceiling and the seven-day eviction window are fixed constraints |
| *A cache of executable output in a job that carries a secret* | Executable output restored into a privileged job is a code-execution path the moment a trigger change opens a write from a pull request into a privileged restore, and the repository carries no secret today, while the jobs holding a write permission (*the `🌊 Draft` cut, the `🌊 Pages` deploy, and the `🌊 Warm` prune*) restore nothing |
| *A scheduled run* | Every workflow triggers on `push`, `pull_request`, or `workflow_dispatch`, because a scheduled run spends runner minutes with nothing new to check, and where periodic work would solve a problem, accept the cost and say so rather than reaching for a timer |

## Action Manifests and Pins

- GitHub resolves YAML anchors in workflow files, whereas its action-manifest parser rejects them with `Anchors are not currently supported`, so an anchor stays legal in a workflow and forbidden inside `.github/actions/provision/action.yml`, with the `🦈 Audit` row failing on any anchor in a manifest. Neither `actionlint` nor `yaml.safe_load` catches this, so a green local lint is no evidence
- Every `uses:` outside the repository names a full commit SHA, the repository's Actions settings require it, and the `🦈 Audit` row fails when the same action is pinned to two commits in two homes
- A pin carries no trailing version comment, because a comment drifts, and no dependency bot runs, so a pin moves by hand through a spec that names the new commit

## The Registries

The things the repository needs on GitHub are written down in the repository and applied from there rather than clicked into place, so the diff is the review:

| **Registry** | **Declares** | **Applied By** | **Audited By** |
|---|---|---|---|
| `.github/labels.toml` | Every label's name, color, and description | *`mise run gha:labels`, through `gh label create --force`, reporting a live label the registry lacks rather than deleting it* | The label check in `repo:audit`, both ways against `release.yml`, plus each row's keys, its hex shape, and the uniqueness of names and colors |
| `.github/release.yml` | The release-notes categories in priority order, so a pull request with two labels files under the earlier one | *GitHub, at `--generate-notes` time* | The same check |
| `.github/rulesets/main.json` | Main-branch protection, meaning a pull request with squash as the only merge method, a linear history, no deletion, no force push, and `⚓ All Clear` required | *`mise run gha:rulesets`, creating each ruleset by `POST` or updating it in place by name through `PUT`* | The gate check in `repo:audit` |
| `.github/rulesets/tags.json` | Tag protection covering every tag, meaning no update and no deletion | *`mise run gha:rulesets`* | |

Two rulesets the organization owns are already active on this repository and no file here declares them, `classroom50-protect-submission-history` enforcing no force push and no deletion on the default branch and `classroom50-feedback-base-lock` locking a `feedback` branch this repository does not carry, both unbypassable. So the no-deletion and no-force-push rules `main.json` names are enforced twice over, and removing them from the file would not loosen either one.

`gha:rulesets` also applies the repository settings no ruleset carries, and both apply tasks mutate GitHub state and wait for explicit approval like any other mutation, per `CLAUDE.md` → Agent Authorization:

| **Setting** | **Value** |
|---|---|
| Merge methods | Squash only, with merge commits and rebase merges disabled |
| Head branch | Deleted on merge, with the update-branch suggestion on |
| Squash commit | The pull request title as the commit title and the pull request body as its message |
| Actions | Every action pinned to a commit, and a read-only workflow token that cannot approve a pull request review |
| Pages | Built by the `🌊 Pages` workflow rather than from a branch, created through `POST` when no site exists and updated through `PUT` otherwise |

## The Draft on Every Merge

`draft.yml` runs on every push to `main`, and `gha:cut` reads the repository's releases for the version `pyproject.toml` carries, taking one of the paths below from what it finds. It creates a draft with `--generate-notes` when no release carries that version, rewrites the notes onto an existing draft through GitHub's release-notes endpoint so the list covers every pull request merged since the last published release, and fails the run naming the version bump as the fix when a published release carries it. A read that fails for any reason other than the release being absent fails the run as well, because a draft reserves no tag and a second create would leave two drafts for one version.

The created draft and the refreshed one both record `main` as the place the tag will be written, so publishing writes the tag at whatever `main` holds at that moment rather than at the commit the draft was made from. The rewrite keeps whatever sits above the comment GitHub marks its generated notes with, leaving context written onto the draft before a later merge in place. The script runs on the runner's own `python3` and the `gh` it carries, so the job provisions nothing. The full cycle lives at `.claude/docs/release.md`.

## Coverage Is Published, Not Committed

The `🤿 Suite` row runs `py:coverage`, which runs the suite under `pytest-cov` and fails when the project total falls below `fail_under = 95` in `[tool.coverage.report]`. The same table sets `precision = 2`, because coverage.py rounds the total to that precision before comparing it, so at the default of zero a total between 94.5% and 95% would pass. The `🌊 Pages` workflow runs the same task on each push to `main`, appending the per-file table to its step summary through `pytest-cov`'s `markdown-append` report, and writes the whole-number total `coverage report --format=total --precision=0` prints to `_site/coverage.json`, which it deploys as the whole Pages site for the README's shields.io dynamic JSON badge to read.

- The site holds that one number and nothing else, because it is public while the repository is private, so coverage.py's JSON report, which carries every file path and missing line, is never published
- The `🌊 Build` job holds only the workflow's `contents: read`, and the `🌊 Pages` job holds only `id-token: write` and `pages: write` and runs only `actions/deploy-pages`, the two-job layout that action documents, so the suite and the packages it installs never run beside the deploy token
- The per-file table reaches the `🌊 Pages` run alone, whereas the `🤿 Suite` row prints the terminal table and writes no step summary
- Codecov was declined because its app needs an organization owner and its project status posts on a private repository only under the paid Pro plan, and a patch gate through `diff-cover`, a gist, a data branch, a number committed inside each pull request, and a static floor badge were each declined as well
