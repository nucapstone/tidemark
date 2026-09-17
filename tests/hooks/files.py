"""
Pins the verdict `hooks.files` returns for a file at each place in the
repository and in the untracked trees beside it, through `Edit` and `Write`
alike and through `NotebookEdit`.
"""

from common.hooks import ROOT, SCRATCH, edit
from pathlib      import Path
from pytest       import mark, param

from hooks.files    import run
from hooks.protocol import Verdict

CASES = [
    param(ROOT / ".claude/CLAUDE.md", ("instructions",), id="claude-md"),
    param(ROOT / ".claude/docs/ci.md", ("instructions",), id="agents-reference"),
    param(ROOT / ".claude/skills/build/SKILL.md", ("instructions",), id="skill-file"),
    param(
        ROOT / "src/../.claude/CLAUDE.md",
        ("instructions",),
        id = "claude-md-via-dot-dot"
    ),
    param(ROOT / ".claude/settings.json", ("hooks",), id="settings"),
    param(ROOT / ".claude/hooks/bash.py", ("hooks",), id="hook-module"),
    param(ROOT / ".claude/hooks/advice.toml", ("hooks",), id="hook-advice"),
    param(ROOT / ".claude/hooks/command.scm", ("hooks",), id="hook-query"),
    param(ROOT / "README.md", ("published",), id="readme"),
    param(ROOT / ".github/README.md", ("published",), id="readme-under-github"),
    param(
        ROOT / ".github/CONTRIBUTING.md",
        ("published",),
        id = "contributing-under-github"
    ),
    param(ROOT / "docs/index.md", ("published",), id="site-page"),
    param(ROOT / "LICENSE.md", (), id="license"),
    param(ROOT / "src/tidemark/cache.py", ("python",), id="package-module"),
    param(ROOT / "tests/cache.py", ("python",), id="test-module"),
    param(ROOT / "tests/hooks/bash.py", ("python",), id="hook-test-module"),
    param(ROOT / ".mise/tasks/data/clean", ("tasks",), id="bash-task"),
    param(ROOT / ".mise/tasks/repo/audit.py", ("tasks",), id="python-task"),
    param(ROOT / ".mise/config.toml", ("config",), id="mise-config"),
    param(ROOT / ".github/workflows/ci.yml", ("workflows",), id="workflow"),
    param(
        ROOT / ".github/actions/provision/action.yml",
        ("config",),
        id = "composite-action"
    ),
    param(ROOT / "pyproject.toml", ("config",), id="manifest"),
    param(ROOT / ".gitignore", ("config",), id="gitignore"),
    param(ROOT / "some/thing.yaml", ("config",), id="yaml-config"),
    param(ROOT / ".python-version", ("config",), id="python-version"),
    param(
        ROOT / ".claude/skills/deliver/lint_public_draft.py",
        ("python",),
        id = "script-beside-a-skill"
    ),
    param(SCRATCH / "prototype.py", (), id="scratch-module"),
    param(Path.home() / ".claude/settings.json", (), id="user-settings")
]
NOTEBOOKS = [
    param(ROOT / "nb.ipynb", id="in-repository"),
    param(SCRATCH / "draft.ipynb", id="in-scratch")
]
WORKSPACE = [
    param("docs/unfiled/0.2/gauge-catalog.md", ("unfiled",), id="unfiled-spec"),
    param("docs/class/cadence.md", ("class",), id="class-file"),
    param("docs/papers/watson2011.pdf", (), id="paper")
]


@mark.parametrize("tool", ["Edit", "Write"])
@mark.parametrize(("path", "advice"), CASES)
def test_files_adds_the_advisory_for_the_path(
    advice : tuple[str, ...],
    path   : Path,
    tool   : str
):
    """
    Pins the advisory for a file at each place, whichever tool writes it.
    """
    assert run(edit(path, tool)) == Verdict(advice=advice)


@mark.parametrize(("relative", "advice"), WORKSPACE)
def test_files_adds_the_advisory_for_a_path_above_the_checkout(
    advice    : tuple[str, ...],
    relative  : str,
    workspace : Path
):
    """
    Pins the advisory for the untracked trees that sit beside a bare clone's
    worktrees, which fall outside the repository the rules resolve.
    """
    assert run(edit(workspace / relative, "Edit")) == Verdict(advice=advice)


@mark.parametrize("tool", ["Edit", "NotebookEdit", "Write"])
@mark.parametrize("path", NOTEBOOKS)
def test_files_denies_a_notebook_anywhere(path: Path, tool: str):
    """
    Pins the denial for a notebook, whichever tool writes it.
    """
    assert run(edit(path, tool)) == Verdict(deny="notebook")
