"""
Pins the reference pages under `docs/`, covering how a page splices its
generated block out of the prose around it, what it reports when that block
no longer holds the rendered answer, and what a rewrite leaves behind.
"""

from common.files       import rewritten
from cyclopts.docs.base import iterate_commands
from pathlib            import Path
from pytest             import Config, fixture, mark, raises
from shutil             import copytree
from typing             import ClassVar

from tidemark.docs.pages import Commands, Page, Tasks


class Pinned(Page):
    """
    A page whose block is one fixed line, so a test exercises the splice
    without running either generator. It is declared here rather than in
    `pages.py`, so `Page.every` never returns it.
    """

    marker: ClassVar[str] = "pinned"

    @classmethod
    def generated(cls) -> str:
        """
        Renders the one line this page's block holds.

        Returns:
            The fixed answer every test in this module compares against.
        """
        return "the rendered answer"


UNPAIRED_BODIES = mark.parametrize(
    "body",
    [
        "Prose with no markers at all.\n",
        "<!-- pinned -->\nAn opening marker and no closing one.\n",
        "A closing marker and no opening one.\n<!-- /pinned -->\n"
    ],
    ids = ["neither", "opening-only", "closing-only"]
)


def test_a_page_naming_its_own_marker_keeps_that_prose(tmp_path: Path):
    """
    Asserts that a page whose prose names its own marker inline splices on
    the marker's own line rather than on the mention, so a rewrite leaves
    that paragraph and the real marker where they stood.
    """
    written = tmp_path / "self-naming.md"
    written.write_text(
        f"Prose naming `{Pinned.marker}` inline.\n\n"
        "<!-- pinned -->\nthe rendered answer\n<!-- /pinned -->\n\nTail.\n",
        encoding = "utf-8"
    )
    page = Pinned(path=written)

    assert page.line  == 3
    assert page.drift == []

    page.write()

    assert "Prose naming" in page.path.read_text(encoding="utf-8")
    assert "inline."     in page.path.read_text(encoding="utf-8")


@fixture
def discoverable(pytestconfig: Config, trusted: Path) -> Path:
    """
    Copies the task tree into the temporary directory the `trusted` fixture
    entered, so a render made from there reads the repository's own tasks
    and nothing else.

    Returns:
        That directory.
    """
    copytree(pytestconfig.rootpath / ".mise/tasks", trusted / ".mise/tasks")

    return trusted


@fixture
def page(tmp_path: Path) -> Pinned:
    """
    Writes a page carrying hand-written prose on both sides of a block that
    already holds the rendered answer.

    Returns:
        That page, pointed at a file inside `tmp_path`.
    """
    pinned = Pinned(path=tmp_path / "pinned.md")
    pinned.path.write_text(
        f"Prose above the block.\n\n{pinned.opens}\n{pinned.generated()}\n"
        f"{pinned.closes}\n\nProse below the block.\n",
        encoding = "utf-8"
    )

    return pinned


@UNPAIRED_BODIES
def test_rewriting_a_page_missing_its_markers_refuses(body: str, tmp_path: Path):
    """
    Asserts that a rewrite refuses a page carrying fewer than both markers
    rather than replacing the whole body. It names the pair the page needs
    and leaves the file exactly as it stood.
    """
    written = tmp_path / "unpaired.md"
    written.write_text(body, encoding="utf-8")

    with raises(ValueError, match="carries no"):
        Pinned(path=written).write()

    assert written.read_text(encoding="utf-8") == body


def test_every_page_names_the_reference_pages():
    """
    Asserts that the render, the drift check, and the repository audit all
    read the commands page and the tasks page from one list.
    """
    pages = Page.every()

    assert [type(page)     for page in pages] == [Commands, Tasks]
    assert [page.relative  for page in pages] == [
        Path("docs/commands.md"),
        Path("docs/tasks.md")
    ]


def test_every_subcommand_carries_a_worked_example():
    """
    Asserts that the commands page works through every subcommand the app
    registers, since cyclopts renders no examples and a subcommand added
    later would otherwise reach the page with none.
    """
    from tidemark.cli import app

    written    = Commands().path.read_text(encoding="utf-8")
    examples   = written.split("## Worked Examples")[-1]
    registered = [name for name, _ in iterate_commands(app)]

    assert registered
    assert [name for name in registered if f"`tidemark {name}`" not in examples] == []


def test_every_task_group_carries_a_lead_in(pytestconfig: Config):
    """
    Asserts that the hand-written half of the tasks page introduces every
    group its generated half lists, so a group added later reaches the
    page's prose rather than only its block.

    The groups come from the block rather than from `.mise/tasks/`, because
    a task declared inline in `.mise/config.toml` reaches the block without
    a directory of its own.
    """
    path     = pytestconfig.rootpath / "docs/tasks.md"
    lead_ins = (
        path.read_text(encoding="utf-8")
            .partition("## The Groups")[2]
            .partition("## Every Task")[0]
    )
    listed = {
        line.removeprefix("## `").partition(":")[0]
        for line in Tasks(path=path).pieces.block.splitlines()
        if line.startswith("## `")
    }

    assert listed
    assert [
        group for group in sorted(listed) if f"`{group}:` group" not in lead_ins
    ] == []


def test_the_base_page_cannot_be_built(tmp_path: Path):
    """
    Asserts that the base cannot be built at all, since a page that names
    neither a generator nor a marker has no answer to render and nowhere to
    put one.
    """
    with raises(TypeError, match="abstract"):
        Page(path=tmp_path / "base.md")


def test_the_commands_block_carries_no_table_of_contents():
    """
    Asserts that the block leaves out the table of contents cyclopts renders
    by default, which the page's own section heading stands in for and which
    cyclopts renders at a fixed depth whatever heading level it is given.
    """
    assert "Table of Contents" not in Commands.generated()


def test_the_tasks_block_names_a_task_from_each_group(discoverable: Path):
    """
    Asserts that the tasks block reaches every group mise discovers under
    `.mise/tasks/`, rather than one directory of it.

    The groups are read from the copied task tree rather than listed here.
    """
    groups = sorted(
        path.name for path in (discoverable / ".mise/tasks").iterdir() if path.is_dir()
    )
    rendered = Tasks.generated()

    assert groups
    assert [group for group in groups if f"`{group}:" not in rendered] == []


@UNPAIRED_BODIES
def test_a_page_missing_either_marker_reports_the_pair(body: str, tmp_path: Path):
    """
    Asserts that a page carrying fewer than both markers locates no block,
    reports the pair it needs, and reads as starting at its first line.
    """
    written = tmp_path / "unpaired.md"
    written.write_text(body, encoding="utf-8")
    unpaired = Pinned(path=written)

    assert unpaired.pieces is None
    assert unpaired.line   == 1
    assert unpaired.drift  == [unpaired.unpaired]


def stale(page: Pinned):
    """
    Changes the page's block so it no longer matches what its generator
    renders.
    """
    rewritten(page.path, after="a stale", before="the rendered")


def test_a_page_holding_the_rendered_answer_reports_no_drift(page: Pinned):
    """
    Asserts that a page whose block already holds what its generator renders
    reports nothing.
    """
    assert page.drift == []


def test_a_rewrite_keeps_the_prose_on_both_sides(page: Pinned):
    """
    Asserts that rewriting a stale block replaces what sits between the
    markers and leaves every hand-written sentence around it untouched.
    """
    stale(page)
    page.write()
    written = page.path.read_text(encoding="utf-8")

    assert "Prose above the block." in written
    assert "Prose below the block." in written
    assert "a stale answer"     not in written
    assert page.drift              == []


def test_a_second_rewrite_leaves_the_page_unchanged(page: Pinned):
    """
    Asserts that rewriting a page that already holds the rendered answer
    writes it back byte for byte, so a rerun produces no diff to review.
    """
    before = page.path.read_text(encoding="utf-8")
    page.write()

    assert page.path.read_text(encoding="utf-8") == before


def test_a_stale_block_reports_both_sides_of_the_difference(page: Pinned):
    """
    Asserts that a block the generator no longer renders reports the
    committed line and the rendered one.
    """
    stale(page)

    assert "-a stale answer" in page.drift
    assert "+the rendered answer" in page.drift


def test_blank_lines_around_the_block_count_as_drift(page: Pinned):
    """
    Asserts that a page differing from the rendered answer only in the blank
    lines around its block reads as drifted, so a check that passes promises
    a rewrite would change nothing.
    """
    rewritten(
        page.path,
        after  = "\n\nthe rendered answer\n\n",
        before = "the rendered answer"
    )

    assert page.drift == [
        f"{page.path} differs only in the blank lines around its block"
    ]

    page.write()

    assert page.drift == []


def test_the_line_names_where_the_opening_marker_sits(page: Pinned):
    """
    Asserts that a page reports the line its opening marker sits on, counted
    from one, which the repository audit annotates its finding to.
    """
    assert page.line == 3


def test_the_splice_returns_the_page_byte_for_byte(page: Pinned):
    """
    Asserts that joining the three pieces a page splits into, in the order
    the record declares them, returns exactly what the file holds.
    """
    pieces = page.pieces

    assert pieces.above + pieces.block + pieces.rest == page.path.read_text(
        encoding = "utf-8"
    )
