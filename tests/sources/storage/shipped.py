"""
Pins `Shipped`, finding each file a commit holds under `src/tidemark/` at
the path that commit keeps it, in real repositories whose tags keep one file
in different folders.
"""

from common.clones import tagging
from pathlib       import Path
from pytest        import fixture, mark, param

from tidemark.sources.storage.shipped import Shipped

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
