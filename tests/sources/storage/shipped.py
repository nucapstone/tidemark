"""
Pins `Shipped`, finding each file a commit holds under `src/tidemark/` at
the path that commit keeps it, in real repositories whose tags keep one file
in different folders, and `Worktrees`, the worktrees of a plain clone and of
a bare one beside the folder they share.
"""

from common.clones import tagging
from pathlib       import Path
from pytest        import fixture, mark, param
from subprocess    import run

from tidemark.sources.storage.shipped import Shipped, Worktrees

pytestmark = mark.reads()


@fixture
def moved(tmp_path: Path) -> Path:
    """
    Makes a repository tagging one file before and after the subpackages
    moved, each tag holding its own bytes and a file outside the package.

    Returns:
        The repository's folder.
    """
    tagging(
        tmp_path,
        {"src/tidemark/swot/parts.json": b"before", "tests/parts.json": b"tests"},
        "1.1.0"
    )
    tagging(
        tmp_path,
        {"src/tidemark/sources/swot/manifests/parts.json": b"after"},
        "1.3.0"
    )

    return tmp_path


@mark.parametrize(
    "ref, path, held",
    [
        param("1.1.0", "src/tidemark/swot/parts.json", b"before", id="before the move"),
        param(
            "1.3.0",
            "src/tidemark/sources/swot/manifests/parts.json",
            b"after",
            id = "after the move"
        ),
        param(
            "HEAD",
            "src/tidemark/sources/swot/manifests/parts.json",
            b"after",
            id = "the head by default"
        )
    ]
)
def test_a_file_is_found_at_the_path_its_commit_keeps_it(
    held  : bytes,
    moved : Path,
    path  : str,
    ref   : str
):
    """
    Asserts that one name finds the file at the path each commit keeps it,
    among the files under `src/tidemark/` alone, and reads the bytes that
    commit holds.
    """
    shipped = Shipped(checkout=moved, ref=ref)

    assert (shipped.paths["parts.json"], shipped.read("parts.json")) == (path, held)


@mark.parametrize(
    "ref, name",
    [
        param("1.3.0", "looks.parquet", id="no such file"),
        param("9.9.9", "parts.json", id="no such commit")
    ]
)
def test_a_file_the_commit_lacks_reads_as_nothing(moved: Path, name: str, ref: str):
    """
    Asserts that a name the commit holds no file under, and a commit git
    cannot read, each read as nothing rather than raising.
    """
    assert Shipped(checkout=moved, ref=ref).read(name) == b""


@mark.parametrize("bare", [param(False, id="plain"), param(True, id="bare")])
def test_the_worktrees_of_a_clone_share_the_folder_above_its_git_directory(
    bare     : bool,
    tmp_path : Path
):
    """
    Asserts that each worktree of a plain clone and of a bare one is listed,
    the bare clone's own folder left out and a removed worktree's folder
    passed over, beside the folder holding the git directory they share,
    which is the plain clone's own checkout and the folder above the bare
    one.
    """
    tagging(origin := tmp_path / "origin", {"a.txt": b"a"}, "1.0.0")
    root = tmp_path / "project"

    if bare:
        run(["git", "clone", "--quiet", "--bare", origin, root / ".bare"], check=True)
        git = root / ".bare"
    else:
        run(["git", "clone", "--quiet", origin, root], check=True)
        git = root

    worktrees = [root / "worktrees" / name for name in ("7-first", "8-gone")]
    for worktree in worktrees:
        run(
            ["git", "worktree", "add", "--quiet", "-b", worktree.name, worktree],
            check = True,
            cwd   = git
        )
    worktrees[1].rename(tmp_path / "moved")

    assert Worktrees.read(worktrees[0]) == Worktrees(
        paths = (*([] if bare else [root.resolve()]), worktrees[0].resolve()),
        root  = root.resolve()
    )


@mark.parametrize(
    "dot",
    [
        param(None, id="no git"),
        param("gitdir: /gone/.bare/worktrees/7-gone\n", id="a git directory gone")
    ]
)
def test_a_folder_git_reads_no_clone_in_is_its_own_worktree(
    dot      : str | None,
    tmp_path : Path
):
    """
    Asserts that a folder git reads no clone in, holding no `.git` or a
    `.git` file naming a git directory that no longer exists, stands as its
    own only worktree and its own root.
    """
    if dot:
        (tmp_path / ".git").write_text(dot, encoding="utf-8")

    assert Worktrees.read(tmp_path) == Worktrees(paths=(tmp_path,), root=tmp_path)
