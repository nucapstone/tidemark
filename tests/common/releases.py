"""
Holds `Releasing`, the type of the function the `released` fixture returns,
which answers the `gh release list`, `gh release view`, and `gh release
download` a seed runs, beside `viewed`, the JSON `gh release view` prints
for a release carrying the tars given, and `tarred`, which packs a store's
directories into the tar a release carries for them, or its pieces, under
the stand-in `CREDIT`.
"""

from collections.abc   import Callable, Iterable, Mapping, Sequence
from datetime          import UTC, datetime, timedelta
from hashlib           import sha256
from json              import dumps
from pathlib           import Path
from pytest_subprocess import FakeProcess

from tidemark.storage.releases import Credit, Pack

CREDIT = Credit(
    cut      = "This tar holds what a test packed.",
    producer = "The data are a test's own.",
    quoted   = ("Use them freely.",),
    source   = "a test",
    terms    = "https://example.org/terms"
)
"""
The credit every tar `tarred` writes carries, in place of its source's own.
"""

type Releasing = Callable[..., FakeProcess]


def tarred(pack: Pack, *within: Path, directory: Path, root: Path) -> list[Path]:
    """
    Packs every file under each of `within` into the tar of `pack` in
    `directory`, each under its path below `root`, as `tidemark pack` packs
    a store's `data/`.

    Returns:
        The tar, or its pieces in order, as `Pack.write` writes them.
    """
    files: Iterable[Path] = (
        path for folder in within for path in folder.rglob("*") if path.is_file()
    )

    return pack.write(files, credit=CREDIT, directory=directory, root=root)


def viewed(
    carried : Mapping[Pack, Sequence[Path]],
    *,
    days    : int,
    digest  : str | None = None,
    tag     : str        = "0.4.0"
) -> str:
    """
    Writes what `gh release view --json assets,publishedAt,tagName` prints
    for release `tag`, published `days` days before now, carrying each file
    of each tar in `carried`, the tar or its pieces, under the file's own
    name with the SHA-256 digest of its bytes, or `digest` where a case
    names another.
    """
    return dumps(
        {
            "assets": [
                {
                    "digest" :
                        digest or f"sha256:{sha256(path.read_bytes()).hexdigest()}",
                    "name"   : path.name
                }
                for paths in carried.values()
                for path in paths
            ],

            "publishedAt":
                f"{datetime.now(UTC) - timedelta(days=days):%Y-%m-%dT%H:%M:%SZ}",

            "tagName": tag
        }
    )
