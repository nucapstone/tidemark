# The Task Reference

[mise](https://mise.jdx.dev) runs the development loop. Most tasks are an executable file at `.mise/tasks/<group>/<name>` that mise discovers on its own, and the rest are declared inline in `.mise/config.toml`, so `mise tasks` lists them and no separate runner configuration exists. This page says what each group is for, then lists every task with its usage, its short alias where it has one, and the tasks it waits on. A task declaring `hide = true` stays out of both, since it exists for a workflow or a hook rather than for a reader.

## Running a Task

A task is named by its group and its own name, and mise takes whatever follows that name as arguments for the tool the task wraps.

| **Invocation** | **What It Runs** |
|---|---|
| `mise run repo:audit` | *A task by its full `<group>:<name>` name* |
| `mise audit` | *The same task by the one-word alias the most-used tasks carry* |
| `mise test tests/storage/cache.py -k prepare` | *A task with tokens passed through to the tool it wraps* |
| `mise format -- --diff` | *The same, behind a `--` where a token would otherwise read as a flag for mise itself* |

## The Groups

### Data

The `data:` group reaches the services the project reads and clears what a fetch left behind. A fetch writes under `data/`, which is gitignored, so nothing it downloads enters the repository, whereas the catalog rebuild writes the station table the package ships, which [Inside the Station Catalog](../sources/stations.md) describes in full.

### Docs

The `docs:` group rewrites every block a page renders from a declaration the repository already carries, including the block on [The Command Line](commands.md) naming each subcommand, which comes from the package, and the block on this page naming each task, which comes from the frontmatter each task declares.

### GitHub Actions

The `gha:` group holds the GitHub-side plumbing, which is why no task in it carries an alias. The workflows run `gha:cut`, `gha:prune`, and `gha:summarize` on the runner, whereas `gha:labels` and `gha:rulesets` apply a registry to the repository and run by hand once a maintainer has approved the change.

### Locks

The `lock:` group keeps `uv.lock`, `.mise/mise.lock`, `docs/bun.lock`, and the lockfile beside each task script declaring its own dependencies in step with the manifests they resolve. Neither task declares the files it reads, so both run every time rather than being skipped as already current.

### Python

The `py:` group is the inner loop, covering the test suite, the suite under coverage, the coverage total the README badge reads, and the formatter in both its rewriting and its reporting modes. Every task here carries a one-word alias.

### Repository

The `repo:` group holds the gates. `repo:audit` checks the invariants no other gate covers, and `repo:ci` runs the full local sweep that mirrors what GitHub Actions runs on a pull request.

### Site

The `site:` group builds, serves, and checks the VitePress site under `docs/`, covering the production build the `🌊 Pages` workflow deploys, the dev server, and the site's own suite. The checks `mise ci` runs beside the package's are the link, lint, type, and unused-code sweeps, and a read of the built pages confirming every drawing takes its colors from the site's own stylesheet in both color schemes.

### Workspace

The `workspace:` group reaches the directory that holds every worktree, which is not itself a checkout. Its task links this checkout's settings, hooks, and skills into that directory, so a session started there reads the same configuration a session inside a worktree reads.

## Every Task in Full

mise renders the list below from the frontmatter each task declares, so a reworded description reaches this page through `mise run docs:render`.

<!-- tidemark-tasks -->

## `data:catalog`

- **Usage:** `data:catalog`

Rebuild the station catalog from the services that publish the gauge metadata

## `data:clean`

- **Usage:** `data:clean`

Remove everything under `data/` except `data/provided/` and `.gitkeep`

## `data:login`

- **Usage:** `data:login`

Log in to NASA Earthdata once, saving a login typed at the prompt to `~/.netrc`

## `docs:render`

- **Usage:** `docs:render`

Render each page's tables from the repository's declarations

## `gha:cut`

- **Usage:** `gha:cut`

Create, refresh, or deny the draft for the manifest's version

## `gha:labels`

- **Usage:** `gha:labels`

Sync the GitHub labels to the registry at `.github/labels.toml`

## `gha:prune`

- **Usage:** `gha:prune`

Delete the Actions cache entries newer runs have replaced

## `gha:rulesets`

- **Usage:** `gha:rulesets`

Apply the rulesets and the repository settings they leave out

## `gha:summarize`

- **Usage:** `gha:summarize`

Render a workflow step summary and exit with its gate verdict

## `lock:check`

- **Usage:** `lock:check`
- **Aliases:** `lockfile`

Verify every lockfile is in sync with its manifest

## `lock:sync`

- **Usage:** `lock:sync`
- **Aliases:** `relock`

Re-resolve every lockfile against its manifest

## `py:check`

- **Usage:** `py:check`
- **Aliases:** `check`

Report every formatting rewrite and lint finding, as annotations under GitHub Actions

## `py:coverage`

- **Usage:** `py:coverage`
- **Aliases:** `coverage`

Run the test suite under coverage, failing below `fail_under` and passing any further arguments to pytest

## `py:format`

- **Usage:** `py:format`
- **Aliases:** `format`

Rewrite the Python source to the house style, passing any further arguments to the formatter

## `py:test`

- **Usage:** `py:test`
- **Aliases:** `test`

Run the test suite, passing any further arguments to pytest

## `py:total`

- **Usage:** `py:total`
- **Aliases:** `total`

Print the last coverage run's project total as the whole number the README badge reads

## `repo:audit`

- **Usage:** `repo:audit`
- **Aliases:** `audit`

Audit the pins, the registries, the gates, and the task tree

## `repo:ci`

- Depends: lock:check, py:check, py:coverage, repo:audit, site:build, site:coverage, site:cruft, site:links, site:lint, site:served, site:typecheck

- **Usage:** `repo:ci`
- **Aliases:** `ci`

Run the full local CI sweep

## `site:build`

- Depends: site:install

- **Usage:** `site:build`
- **Aliases:** `build`

Render docs/ into docs/.vitepress/dist, which the Pages workflow deploys

## `site:coverage`

- Depends: site:install

- **Usage:** `site:coverage`

Run the site suite under coverage, failing below the 95% thresholds

## `site:cruft`

- Depends: site:install

- **Usage:** `site:cruft`
- **Aliases:** `cruft`

Report the site's unused files, exports, and dependencies and its import cycles

## `site:dev`

- Depends: site:install

- **Usage:** `site:dev`
- **Aliases:** `dev`

Serve docs/ with hot reloading for local editing

## `site:figures`

- Depends: site:install

- **Usage:** `site:figures`
- **Aliases:** `figures`

Write each drawing a page embeds to docs/pages/figures/ from the module that draws it

## `site:install`

- **Usage:** `site:install`

Install the site's dependencies against the frozen lockfile

## `site:links`

- Depends: site:build

- **Usage:** `site:links`
- **Aliases:** `links`

Check every link and fragment in the built site and in the README against what exists

## `site:lint`

- Depends: site:install

- **Usage:** `site:lint`

Lint the site's TypeScript and Vue with oxlint, as annotations under GitHub Actions

## `site:served`

- Depends: site:build

- **Usage:** `site:served`
- **Aliases:** `served`

Check every drawing in the built site against the sheet the build serves beside it

## `site:test`

- Depends: site:install

- **Usage:** `site:test`

Run the site suite with vitest, forwarding any further arguments

## `site:typecheck`

- Depends: site:install

- **Usage:** `site:typecheck`
- **Aliases:** `typecheck`

Type-check the site's TypeScript with tsc, refusing a single-file component

## `workspace:link`

- **Usage:** `workspace:link`

Link this checkout's settings, hooks, and skills into the directory holding every worktree

<!-- /tidemark-tasks -->
