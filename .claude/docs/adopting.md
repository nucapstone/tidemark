# Adopting This Setup

This reference holds the steps a teammate takes to stand `.claude/` up in another project and the material each project rewrites, since the conventions carry over whereas the project facts do not.

## The Steps

1. Install [mise](https://mise.jdx.dev), which provisions the interpreter and uv the hooks read
2. Copy `.claude/` to the root of the receiving project, add `ast-grep-py` to that project's dev group and `pydantic` and `pyyaml` to its dependencies, since the Bash hook reads the draft lint, and point `[tool.pytest].pythonpath` and hatch's `dev-mode-dirs` at `.claude`. Copy `drafts.py` and `lines.py` from `src/tidemark/tooling/repo/` into the receiving package beside a `Frontmatter` rewritten against that project's label registry, then point each import of `tidemark.tooling.repo` in the copied `drafts.py` and in `.claude/hooks/gh.py` at the copied modules
3. Copy `tests/py/hooks/` and `tests/py/common/hooks.py`, point the module names under `tidemark.tooling.repo` in `tests/py/hooks/advice.py` and `tests/py/hooks/gh.py` at the copied modules, then run the suite to confirm the hooks resolve their paths against the new location
4. Rewrite the project-specific material the table below names
5. Open a session and run `/context` to confirm `CLAUDE.md` appears under Memory files

## Parts to Keep or Rewrite

| **Portable As Written** | **Rewrite for the Receiving Project** |
|---|---|
| *`.claude/rules/writing-style.md` and `.claude/rules/code-comments.md`, which are prose and comment conventions rather than project facts* | `.claude/CLAUDE.md`, whose Project Overview, Directory Layout, and Tooling sections describe *Tidemark* alone, and `.claude/rules/kit.md`, whose paths and rules name *Tidemark*'s design kit |
| *The hooks' module layout, its routing table, and its test layout* | The `[[rules]]` and `[[workspace]]` tables in `.claude/hooks/advice.toml`, whose patterns match this repository's directory names |
| *The shape of each skill, meaning its rounds, its gates, and its approval modal* | Every skill's description and argument hint, each naming `tidemark` and its worktree layout |
| *The advisory protocol, which shows each advisory once per session and agent* | The `[context]` and `[deny]` tables in `.claude/hooks/advice.toml`, whose text names this project's tasks, labels, and CI rows |

## The Layout Assumption

The layout assumption worth checking first is the bare clone with worktrees, because `paths.py` reads the workspace two levels above the repository root only when that root sits in a folder named `worktrees`. In an ordinary single checkout that check fails and the `[[workspace]]` rules match nothing, which is correct there, since a plain clone carries none of the parent-level trees those rules describe.
