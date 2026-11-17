"""
Pins the verdict `hooks.files` returns for a file at each place in the
repository and in the untracked trees beside it, through `Edit` and `Write`
alike and through `NotebookEdit`.

Each case names a path relative to the `checkout` fixture rather than
building its own root, so one fixture sets what the hooks resolve against
and a case states only the place it is about.
"""

from common.hooks import Payload, Project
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


QUEUE = Path(".cache") / "decisions"
LINK  = "https://github.com/nucapstone/tidemark"


@mark.parametrize(("tool", "field"), [("Edit", "new_string"), ("Write", "content")])
@mark.parametrize(
    ("text", "named"),
    [
        param("Merge #12 first", ["`#12`"], id="bare-number"),
        param("#12 then #34, then #12", ["`#12`", "`#34`"], id="each-number-once"),
        param(f"#12 {LINK}/pull/34", ["`#12`"], id="another-number-linked"),
        param(f"#12 {LINK}/pull/12", [], id="pull-request-linked"),
        param(f"{LINK}/issues/12 (#12)", [], id="issue-link-before"),
        param(f"#12\n{LINK}/issues/12", ["`#12`"], id="link-on-another-line"),
        param("nucapstone/fall-2026#3", [], id="another-repository"),
        param("## 12 Open Items\n#Heading", [], id="markdown-heading"),
        param("&#38; and #x", [], id="entity-and-word"),
        param(f"#1 {LINK}/pull/12", ["`#1`"], id="longer-number-linked"),
        param("##12 and #12ab", [], id="doubled-hash-and-word-suffix")
    ]
)
@mark.parametrize("name", ["pending.md", "merge-order.md"])
def test_files_names_each_unlinked_number_in_the_decisions_queue(
    field     : str,
    name      : str,
    named     : list[str],
    text      : str,
    tool      : str,
    workspace : Path
):
    """
    Pins the `links` advisory naming each number written without its link in
    the decisions queue and the merge order, whichever tool writes it, and
    no advisory for a number linked on its own line, another repository's
    reference, a heading, or an entity.
    """
    written = workspace / QUEUE / name
    payload = Payload.tool_call(tool, {"file_path": str(written), field: text})
    linked  = Verdict.naming("links", named, "These numbers carry no link:")

    assert payload.verdict() == linked


@mark.parametrize(
    ("row", "replaced", "named"),
    [
        param(f"| #12 open | {LINK}/pull/12 |", "#12 open", [], id="linked-row"),
        param("| #12 open | next |", "#12 open", ["`#12`"], id="unlinked-row"),
        param(f"| {LINK}/pull/12 |", "#12 open", ["`#12`"], id="replaced-absent")
    ]
)
def test_files_checks_each_whole_line_an_edit_leaves_in_the_queue(
    named     : list[str],
    replaced  : str,
    row       : str,
    workspace : Path
):
    """
    Pins that an `Edit` to the decisions queue is checked on each line it
    touches as the line reads after the edit, so a number whose link sits
    elsewhere on its row takes no advisory, and that the replacement is
    checked alone where the file does not hold the text it replaces.
    """
    written = workspace / QUEUE / "pending.md"
    written.parent.mkdir(parents=True)
    written.write_text(f"date | worktree\n{row}\n")
    payload = Payload.tool_call(
        "Edit",
        {"file_path": str(written), "new_string": "#12 merged", "old_string": replaced}
    )

    assert payload.verdict() == Verdict.naming(
        "links",
        named,
        "These numbers carry no link:"
    )


@mark.parametrize("name", ["tidemark.md", ".tidemark.md.tmp"])
def test_files_names_each_unlinked_number_in_a_handoff_file(
    name    : str,
    project : Project
):
    """
    Pins the `links` advisory for the handoff file and for the temporary
    copy `/handoff` writes before moving it into place.
    """
    payload = Payload.tool_call(
        "Write",
        {"content": "| PR #7 | open |", "file_path": str(project.folder / name)},
        transcript_path = str(project.transcript)
    )

    assert payload.verdict() == Verdict.naming(
        "links",
        ["`#7`"],
        "These numbers carry no link:"
    )


def test_files_names_no_number_outside_the_queue_and_the_handoff_folder(
    workspace: Path
):
    """
    Pins that a bare number in a published page, in a Markdown file at the
    workspace's `.cache/`, and in a non-Markdown file in the queue folder
    takes no `links` advisory.
    """
    verdicts = [
        Payload.tool_call("Write", {"content": "#12", "file_path": str(path)}).verdict()
        for path in (
            workspace / "worktrees" / "24-slug" / "docs/pages/index.md",
            workspace / ".cache" / "notes.md",
            workspace / QUEUE / "pending.json"
        )
    ]

    assert [verdict.advice for verdict in verdicts] == [("published",), (), ()]
