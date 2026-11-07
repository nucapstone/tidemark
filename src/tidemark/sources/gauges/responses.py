"""
Holds `Responses`, the answers the services the station catalog
reads gave its last rebuild, which `tidemark catalog` records under
`data/gauges/catalog/`, `tidemark pack` packs into `catalog.tar.zst`, and
`tidemark catalog --check` seeds from the release `parts.json` names and
rebuilds the catalog from.
"""

from collections.abc import Iterator
from contextlib      import contextmanager
from functools       import cached_property
from pathlib         import Path
from typing          import ClassVar
from urllib.parse    import urlsplit

from tidemark.analysis.geodesy.schemas   import NgsMarks, VdatumConversion
from tidemark.sources.gauges.schemas     import CoopsRecord, CoopsSheet, ErddapRecord, UsgsFetched
from tidemark.sources.services.schemas   import Fetched
from tidemark.sources.services.tapes     import Tape
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.releases   import Credit, Pack, Release, Seeded
from tidemark.sources.storage.store      import Fingerprint, Request, Source, Store


class Responses(Request):
    """
    The answers the catalog's services gave its last rebuild, as a `Tape`
    keeps them.

    `hosts` keeps the answers of each service `docs/licenses.toml` lists the
    tar under, so an answer from any other service stays out of the tar.
    """

    credit: ClassVar[Credit] = Credit(
        cut = (
            "This tar packs the answers the NERACOOS ERDDAP, NOAA's CO-OPS metadata "
            "API, CO-OPS bench mark sheets, the NGS Data Explorer, VDatum, and the "
            "USGS Water Data API gave the last rebuild of Tidemark's station catalog, "
            "as they sent them but for each information table's `actual_range` and "
            "`ancillary_variables` rows, the `self` links and `stormsurge` flags, and "
            "the `timeStamp` the USGS Water Data API writes on each answer, which move "
            "between answers."
        )
    )
    """
    How the recording cuts the tar's files, which `Credit.text` sets above the
    notices `docs/licenses.toml` lists under the tar.
    """

    pack: ClassVar[Pack] = Pack.CATALOG

    hosts: tuple[str, ...] = tuple(
        sorted(
            {
                urlsplit(record.service).netloc
                for record in (
                    CoopsRecord, CoopsSheet, ErddapRecord,
                    NgsMarks, UsgsFetched, VdatumConversion
                )
            }
        )
    )
    """
    The host of each service whose answers the tar holds.
    """

    @cached_property
    def directory(self) -> Path:
        """
        Places the answers beneath the gauges' directory, in a folder no
        gauge's dataset id names.
        """
        return Store().directory(Source.GAUGES) / "catalog"

    @property
    def files(self) -> list[Path]:
        """
        Locates the manifest and the tape's files, each where a rebuild or a
        seed has written it, which `tidemark pack` packs.
        """
        return [
            *Store.records(self.directory),
            *Tape.played(self.directory).files()
        ]

    @property
    def fingerprint(self) -> Fingerprint:
        """
        Reads the fingerprint of `files`, as `Fingerprint.read` reads it.
        """
        return Fingerprint.read(self.directory, self.files)

    @contextmanager
    def recording(self) -> Iterator[Tape]:
        """
        Records the answers of `hosts` to every request in the block,
        writing them beside the manifest once the block ends without
        raising.

        Yields:
            The tape recording them.
        """
        with Fetched.taping(
            Tape(directory=self.directory, hosts=frozenset(self.hosts))
        ) as tape:
            yield tape

        Store.prepare(self.directory, self)
        tape.write()

    @contextmanager
    def replaying(self) -> Iterator[Tape]:
        """
        Holds every request in the block to the answer the directory holds,
        asking no service, as `Fetched.taping` sets out.

        Yields:
            The tape answering them.
        """
        with Fetched.taping(Tape.played(self.directory)) as tape:
            yield tape

    def restored(self, tag: str | None) -> Seeded | None:
        """
        Seeds the answers from the tar the release `tag` names carries.

        Returns:
            What `Pack.seed` returns, or why `gh` read no such release, and
            `None` where no release is named.
        """
        if tag is None:
            return None

        try:
            release = Release.tagged(tag)
        except Unseeded as why:
            return Seeded(pack=self.pack, why=str(why))

        return self.pack.seed(
            lagging = lambda instant: [self],
            release = release,
            take    = lambda chosen, staged: self.seed(staged)
        )

    def seed(self, staged: Path) -> int:
        """
        Moves into `directory` every file a release's tar unpacked under
        `staged` holds for this request, where `Store.matches` reads its
        manifest as recording this request.

        Returns:
            How many answers it moved.
        """
        unpacked = Store().staged(self.directory, staged)

        if not Store.matches(unpacked, self):
            return 0

        Store.prepare(self.directory, self)

        for stale in Tape.played(self.directory).files():
            stale.unlink()

        carried = Tape.played(unpacked)

        for path in carried.files():
            path.replace(self.directory / path.name)

        return len(carried.kinds)
