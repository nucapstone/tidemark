"""
Pins what the `workspace:link` task links into the directory holding every
worktree, what it leaves out of it, what stops it short of linking anything,
and what the `workspace` check in `mise doctor project` reports before and
after it runs.

Each case reads the shell body out of `.mise/config.toml` and runs it
through `/bin/sh`, so a case cannot drift from the declaration it is about.
"""

from common.hooks import ROOT
from os           import environ
from pathlib      import Path
from pytest       import mark, param
from shutil       import rmtree
from subprocess   import CompletedProcess, run as spawn
from tomllib      import loads as from_toml

CONFIG = from_toml((ROOT / ".mise" / "config.toml").read_text(encoding="utf-8"))
CHECK  = CONFIG["doctor"]["checks"]["workspace"]["run"]
LINK   = CONFIG["tasks"]["workspace:link"]["run"]
PIECES = ["hooks", "settings.json", "skills"]


def checkout(parent: str, under: Path, *, slug: str = "24-slug") -> Path:
    """
    Returns a checkout laid out beneath `parent`, carrying the `.claude`
    pieces the task links beside the `CLAUDE.md` it leaves out.

    Args:
        parent : The name of the directory the checkout sits in.
        under  : The directory the layout is built inside.
        slug   : The name of the checkout's own directory.
    """
    claude = under / parent / slug / ".claude"
    (claude / "hooks").mkdir(exist_ok=True, parents=True)
    (claude / "skills").mkdir(exist_ok=True)

    for name in ("CLAUDE.md", "settings.json"):
        (claude / name).write_text("", encoding="utf-8")

    return claude.parent


def links(under: Path) -> list[tuple[str, Path]]:
    """
    Returns the name of each link in the entry at the workspace root beside
    the path that link resolves to, in name order.

    Args:
        under: The workspace the entry sits at the root of.
    """
    return [
        (path.name, path.resolve())
        for path in sorted((under / ".claude").iterdir())
    ]


def shell(body: str, cwd: Path) -> CompletedProcess:
    """
    Runs `body` through `/bin/sh` from `cwd`, with `MISE_PROJECT_ROOT`
    naming that directory the way mise names it, and returns the finished
    process.
    """
    return spawn(
        ["/bin/sh", "-c", body],
        capture_output = True,
        cwd            = str(cwd),
        env            = dict(environ) | {"MISE_PROJECT_ROOT": str(cwd)},
        text           = True
    )


def test_the_doctor_check_fails_an_entry_whose_worktree_is_gone(tmp_path: Path):
    """
    Pins that the check fails once the worktree the entry links into is
    removed, since the `.claude` left at the workspace root still stands
    while every link inside it reaches a checkout that is no longer there.
    """
    shell(LINK, checkout("worktrees", tmp_path))
    rmtree(tmp_path / "worktrees" / "24-slug")

    assert shell(
        body = CHECK,
        cwd  = checkout("worktrees", tmp_path, slug="28-other")
    ).returncode == 1


def test_the_task_leaves_material_already_in_the_entry_alone(tmp_path: Path):
    """
    Pins that a file already sitting in the entry stays where it is, since
    the workspace root is a directory a developer keeps their own material
    in rather than one the task owns.
    """
    (tmp_path / ".claude").mkdir()
    (tmp_path / ".claude" / "notes.md").write_text("kept", encoding="utf-8")

    assert shell(LINK, checkout("worktrees", tmp_path)).returncode == 0
    assert (tmp_path / ".claude" / "notes.md").read_text(encoding="utf-8") == "kept"


def test_the_task_links_no_instructions(tmp_path: Path):
    """
    Pins that the entry carries no `CLAUDE.md`, since Claude Code loads an
    ancestor one into every session below it.
    """
    shell(LINK, checkout("worktrees", tmp_path))

    assert not (tmp_path / ".claude" / "CLAUDE.md").exists()


def test_the_task_links_the_pieces_a_session_above_the_worktrees_reads(tmp_path: Path):
    """
    Pins that the task puts each piece at the workspace root as a link into
    the checkout it ran in, so a session started there reads that checkout's
    own copies.
    """
    worktree = checkout("worktrees", tmp_path)

    assert shell(LINK, worktree).returncode == 0

    assert links(tmp_path) == [
        (piece, worktree / ".claude" / piece) for piece in PIECES
    ]


def test_the_task_repoints_an_entry_another_worktree_made(tmp_path: Path):
    """
    Pins that a second run moves each link onto the checkout it ran in
    rather than writing inside the link already there, so the task points
    each link at the checkout it ran in.
    """
    second = checkout("worktrees", tmp_path, slug="28-other")

    assert (
        shell(LINK, checkout("worktrees", tmp_path)).returncode,
        shell(LINK, second).returncode
    ) == (0, 0)
    assert links(tmp_path) == [(piece, second / ".claude" / piece) for piece in PIECES]


def test_the_task_stops_in_a_plain_clone(tmp_path: Path):
    """
    Pins that a checkout sitting in no `worktrees` directory stops and says
    why rather than writing an entry two levels above itself, since nothing
    sits above a plain clone to link into.
    """
    stopped = shell(LINK, checkout("checkouts", tmp_path))

    assert (
        stopped.returncode,
        "not a worktree of a bare clone" in stopped.stderr
    ) == (1, True)
    assert not (tmp_path / ".claude").exists()


def test_the_task_stops_on_a_directory_where_a_link_belongs(tmp_path: Path):
    """
    Pins that a real directory sitting where a link belongs stops the
    task and names the piece to move aside, since `ln` would otherwise put
    the link inside it and exit zero, leaving a session started above the
    worktrees reading nothing.
    """
    (tmp_path / ".claude" / "skills").mkdir(parents=True)

    stopped = shell(LINK, checkout("worktrees", tmp_path))

    assert (
        stopped.returncode,
        "A skills directory already sits in" in stopped.stderr
    ) == (1, True)
    assert not (tmp_path / ".claude" / "skills" / "skills").exists()


@mark.parametrize(
    ("parent", "linked", "status"),
    [
        param("worktrees", True, 0, id="a-worktree-whose-workspace-is-linked"),
        param("worktrees", False, 1, id="a-worktree-whose-workspace-is-not"),
        param("checkouts", False, 0, id="a-plain-clone")
    ]
)
def test_the_doctor_check_passes_only_where_an_entry_is_wanted(
    linked   : bool,
    parent   : str,
    status   : int,
    tmp_path : Path
):
    """
    Pins that the check fails a worktree whose workspace carries no entry
    and passes a plain clone, so a single checkout never fails for something
    it has no place to put.
    """
    root = checkout(parent, tmp_path)

    if linked:
        shell(LINK, root)

    assert shell(CHECK, root).returncode == status
