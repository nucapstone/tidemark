"""
Pins the `tidemark render` command, covering what it writes, what it reports
under `--check`, and the status each mode exits with.
"""

from common.cli       import invoke
from common.files     import rewritten
from pathlib          import Path
from pytest           import CaptureFixture, MonkeyPatch, fixture
from syrupy.assertion import SnapshotAssertion

from tidemark.docs.pages import Commands, Page, Tasks


@fixture
def rendering(monkeypatch: MonkeyPatch, tmp_path: Path) -> list[Page]:
    """
    Points every page a render rewrites at a file inside `tmp_path` carrying
    its marker pair with nothing between them.

    The task list here is a fixed string rather than a real render,
    because a render from inside a worktree stops on the developer's own
    `~/.config/mise/config.toml`, which mise meets on the path it walks
    up once the suite has repointed `HOME`. The `trusted` fixture in
    `tests/conftest.py` handles that for the tests that render the real
    list.

    Returns:
        Those pages, in the order the render walks them.
    """
    monkeypatch.chdir(tmp_path)
    pages = [
        page.model_copy(update={"path": Path(page.path.name)})
        for page in Page.every()
    ]

    for page in pages:
        page.path.write_text(
            f"Above.\n\n{page.opens}\n{page.closes}\n\nBelow.\n",
            encoding = "utf-8"
        )

    monkeypatch.setattr(Page, "every", classmethod(lambda cls: pages))
    monkeypatch.setattr(Tasks, "generated", classmethod(lambda cls: "the task list"))

    return pages


def test_a_clean_check_says_every_page_is_current(
    capsys    : CaptureFixture,
    rendering : list[Page]
):
    """
    Asserts that a check run over pages that already hold what their
    generators render says so rather than printing nothing.
    """
    invoke("render")

    assert invoke("render", "--check").code == 0
    assert "Every page is current" in capsys.readouterr().out


def test_render_check_exits_one_on_a_drifted_page(rendering: list[Page]):
    """
    Asserts that `tidemark render --check` exits 1 once a page it has just
    written no longer holds what its generator renders.
    """
    invoke("render")
    rewritten(rendering[0].path, after="tidemark THING", before="tidemark COMMAND")

    assert invoke("render", "--check").code == 1


def test_render_check_reports_a_page_missing_its_markers(
    capsys    : CaptureFixture,
    rendering : list[Page]
):
    """
    Asserts that a check run over a page carrying no marker pair names the
    pair and exits 1, rather than raising the way a rewrite would.
    """
    rendering[0].path.write_text("No markers here.\n", encoding="utf-8")

    assert invoke("render", "--check").code == 1
    assert "carries no" in capsys.readouterr().out


def test_render_check_writes_no_page(rendering: list[Page]):
    """
    Asserts that `--check` reports drift without touching any page, so
    running it against a stale page leaves that page stale.
    """
    before = [page.path.read_bytes() for page in rendering]

    assert invoke("render", "--check").code == 1
    assert [page.path.read_bytes() for page in rendering] == before


def test_render_fills_every_page_and_names_each_one(rendering: list[Page]):
    """
    Asserts that a bare run writes a block into each page and reports the
    path of every page it wrote.
    """
    result = invoke("render")

    assert result.code == 0
    assert [page for page in rendering if str(page.relative) not in result.output] == []
    assert [page for page in rendering if page.drift] == []


def test_render_help_text(snapshot: SnapshotAssertion):
    """
    Asserts that `tidemark render --help` exits zero and prints the help
    text the fixture file holds.
    """
    result = invoke("render", "--help")

    assert result.code == 0
    assert result.output == snapshot


def test_render_refuses_a_page_missing_its_markers(
    capsys    : CaptureFixture,
    rendering : list[Page]
):
    """
    Asserts that a bare run reports a page carrying no marker pair and exits
    1 rather than raising, since a rewrite has nowhere to put the block.
    """
    rendering[0].path.write_text("No markers here.\n", encoding="utf-8")

    assert invoke("render").code == 1
    assert "carries no" in capsys.readouterr().out
    assert rendering[0].path.read_text(encoding="utf-8") == "No markers here.\n"


def test_the_commands_page_renders_the_same_inside_a_run(rendering: list[Page]):
    """
    Asserts that a run writes the block `Commands` renders outside any run.

    cyclopts decides whether to render the app's own usage block from how
    deep its app stack is, and a running subcommand pushes onto that stack,
    so a render made mid-run drops that block and the repository audit would
    report drift against a page that had just been written.
    """
    outside = Commands.generated().strip()

    assert invoke("render").code == 0
    assert rendering[0].pieces.block.strip() == outside == Commands.generated().strip()
