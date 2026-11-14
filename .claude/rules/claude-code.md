---
paths:
  - "**/.claude/**"
  - "**/tests/hooks/**"
---

# Working Under `.claude/`

Claude Code loads this file into a session once it reads, writes, or edits a file under `.claude/` or `tests/hooks/`, so it holds what work on the project's own Claude Code setup needs, meaning how a session reaches the files under `.claude/`, which of them Claude Code reads, and the pieces of the hooks package, while every other session loads none of it.

## The Starting Folder

Claude Code reads settings, hooks, skills, and agents only from the directory a session starts in, and `.claude/` is tracked at the repository root, so a session launched in a worktree reads that worktree's own checkout of them. A session launched at the parent level reads them through the `.claude/` that `mise run workspace:link` puts there, whose `agents`, `hooks`, `settings.json`, and `skills` each link into the checkout of the worktree the task ran in. The tracked `!.claude/` line in `.gitignore` keeps the directory in the repository and overrides the `/.claude` line an older clone still carries in `.bare/info/exclude` for the worktrees whose link predates this layout.

A session launched at the parent level loads a worktree's `.claude/CLAUDE.md` and its rules as nested memory only once it reads, writes, or edits a file in that worktree, which is why `workspace:link` links neither, so each session loads the instructions of the branch it is editing. A file Claude Code loads on demand this way, and every rules file carrying `paths`, reaches a session on a 200K context window only as its first 40,000 characters, the [per-file limit](https://code.claude.com/docs/en/memory#claude-ignores-the-end-of-my-subdirectory-claude-md) Claude Code sets, so `.claude/CLAUDE.md` and each rules file stay under 40,000 characters as `wc -m` counts them.

## The Paths Claude Code Reads

Claude Code reads some paths under `.claude/` on its own and ignores the rest, so the table separates the two.

| **Path** | **What Claude Code Does With It** |
|---|---|
| `CLAUDE.md` | Loads into every session started in the worktree or a folder inside it as the project instructions, this being one of the two supported project locations alongside a `CLAUDE.md` at the repository root |
| `docs/` | Nothing on its own, in that a file here loads when an agent opens the one the routing table names |
| `rules/` | Loads a file's body into a session once the session reads, writes, or edits a file one of the [`paths`](https://code.claude.com/docs/en/memory#path-specific-rules) patterns in its frontmatter matches, each pattern resolved against the directory holding `.claude/`, so every pattern here opens on `**/` and reaches the same files from a session started in a worktree and from one started above the worktrees |
| `skills/` | Lists each skill by its name beside its description, or by its name alone where `skillOverrides` in `settings.json` says so, and loads a skill's body when it is invoked, through a typed slash command or the `Skill` tool alike |
| `agents/` | Offers each subagent a file there defines to the `Agent` tool by name, with the model, the effort, and the tools that file's frontmatter pins, and watches only an `agents` directory that already existed when the session started |
| `settings.json` | Wires every hook event to the script that reaches the hooks package, and lists `build` by its name alone through [`skillOverrides`](https://code.claude.com/docs/en/skills), so its description stays out of the listing a session starts with while the `Skill` tool still runs it, whereas a session started above the worktrees also lists each worktree's own copy, `worktrees/<slug>:build`, with its description once it reads a file there, since an override names one skill and takes no wildcard |
| `hooks/` | Runs as the command `settings.json` names rather than being read as instructions |

## What Attaches and When

Each instruction file loads once, so no step reads a file again once a system reminder has attached it.

- A rules file attaches once the session or a subagent reads a matching path, and the attachment follows the path rather than the read's success
- An `@path` import expands at launch and defeats a rules file's `paths`, so neither `CLAUDE.md` nor a rules file carries one, and `.claude/CLAUDE.md` → Writing and Comments keeps each prohibition and duty of the two style files loaded in every session as one line
- A pattern matches only under the project folder, so a `git archive` export under `/tmp` attaches no rule, and a prompt for an agent reading one names the rules files it needs
- `Edit` and `Write` refuse to write through a symlink, so an edit names the file's own path in a worktree
- A prompt typed mid-turn reaches a transcript as a `queue-operation` entry rather than a user message

## The Agent Types

Each definition lists the tools it leaves out under `disallowedTools`, and a `model` on an `Agent` call outranks the one a definition names, so a launch names none. A file added mid-session can be launched from the next turn.

| **Type** | **Model** | **Work** |
|---|---|---|
| `builder` | Opus, with `experimental.cacheTtl` holding its prompt cache for an hour unless a subscription draws usage credits | *Builds one issue under `/build --no-user` and stops at its commit* |
| `graybeard` | Opus | *Reviews one committed SHA through one lens and edits nothing* |
| `board` | Opus | *Builds one round of takes for a visual decision on the real component and views each render* |
| `lookup` | Sonnet, with `omitClaudeMd` | *Covers a lookup, a sweep, a log or CI read, a link or citation check, and a read-only audit* |
| `mover` | Sonnet, with `omitClaudeMd` | *Moves named files and rewrites each reference to them* |

## The Hooks Package

`.claude/hooks/` is a flat Python package that the repository's own manifest and lockfile cover, so it declares no manifest, no lockfile, no mise config, and no virtual environment of its own. `dev-mode-dirs` in `pyproject.toml` puts `.claude` on the path of every interpreter of the environment and `[tool.pytest].pythonpath` puts it ahead of `tests`, which makes `hooks` importable without installing it. `tree-sitter` and `tree-sitter-bash` sit in the dev group, and the tests live under `tests/hooks/` beside the rest of the suite.

| **Piece** | **What It Does** |
|---|---|
| `.claude/settings.json` | Runs `"$CLAUDE_PROJECT_DIR/.claude/hooks/hook.sh"` for every hook event, where Claude Code sets that variable to the directory the session started in, so a session started at the parent level reaches the script through the link that sits there and one started in a worktree reaches its own copy |
| `hook.sh` | Reads the payload's own top-level `cwd` through `jq`, which macOS 15 and later ship and GitHub's runners carry. It looks for `jq` in `/usr/bin` first, so the read skips a mise shim that would load mise's config on every call. It takes the checkout holding that `cwd` as the nearest directory at or above it carrying a `.git` entry rather than running `git rev-parse`, since `/usr/bin/git` on macOS is a launcher that costs about 15 ms of each call. It falls back to the checkout the script itself sits in when `jq` is absent, the `cwd` sits in no checkout, or the payload names none. Where that checkout carries a `hook.sh` that differs from this one, such as a worktree at an older commit, the script runs `mise -C <checkout> run --skip-tools hooks:hook \|\| exit 1` there, so that checkout's own task starts its hooks. `--skip-tools` skips mise's check of the global toolset before the task, which saves about 40 ms of each call. Otherwise the script enters the checkout and exports each variable the `[env]` block of its `.mise/config.toml` declares, reading `{{config_root}}` as the checkout and replacing any value the session already set as `mise run` does. It then runs `.venv/bin/python -m hooks.route \|\| exit 1`, which starts neither mise nor uv. On either route `\|\| exit 1` turns a failed hook into a non-blocking error rather than a block on every call it matches, since only an exit status of 2 blocks one |
| The `[env]` block in `.mise/config.toml` | Points the ledger at `.cache/ledger`, with `hook.sh` reading each value from the block rather than repeating it |
| `dev-mode-dirs` in `pyproject.toml` | Puts `.claude` on the import path of every interpreter of the environment, since the package is reached by path rather than installed, through the `.pth` file the editable install writes |
| The `hooks:hook` task in `.mise/config.toml` | Runs `hooks.route` as a module through `uv run --no-sync` under the same `[env]` block, for a `hook.sh` in another checkout whose bytes differ from this checkout's copy, including an older one that reaches every checkout through this task |
| `route.py` | Holds `main`, which reads each payload as a `Request` and passes it to the module `advice.toml` names for its event and tool |
| `advice.toml` | Every advisory, every denial reason, the routing table, the ordered path rules, the `[form]` lists a commit subject draws on, and the `[scratch]` limits the sweep reads, each written once |
| `command.scm` | The tree-sitter query capturing each command, the destination of each writing redirection, and each heredoc body, in the format tree-sitter's own tooling reads |
| `protocol.py` | Declares the records the hooks share as frozen dataclasses. `Request` and the `Arguments` block inside it declare every field a hook reads off the payload beside the default each takes when Claude Code leaves it out, and `parsed` checks each field's type. `Advice` validates the whole of `advice.toml` on the first read, so a malformed entry fails there rather than as a missing key inside a running hook. `Verdict` renders its own reply, `Route` names the module for one event and tool, `Rule` matches one path pattern, `Form` names each part of the conventional form a commit message lacks, `Scratch` holds the limits the sweep reads, and `Ledger` shows each advisory once per session and agent, with `session.py` clearing the main agent's ledger when a session restarts after a compaction or a clear and `Advice.repeated` naming the advisories a reply carries every time. `Handoff` reads the handoff folder beside a session's transcript, and `Clear` holds the record of a session's last clear that `session.py` writes there and `skills.py` reports on every `/handoff` |
| `shell.py` | Reads a `Bash` command through tree-sitter's bash grammar into the `Script` record, and `Git.from_argv` in `git.py` and `Gh.from_argv` in `gh.py` read each `git` and `gh` call out of that record's commands, with `Git.message` reading the message of a commit, so a quoted string, or a heredoc no shell reads, that names a denied command is not taken for running it. It reads past each wrapper the `Wrapper` record declares and each launch the `Launcher` record declares, such as `mise exec`, `uv run`, and `uvx`, and finds the program a shell or Python runs through the `Interpreter` record, all three reading the options their `Usage` from `options.py` declares, as the `Pflag` record in `gh.py` reads each `gh` command's, so a command behind `sudo -u root`, `timeout -s KILL 30`, `mise -C . x --`, `uv run --color never`, an `env -S` string, or `bash -c` is checked against the same rules |
| `paths.py` | Declares `Build`, which reads a build's log under `.cache/build/` for each step a `--no-user` build has not completed ahead of its `/commit`, and `Checkout`, which resolves the repository root from the module's own location beside the workspace above it, finds the checkout holding a path and reads whether a merge is in progress there, names the skills directory a skill brief sits under, and expands a written word into an absolute path. `Checkout.linking` names each `#N` that `unlinked` finds without its link in a write to the decisions queue or a handoff file, for the `links` advisory the `files` and `bash` hooks add. `Checkout` matches a written file against the rules in `advice.toml` by trying the worktree beside this checkout that holds the file, then this checkout itself where no worktree beside it holds the file, then the workspace above them both, so a file written through `Bash` gets the same advisory as one written through `Edit` and a file written into a sibling worktree matches every rule. A test points its `repository` classmethod at a directory it owns exactly as `tests/conftest.py` points `Store.repository` |
| `sweep.py` | Clears the project's scratch under `/tmp` whenever a session starts and whenever a turn ends, removing in a detached process every entry renamed to end in `.junk` and every entry holding no file changed in three days. When a session starts on a data volume below the floor the `[scratch]` table sets, it names the largest scratch entries beside their sizes, measured through one `du` call, and then each worktree's build folders. `bash.py` denies every `rm`, so finished scratch is renamed rather than removed |
| `window.py` | Answers `UserPromptSubmit`, which a typed prompt, a wakeup, a background subagent's report, and a peer's message each send, by reading the input token counts of the last assistant message from the tail of the session's transcript and telling the session to suggest `/handoff` once the context fills half of its window and again at 60 percent, staying silent wherever the transcript carries no usage |
| `tests/hooks/` | A module per hook, plus the parser, ledger, advice, and settings checks, each case naming what its input must produce |

After changing a hook, run `mise test` and `mise lint` from the worktree, because a failing hook reports a non-blocking error and lets every call through unchecked. An edit to `.claude/settings.json` reaches running sessions at once, and an edit to a module, to `advice.toml`, or to `command.scm` reaches them on the next call, since the package is read out of the worktree rather than installed.
