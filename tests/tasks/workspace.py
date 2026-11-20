"""
Pins what the `workspace:link` task links into the `.claude` directory above
the worktrees, what it leaves out of it, what stops it short of linking
anything, and what the `workspace` check in `mise doctor project` reports
before and after it runs.

Each case runs the task out of `.mise/tasks/workspace/link` or the check out
of `.mise/config.toml` as a `Command` inside a `Layout` of checkouts, so a
case cannot drift from the declaration it is about.
"""

from common.hooks import Command, ROOT
from dataclasses  import dataclass
from pathlib      import Path
from pytest       import fixture, mark, param
from shutil       import rmtree

pytestmark = mark.reads()

FOLDERS = ["agents", "hooks", "skills"]
PIECES  = sorted([*FOLDERS, "settings.json"])


@dataclass(frozen=True)
class Layout:
    """
    The directory a case lays its checkouts out in, whose `.claude` entry at
    the root is where the task puts its links.
    """

    root: Path

    @property
    def entry(self) -> Path:
        """
        Names the `.claude` directory at the root, where the task puts its
        links.
        """
        return self.root / ".claude"

    @property
    def links(self) -> list[tuple[str, Path]]:
        """
        Lists each link in the entry by name beside the path it resolves to,
        in name order.
        """
        return [(path.name, path.resolve()) for path in sorted(self.entry.iterdir())]

    def checkout(self, parent: str = "worktrees", slug: str = "24-slug") -> Path:
        """
        Lays a checkout out beneath `parent`, carrying the `.claude` pieces
        the task links beside the `CLAUDE.md` and the `rules` it leaves out.

        Args:
            parent: The name of the directory the checkout sits in.
            slug: The name of the checkout's own directory.
        """
        claude = self.root / parent / slug / ".claude"
        for piece in (*FOLDERS, "rules"):
            (claude / piece).mkdir(exist_ok=True, parents=True)

        for name in ("CLAUDE.md", "settings.json"):
            (claude / name).touch()

        return claude.parent


@fixture
def check() -> Command:
    """
    Reads the `workspace` check in `mise doctor project`.
    """
    return Command.checks()["workspace"]


@fixture
def layout(tmp_path: Path) -> Layout:
    """
    Lays an empty layout out in the case's own directory.
    """
    return Layout(tmp_path)


@fixture
def link() -> Command:
    """
    Reads the `workspace:link` task.
    """
    return Command.read(ROOT / ".mise/tasks/workspace/link")


@mark.parametrize("present", ["agents", "skills"])
def test_the_doctor_check_fails_an_entry_missing_one_link(
    check   : Command,
    layout  : Layout,
    present : str
):
    """
    Pins that the check fails an entry carrying one of the `agents` and
    `skills` links but not the other, since a session started above the
    worktrees then lists either no skill or no `graybeard` until the task
    runs again.
    """
    root = layout.checkout()
    layout.entry.mkdir()
    (layout.entry / present).symlink_to(root / ".claude" / present)

    assert check.ran(root).returncode == 1


def test_the_doctor_check_fails_an_entry_whose_worktree_is_gone(
    check  : Command,
    layout : Layout,
    link   : Command
):
    """
    Pins that the check fails once the worktree the entry links into is
    removed, since the `.claude` left at the workspace root still stands
    while every link inside it reaches a checkout that is no longer there.
    """
    first = layout.checkout()
    link.ran(first)
    rmtree(first)

    assert check.ran(layout.checkout(slug="28-other")).returncode == 1


def test_the_task_leaves_material_already_in_the_entry_alone(
    layout : Layout,
    link   : Command
):
    """
    Pins that a file already sitting in the entry stays where it is, since
    the workspace root is a directory a developer keeps their own material
    in rather than one the task owns.
    """
    layout.entry.mkdir()
    (layout.entry / "notes.md").write_text("kept", encoding="utf-8")

    assert link.ran(layout.checkout()).returncode == 0
    assert (layout.entry / "notes.md").read_text(encoding="utf-8") == "kept"


def test_the_task_links_no_instructions(layout: Layout, link: Command):
    """
    Pins that the entry carries no `CLAUDE.md`, since Claude Code loads an
    ancestor one into every session below it.
    """
    link.ran(layout.checkout())

    assert not (layout.entry / "CLAUDE.md").exists()


def test_the_task_links_the_pieces_a_session_above_the_worktrees_reads(
    layout : Layout,
    link   : Command
):
    """
    Pins that the task puts each piece at the workspace root as a link into
    the checkout it ran in, so a session started there reads that checkout's
    own copies.
    """
    worktree = layout.checkout()

    assert link.ran(worktree).returncode == 0

    assert layout.links == [(piece, worktree / ".claude" / piece) for piece in PIECES]


def test_the_task_repoints_an_entry_another_worktree_made(
    layout : Layout,
    link   : Command
):
    """
    Pins that a call from a second worktree moves each link onto that
    worktree rather than writing inside the link the first call left there.
    """
    second = layout.checkout(slug="28-other")

    assert (
        link.ran(layout.checkout()).returncode,
        link.ran(second).returncode
    ) == (0, 0)
    assert layout.links == [(piece, second / ".claude" / piece) for piece in PIECES]


def test_the_task_stops_in_a_plain_clone(layout: Layout, link: Command):
    """
    Pins that a checkout sitting in no `worktrees` directory stops and says
    why rather than writing an entry two levels above itself, since nothing
    sits above a plain clone to link into.
    """
    stopped = link.ran(layout.checkout("checkouts"))

    assert (
        stopped.returncode,
        "not a worktree of a bare clone" in stopped.stderr
    ) == (1, True)
    assert not layout.entry.exists()


def test_the_task_stops_on_a_directory_where_a_link_belongs(
    layout : Layout,
    link   : Command
):
    """
    Pins that a real directory sitting where a link belongs stops the task
    before it links any piece and names the piece to move aside. Without
    that stop, `ln` would put the link inside the directory and exit zero,
    leaving a session started above the worktrees reading nothing.
    """
    (layout.entry / "skills").mkdir(parents=True)

    stopped = link.ran(layout.checkout())

    assert (stopped.returncode, "skills is not a link" in stopped.stderr) == (1, True)
    assert [path.name for path in layout.entry.iterdir()] == ["skills"]
    assert not (layout.entry / "skills" / "skills").exists()


@mark.parametrize(
    ("parent", "joined", "status"),
    [
        param("worktrees", True, 0, id="a-worktree-whose-workspace-is-linked"),
        param("worktrees", False, 1, id="a-worktree-whose-workspace-is-not"),
        param("checkouts", False, 0, id="a-plain-clone")
    ]
)
def test_the_doctor_check_passes_only_where_an_entry_is_wanted(
    check  : Command,
    joined : bool,
    layout : Layout,
    link   : Command,
    parent : str,
    status : int
):
    """
    Pins that the check fails a worktree whose workspace carries no entry
    and passes a plain clone, so a single checkout never fails for something
    it has no place to put.
    """
    root = layout.checkout(parent)

    if joined:
        link.ran(root)

    assert check.ran(root).returncode == status


def test_the_task_stops_on_a_file_where_a_link_belongs(layout: Layout, link: Command):
    """
    Pins that a real `settings.json` sitting where its link belongs stops
    the task and stays a file, since `ln -sfn` would otherwise replace a
    file a developer keeps in that `.claude` directory.
    """
    layout.entry.mkdir()
    (layout.entry / "settings.json").write_text("{}", encoding="utf-8")

    assert link.ran(layout.checkout()).returncode == 1
    assert not (layout.entry / "settings.json").is_symlink()
