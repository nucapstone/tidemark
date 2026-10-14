"""
Holds `Releasing`, the type of the function the `released` fixture returns,
which answers the `gh release view` and `gh release download` a seed runs,
beside `viewed`, the JSON `gh release view` prints for a release carrying
the tars given, and `tarred`, which packs a store's directories into the tar
a release carries for them.
"""

from collections.abc   import Callable, Iterable, Mapping
from datetime          import UTC, datetime, timedelta
from hashlib           import sha256
from json              import dumps
from pathlib           import Path
from pytest_subprocess import FakeProcess

from tidemark.storage.releases import Pack

type Releasing = Callable[..., FakeProcess]


def tarred(pack: Pack, *within: Path, directory: Path, root: Path) -> Path:
    """
    Packs every file under each of `within` into the tar of `pack` in
    `directory`, each under its path below `root`, as `tidemark pack` packs
    a store's `data/`.
    """
    files: Iterable[Path] = (
        path for folder in within for path in folder.rglob("*") if path.is_file()
    )

    return pack.write(files, directory=directory, root=root)


def viewed(
    carried : Mapping[Pack, Path],
    *,
    days    : int,
    digest  : str | None = None
) -> str:
    """
    Writes what `gh release view --json assets,publishedAt,tagName` prints
    for release `0.4.0`, published `days` days before now, carrying each
    tar in `carried` under its asset's name with the SHA-256 digest of its
    bytes, or `digest` where a case names another.
    """
    return dumps(
        {
            "assets": [
                {
                    "digest" :
                        digest or f"sha256:{sha256(path.read_bytes()).hexdigest()}",
                    "name"   : pack.asset
                }
                for pack, path in carried.items()
            ],

            "publishedAt":
                f"{datetime.now(UTC) - timedelta(days=days):%Y-%m-%dT%H:%M:%SZ}",

            "tagName": "0.4.0"
        }
    )
