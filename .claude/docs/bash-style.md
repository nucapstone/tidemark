# Bash Style Guide

The conventions below cover the bash task scripts under `.mise/tasks/`, which mise discovers and runs, and any library under `.mise/tasks/repo/` without an execute bit that a shape shared by two tasks later moves into. The guide applies the alignment, alphabetization, and one-entry-per-line shape the formatter gives the Python source to bash wherever bash syntax allows it, so a task file reads with the same shape as the code it drives.

The Python task scripts under `.mise/tasks/gha/` and `.mise/tasks/repo/` carry a `.py` suffix, which mise strips from the task name, so the formatter formats and lints them as source. They follow `.claude/docs/python-style.md` rather than this guide, keeping only the frontmatter rule below.

## The Line Bash Draws

- Bash forbids whitespace on either side of `=` in an assignment, so the `=` column the formatter builds across a run of Python assignments cannot exist across a run of plain bash assignments, and a `local` declaration follows the same rule
- Leading whitespace that right-aligns the names is legal and is not used, because it reads as nesting at the top level and pads the name side rather than the operator side
- Assignment runs stay flush left with one assignment per line in the order the script needs them

## Frontmatter

The `#MISE` block beneath the shebang is TOML that mise parses, so it takes the `=` column a plain assignment cannot, in every task whatever language the body takes, spelled `#MISE` in a bash task and `# MISE` in a Python one, where the space is the comment shape the formatter's lint accepts:

```bash
#MISE alias       = "relock"
#MISE description = "Re-resolve every lockfile against its manifest"
```

- Keys alphabetize, every `=` in the block shares one column padded to the longest key, and an inline table spaces its braces
- An array whose inline form fits within 88 columns stays inline, whereas one that does not explodes to one entry per line, each on its own `#MISE` line indented two spaces, with the closing bracket on a `#MISE` line of its own and no trailing comma
- `depends`, `depends_post`, `outputs`, and `wait_for` entries alphabetize within their group, since mise resolves a dependency graph rather than a sequence
- A `sources` declaration is reserved for a task whose skip is safe, meaning a task whose result rests on the files its `sources` name alone, since mise exits zero on a skipped task exactly as on a passing one, and records nothing after a failed run, so a task that fails runs again. That covers the data fetches whose `outputs` are the files they write under `data/`, `site:install`, `site:draw`, `site:reel`, `site:chromium`, the lints, the type check, the suites, and the checks of the built site. `lock:check` and `lock:sync` declare none and run every time, as do `data:fetch:gauges` and `data:fetch:swot`, for the reason `.claude/docs/reproducibility.md` → The Task Tree gives, and so do `site:build`, which stamps the commit into its output, `docs:render`, which rewrites files it reads, and `repo:tally`, which prints a total a skip would leave out. A source relative to the task's `dir` starts from that folder, so a task with `dir = "docs"` names the checkout's root as `..`, and `!` before a glob leaves out the files the task itself writes. A task forwarding `"$@"` keeps one record per set of arguments, so a run with other arguments runs again, and `--force` runs any skipped task. `site:linkcheck --online` and `gha:lint` under a GitHub token read the network, so a run that must see it again takes `--force`
- A task that deletes what a rerun cannot restore quickly carries a `confirm` prompt. Without a terminal the prompt fails the task, so a script runs `data:clean` only as `mise run --yes data:clean`, with `--yes` ahead of the task name
- `repo:audit` reads the block back through `mise tasks validate`, and `mise task info <task>` shows what mise resolved from it

## Line Length

A line runs to **88 columns**, the formatter's default code budget. A command that fits stays on one line, and one that does not explodes to one flag per continuation line indented two spaces, the command alone on the first line and any positional operand last:

```bash
node_modules/.bin/oxlint \
  --config docs/.vitepress/config/.oxlintrc.json \
  --format "$format" \
  "$@" \
  docs/.vitepress
```

- A pipeline keeps its leading `|` on each continuation line, since bash requires the backslash there and offers no bracket to shed it into
- A guard whose `||` branch pushes the line past the limit breaks after the guard, and a `jq` filter that runs past the limit becomes a multi-line filter inside the quotes with one stage per line
- A `#MISE description` string, a message string carrying a path, and a `python -c` one-liner stay over the limit rather than wrap, because breaking them changes meaning or costs more than it returns

## Flag Order

- Flags whose order carries no meaning alphabetize by name with the dashes stripped, so `--locked` precedes `--with` and `-q` sorts by its letter
- An option travels with its value as one unit (*`--output-format "$format"` sorts under `output-format`*), and a combined short cluster such as `-am` sorts as one word
- Operands and a `--` separator follow the flags
- A flag whose position the tool fixes, such as git's `-C` ahead of its subcommand or `uv run`'s `--` ahead of the command it runs, is not a sibling of the subcommand's flags and stays where the tool needs it

## Blank Lines and Functions

- One blank line separates the frontmatter from the body, each `source` line from the command beneath it, and each function from its neighbor
- Functions sit above the flow that calls them and alphabetize by name, and the flow reads top to bottom beneath them

## Environment Guards

- A task that behaves differently under GitHub Actions reads `GITHUB_ACTIONS` through a guard rather than a second task, the way `py:lint` chooses `--output-format github` when the variable is set and `text` otherwise, so one task serves both the runner and a developer's terminal and the two never drift apart
- A variable a task reads from its environment (*`GITHUB_ACTIONS` from the runner, `ONLINE` from a reader checking the external links as well*) is read with a `${NAME:-}` default where its absence is legitimate locally and bare where the task cannot run without it, so a missing value fails on the line that needs it under `set -u`

## Libraries and Execution

- A shape two task files share moves to a function under `.mise/tasks/repo/` without an execute bit and each task sources it through `$MISE_PROJECT_ROOT`, where no library exists yet and the first one lands when a second task needs a shape another already carries
- A lib function called inside a command substitution runs with `errexit` switched off in bash 3.2, so a failure that must stop the caller returns explicitly (*`|| return`*) and the caller binds the result in a standalone assignment, where `errexit` still fires, rather than in a command's env prefix, where it does not
- A task wrapping a tool a reader narrows or previews forwards `"$@"` to it, ahead of any fixed operands, since mise passes every token after the task name to the script. `mise test tests/py/sources/storage/store.py -k prepare` and `mise format -- --diff` then run the tool under the task's environment rather than beside it
- A task file is executed as `./.mise/tasks/<group>/<name>` rather than through `bash <file>`, because the shebang `#!/usr/bin/env -S bash -euo pipefail` carries the shell flags and `bash <file>` drops them, testing a script that runs on past the failure mise would have stopped at
- Config files carry zero comments, and a task file is config, so nothing in this guide adds one, the frontmatter being the file's documentation

## YAML Under `.github/`

The workflow and composite-action YAML takes the same alphabetization with one exception:

| **Key** | **Position** | **Because** |
|---|---|---|
| `name` | First in a workflow step | A reader scans workflow steps by name |
| The remaining single-line keys | Alphabetized | The same order every file takes |
| A multi-line block scalar such as `run: \|` | Last, exempt from the alphabetical order | A block scalar runs until the next key at its own indentation, so a single-line key following one reads as detached from its mapping |
| A multi-line mapping value such as an `env:` block | In alphabetical place | It is not a block scalar |

## Reading a Gate's Verdict

A task's exit status covers a narrower question than it appears to, and two shapes turn a failing sweep into a green one:

| **Trap** | **Why It Reads Green** | **Safe Reading** |
|---|---|---|
| `mise run repo:verify \| tail` | A pipeline reports the status of its last command, and a filter chosen to show the failure line misses the case where the process dies before printing anything | *Run the task bare, redirect its output to a file, or capture `${PIPESTATUS[0]}`, treating an empty value as a failed reading since `cmd \| grep \| head` leaves it unset* |
| A task with `sources` that mise skipped as current | The skip prints that sources are up to date and exits zero | *Read the log for the skip lines, and reach for `mise run --force` on anything whose current state the gate exists to establish* |

A figure computed from an artifact on disk (*the total `coverage report --format=total` reads out of `.cache/coverage/data`*) is stronger evidence than any exit code, because it survives both traps.
