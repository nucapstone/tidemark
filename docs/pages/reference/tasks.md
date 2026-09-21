# The Task Reference

[mise](https://mise.jdx.dev) runs the development loop. Most tasks are an executable file at `.mise/tasks/<group>/<name>` that mise discovers on its own, and the rest are declared inline in `.mise/config.toml`, so `mise tasks` lists them and no separate runner configuration exists. This page says what each group is for, then lists every task with its usage, its short alias where it has one, and the tasks it waits on. A task declaring `hide = true` stays out of both, since it exists for a workflow or a hook rather than for a reader.

The list further down is not written by hand. mise renders it from the frontmatter each task file carries, and `mise run docs:render` brings it forward after a task changes.

## Running a Task

A task runs by its full `<group>:<name>` name:

```bash
mise run repo:audit
```

The tasks run most often also carry a one-word alias, which skips both the group and the `run`:

```bash
mise audit
```

Tokens after the task name reach the tool the task wraps, with a leading `--` where a token would otherwise read as a flag for mise itself:

```bash
mise test tests/storage/cache.py -k prepare
mise format -- --diff
```

## The Groups

### Data

The `data:` group reaches the services the project reads and manages what lands under `data/`, which is gitignored, so nothing a fetch writes enters the repository. [Where the Data Comes From](../sources/coverage.md) describes what the catalog rebuild reads and what it writes.

### Docs

The `docs:` group rewrites every table a page renders from one of the package's own declarations, including the block on [The Command Line](commands.md) naming each subcommand and the block on this page naming each task. Each is read from the code rather than kept in step by hand.

### GitHub Actions

The `gha:` group holds the GitHub-side plumbing, which is why no task in it carries an alias. The workflows run `gha:cut`, `gha:prune`, and `gha:summarize` on the runner, whereas `gha:labels` and `gha:rulesets` apply a registry to the repository and run by hand once a maintainer has approved the change.

### Locks

The `lock:` group keeps `uv.lock` and `.mise/mise.lock` in step with the manifests they resolve. Neither task declares the files it reads, so both run every time rather than being skipped as already current.

### Python

The `py:` group is the inner loop, covering the test suite, the suite under coverage, and the formatter in both its rewriting and its reporting modes. Every task here carries a one-word alias.

### Repository

The `repo:` group holds the gates. `repo:audit` checks the invariants no other gate covers, and `repo:ci` runs the full local sweep that mirrors what GitHub Actions runs on a pull request.

### Site

The `site:` group builds, serves, and checks the VitePress site under `docs/`, covering the production build the `🌊 Pages` workflow deploys, the dev server, the site's own suite, and the link, lint, type, and unused-code checks `mise ci` runs beside the package's.

### Workspace

The `workspace:` group reaches the directory that holds every worktree, which is not itself a checkout. Its task links this checkout's settings, hooks, and skills into that directory, so a session started there reads the same configuration a session inside a worktree reads.

## Every Task in Full

mise renders the list below from each task's frontmatter. `mise run docs:render` rewrites it, and `mise run docs:render -- --check` reports how far it has drifted without writing anything. The repository audit runs that same check on every pull request, so a renamed task or a reworded description fails the pull request rather than reaching this page stale.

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

Render the tables each page reads from the package's declarations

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

- Depends: lock:check, py:check, py:coverage, repo:audit, site:build, site:coverage, site:cruft, site:links, site:lint, site:typecheck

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
