"""
Holds `Releasing`, what the `released` fixture returns, which answers the
`gh release list`, `gh release view`, and `gh release download` a seed
runs, beside the listing of the open milestones, and reads back the calls it
answered, beside `viewed`, the JSON `gh release view` prints for a release
carrying the tars given, each file uploaded, and `tarred`, which packs a
store's directories into the tar a release carries for them, or its pieces.
`packed` writes the files `PIECED` names, or any others, into `data/packs/`
as a pack leaves them, and `uploaded` writes the entry the release listing
gives a draft's file of the same name.
"""

from collections       import deque
from collections.abc   import Iterable, Mapping, Sequence
from contextlib        import ExitStack
from dataclasses       import dataclass, field
from datetime          import UTC, datetime, timedelta
from hashlib           import sha256
from json              import dumps
from pathlib           import Path
from pytest            import MonkeyPatch
from pytest_subprocess import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from shutil  import copyfile
from tarfile import ReadError, open as opened

from tidemark.sources.storage.oci import (
    DataPins, LayerDescriptor, OciLayout, PACK_LAYER_MEDIA_TYPE, SnapshotManifest
)
from tidemark.sources.storage.releases import Milestone, Pack, Release
from tidemark.sources.storage.store    import Store

PIECED = (
    *(pack.asset for pack in Pack if pack is not Pack.SWOT_UNSMOOTHED),
    f"{Pack.SWOT_UNSMOOTHED.asset}.1",
    f"{Pack.SWOT_UNSMOOTHED.asset}.2",
    Release.notice
)
"""
The files `tidemark pack` writes into `data/packs/` with the Unsmoothed tar
in two pieces and every other tar whole.
"""


@dataclass
class Releasing:
    """
    Answers the `gh release list`, `gh release view`, and `gh release
    download` a seed runs through `fp`, beside the `gh api` listing the
    open milestones, each call registering its releases in a context of
    `stack` stacked over every earlier one, so it answers first, and keeping
    the context it registered last, whose calls a case reads back through
    `calls`.
    """

    fp       : FakeProcess
    patch    : MonkeyPatch
    stack    : ExitStack
    contexts : list[FakeProcess] = field(default_factory=list)

    def __call__(
        self,
        *,
        carried : Mapping[Pack, Sequence[Path]] = {},
        days    : int        = 2,
        digest  : str | None = None,
        opened  : Sequence[str] | None          = (),
        others  : Mapping[Pack, Sequence[Path]] = {},
        refused : str | None      = None,
        skipped : tuple[str, ...] = ()
    ):
        """
        Registers the published releases `skipped` names, newest first and
        carrying the tars `others` names alone, then release `0.4.0` where
        `carried` names a tar, published `days` days ago and carrying each
        tar `carried` names, whole or in pieces, each file of `carried`
        or `others` downloaded alone as the one given of its name, into
        the folder `--dir` names or to the standard output `--output -`
        names, and listed under the digest `digest` names or its own, or
        the listing as one `gh` refuses with the line `refused` names, each
        answering once for every tar a command can seed from, and the open
        milestones as titled in `opened`, a page apiece, or their listing as
        one `gh` refuses where `opened` is `None`.
        """
        process = self.stack.enter_context(self.fp.context())
        process.allow_unregistered(True)
        tags = [*skipped, *(["0.4.0"] if carried else [])]

        process.register(
            ["gh", "release", "list", self.fp.any()],
            occurrences = len(Pack),
            returncode  = int(refused is not None),
            stderr      = refused or "",
            stdout      = dumps(
                [
                    {"publishedAt": "2026-10-20T00:00:00Z", "tagName": tag}
                    for tag in tags
                ]
            )
        )
        for tag in tags:
            process.register(
                ["gh", "release", "view", tag, self.fp.any()],
                occurrences = len(Pack),
                stdout      = viewed(
                    carried = carried if tag == "0.4.0" else others,
                    days    = days,
                    digest  = digest,
                    tag     = tag
                )
            )
        process.register(
            ["gh", *Milestone.listing()],
            occurrences = len(Pack),
            returncode  = int(opened is None),
            stderr = "error connecting to api.github.com" if opened is None else "",
            stdout = dumps(
                [
                    [
                        {
                            "description" : None,
                            "number"      : number,
                            "title"       : title
                        }
                    ]
                    for number, title in enumerate(opened or ())
                ]
            )
        )
        files = {
            path.name: path
            for paths in [*carried.values(), *others.values()]
            for path in paths
        }
        for name, path in files.items():
            process.register(
                [
                    "gh", "release", "download",
                    self.fp.any(max=1, min=1),
                    "--output", "-", "--pattern", name,
                    self.fp.any()
                ],
                occurrences = len(Pack),
                stdout      = path.read_bytes()
            )
        process.register(
            ["gh", "release", "download", self.fp.any()],
            callback        = downloaded,
            callback_kwargs = {"files": files},
            occurrences     = len(files)
        )
        self.contexts.append(process)

    @property
    def calls(self) -> deque[Sequence[str]]:
        """
        Reads each command the context registered last answered, in the
        order they were run.
        """
        return self.contexts[-1].calls

    def snapshot(
        self,
        carried : Mapping[Pack, Sequence[Path]],
        *,
        days    : int = 2,
        tag     : str = "0.4.0"
    ) -> SnapshotManifest:
        """
        Pin local test archives in an OCI layout for a checkout and tag.
        """
        layout = OciLayout()
        layers = []
        for pack, (path,) in carried.items():
            digest, size = layout.put_file(path)
            try:
                with opened(path, "r:zst") as archive:
                    files = [entry.size for entry in archive if entry.isfile()]
            except ReadError:
                files = [size]
            layers.append(
                LayerDescriptor(
                    digest            = digest,
                    files             = len(files),
                    media_type        = PACK_LAYER_MEDIA_TYPE,
                    pack              = str(pack),
                    size              = size,
                    title             = pack.asset,
                    uncompressed_size = sum(files)
                )
            )
        notice = layout.root / "NOTICE.md"
        parts  = layout.root / "parts.json"
        notice.write_bytes(b"notice")
        parts.write_bytes(b"{}")
        snapshot = SnapshotManifest.assembled(
            layers,
            layout      = layout,
            notice_path = notice,
            parts_path  = parts
        )
        snapshot.write()
        pins = DataPins.shipped()
        self.patch.setattr(
            DataPins,
            "at",
            classmethod(lambda cls, ref: pins if ref == tag else None)
        )
        cutoff = datetime.now(UTC) - timedelta(days=days)
        self.patch.setattr(Pack, "_snapshot_cutoff", lambda self: cutoff)
        return snapshot


def downloaded(run: FakePopen, *, files: Mapping[str, Path]):
    """
    Copies the one file `gh release download` names in its `--pattern` into
    the directory it names in its `--dir`.
    """
    name = run.args[run.args.index("--pattern") + 1]

    copyfile(files[name], Path(run.args[run.args.index("--dir") + 1]) / name)


def packed(store: Store, *names: str):
    """
    Writes each of `names` into `data/packs/` under `store` as a file
    holding its own name, as `tidemark pack` leaves a tar or a piece there.
    """
    store.packs.mkdir(exist_ok=True, parents=True)
    for name in names:
        (store.packs / name).write_bytes(name.encode())


def tarred(pack: Pack, *within: Path, directory: Path, root: Path) -> list[Path]:
    """
    Packs every file under each of `within` into the tar of `pack` in
    `directory`, each under its path below `root`, as `tidemark pack` packs
    a store's `data/`.

    Returns:
        The tar, or its pieces in order, as `Tar.write` writes them.
    """
    files: Iterable[Path] = (
        path for folder in within for path in folder.rglob("*") if path.is_file()
    )

    return pack.tar.write(files, directory=directory, root=root)


def uploaded(name: str, **fields: object) -> dict[str, object]:
    """
    Writes the entry the release listing gives a file of a draft uploaded
    whole under `name`, listing the SHA-256 digest of the file `packed`
    writes under that name, with each of `fields` a case gives in place of
    its own.
    """
    return {
        "digest" : f"sha256:{sha256(name.encode()).hexdigest()}",
        "name"   : name,
        "size"   : 1,
        "state"  : "uploaded"
    } | fields


def viewed(
    carried : Mapping[Pack, Sequence[Path]],
    *,
    days    : int,
    digest  : str | None = None,
    tag     : str        = "0.4.0"
) -> str:
    """
    Writes what `gh release view --json assets,publishedAt,tagName` prints
    for release `tag`, published `days` days before the clock the case
    holds, carrying each file of each tar in `carried`, the tar or its
    pieces, under the file's own name with the SHA-256 digest of its bytes,
    or `digest` where a case names another.
    """
    return dumps(
        {
            "assets": [
                uploaded(
                    name   = path.name,
                    digest = digest or f"sha256:{sha256(path.read_bytes()).hexdigest()}"
                )
                for paths in carried.values()
                for path in paths
            ],

            "publishedAt":
                f"{datetime.now(UTC) - timedelta(days=days):%Y-%m-%dT%H:%M:%SZ}",

            "tagName": tag
        }
    )
