"""
Pins the verdict `hooks.files` returns for a file at each place in the
repository and in the untracked trees beside it, through `Edit` and `Write`
alike and through `NotebookEdit`.

Each case names a path relative to the `checkout` fixture rather than
building its own root, so one fixture sets what the hooks resolve against
and a case states only the place it is about.
"""

from common.hooks import Payload
from pathlib      import Path
from pytest       import mark, param

from hooks.paths    import Checkout
from hooks.protocol import Verdict

TOOLS = mark.parametrize("tool", ["Edit", "NotebookEdit", "Write"])


@mark.parametrize("tool", ["Edit", "Write"])
@mark.parametrize(
    ("relative", "advice"),
    [
        param(".claude/CLAUDE.md", ("instructions",), id="claude-md"),
        param(".claude/agents/graybeard.md", ("instructions",), id="agent-definition"),
        param(".claude/docs/ci.md", ("instructions",), id="agents-reference"),
        param(".claude/rules/claude-code.md", ("instructions",), id="rules-file"),
        param(".claude/rules/site/kit.md", ("instructions",), id="nested-rules-file"),
        param(".claude/skills/build/SKILL.md", ("instructions",), id="skill-file"),
        param(
            "src/../.claude/CLAUDE.md",
            ("instructions",),
            id = "claude-md-via-dot-dot"
        ),
        param(".claude/settings.json", ("hooks",), id="settings"),
        param(".claude/hooks/bash.py", ("hooks",), id="hook-module"),
        param(".claude/hooks/advice.toml", ("hooks",), id="hook-advice"),
        param(".claude/hooks/command.scm", ("hooks",), id="hook-query"),
        param("README.md", ("published",), id="readme"),
        param(".github/README.md", ("published",), id="readme-under-github"),
        param(
            ".github/CONTRIBUTING.md",
            ("published",),
            id = "contributing-under-github"
        ),
        param(
            ".github/PULL_REQUEST_TEMPLATE.md",
            ("published",),
            id = "pull-request-template"
        ),
        param(
            ".github/ISSUE_TEMPLATE/spec.md",
            ("published",),
            id = "issue-template"
        ),
        param("docs/pages/index.md", ("published",), id="site-page"),
        param("LICENSE.md", (), id="license"),
        param(
            "src/tidemark/sources/storage/store.py",
            ("python",),
            id = "package-module"
        ),
        param("tests/sources/storage/store.py", ("python",), id="test-module"),
        param("tests/hooks/bash.py", ("python",), id="hook-test-module"),
        param(".mise/tasks/data/clean", ("tasks",), id="bash-task"),
        param(".mise/tasks/repo/audit.py", ("tasks",), id="python-task"),
        param(".mise/config.toml", ("config",), id="mise-config"),
        param(".github/workflows/ci.yml", ("workflows",), id="workflow"),
        param(
            ".github/actions/provision/action.yml",
            ("config",),
            id = "composite-action"
        ),
        param("pyproject.toml", ("config",), id="manifest"),
        param(".gitignore", ("config",), id="gitignore"),
        param("some/thing.yaml", ("config",), id="yaml-config"),
        param(".python-version", ("config",), id="python-version"),
        param(
            ".claude/drafts/lint.py",
            ("python",),
            id = "draft-lint-module"
        )
    ]
)
def test_files_adds_the_advisory_for_the_path(
    advice   : tuple[str, ...],
    checkout : Checkout,
    relative : str,
    tool     : str
):
    """
    Pins the advisory for a file at each place, whichever tool writes it.
    """
    assert Payload.edit(checkout.root / relative, tool).verdict() == Verdict(
        advice = advice
    )


@mark.parametrize(
    ("relative", "advice"),
    [
        param("docs/unfiled/gauge-catalog.md", ("unfiled",), id="unfiled-spec"),
        param("docs/class/cadence.md", ("class",), id="class-file"),
        param("docs/papers/watson2011.pdf", (), id="paper")
    ]
)
def test_files_adds_the_advisory_for_a_path_above_the_checkout(
    advice    : tuple[str, ...],
    relative  : str,
    workspace : Path
):
    """
    Pins the advisory for the untracked trees that sit beside a bare clone's
    worktrees, which fall outside the repository the rules resolve.
    """
    assert Payload.edit(workspace / relative).verdict() == Verdict(advice=advice)


def test_files_adds_nothing_for_a_path_beside_the_worktrees(workspace: Path):
    """
    Pins that a file sitting in the directory that holds the worktrees,
    rather than inside one of them, takes no advisory, since it is in no
    checkout and matches none of the rules the workspace declares.
    """
    assert Payload.edit(workspace / "worktrees" / "README.md").verdict() == Verdict()


@mark.parametrize(
    ("relative", "advice"),
    [
        param("pyproject.toml", ("config",), id="the-manifest"),
        param("docs/pages/index.md", ("published",), id="a-site-page"),
        param(
            "src/tidemark/sources/storage/store.py",
            ("python",),
            id = "a-package-module"
        )
    ]
)
def test_files_matches_a_sibling_worktree_against_the_repository_rules(
    advice    : tuple[str, ...],
    relative  : str,
    workspace : Path
):
    """
    Pins that a file written into another worktree of the same bare clone
    takes the advisory its place inside that worktree earns, under every
    rule the repository declares rather than one of them.
    """
    written = workspace / "worktrees" / "28-other" / relative

    assert Payload.edit(written).verdict() == Verdict(advice=advice)


@TOOLS
def test_files_adds_nothing_outside_every_checkout(scratch: Path, tool: str):
    """
    Pins that a file in a scratch directory and one in the developer's
    own `~/.claude/` each take no advisory, since neither sits under the
    repository or the trees beside it.
    """
    assert (
        Payload.edit(scratch / "prototype.py", tool).verdict(),
        Payload.edit(Path.home() / ".claude/settings.json", tool).verdict()
    ) == (Verdict(), Verdict())


@TOOLS
def test_files_denies_a_notebook_anywhere(
    checkout : Checkout,
    scratch  : Path,
    tool     : str
):
    """
    Pins the denial for a notebook inside the repository and for one in a
    scratch directory, whichever tool writes it.
    """
    denial = Verdict(deny="notebook")
    assert (
        Payload.edit(checkout.root / "nb.ipynb", tool).verdict(),
        Payload.edit(scratch / "draft.ipynb", tool).verdict()
    ) == (denial, denial)


@TOOLS
def test_files_adds_nothing_for_a_payload_naming_no_path(tool: str):
    """
    Pins that a call carrying neither a file path nor a notebook path takes
    no advisory, whichever tool sent it.
    """
    assert Payload.tool_call(tool, {}).verdict() == Verdict()
