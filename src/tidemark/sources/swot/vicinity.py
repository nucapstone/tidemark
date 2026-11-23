"""
Holds `Vicinity`, the samples within the search radius of every gauge,
which the `vicinity` step of the analysis graph sets out on every run of
`tidemark run` from a snapshot of the samples table, and which the coasts,
the heights, the selection, and the measurements read from one scan of its
files.
"""

from functools import cached_property
from pathlib   import Path
from polars    import LazyFrame, scan_parquet
from pydantic  import BaseModel
from shutil    import rmtree
from tempfile  import mkdtemp
from typing    import Self
from weakref   import finalize

from tidemark.sources.gauges.frames import StationFrame
from tidemark.sources.storage.store import Fingerprint, Snapshot
from tidemark.sources.swot.samples  import Samples


class Vicinity(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The samples within `meters` of each gauge, read from the files of one
    snapshot of the samples table through one scan, which every step reading
    the samples near the gauges reads in turn.
    """

    fingerprint: Fingerprint
    """
    The fingerprint of the samples table the snapshot took, which Hamilton
    versions the record by.
    """

    meters: int
    """
    The distance from a gauge a sample is read within.
    """

    paths: list[Path]
    """
    The samples files the snapshot lists.
    """

    stations: StationFrame
    """
    The gauges.
    """

    table: Samples
    """
    The samples table, which tells each level and file apart.
    """

    @cached_property
    def folder(self) -> Path:
        """
        Creates the folder `frame` writes the samples to, which is removed
        once the record is, so a frame read from it reads nothing once the
        record is gone.
        """
        folder = Path(mkdtemp())
        finalize(self, rmtree, folder)

        return folder

    @cached_property
    def frame(self) -> LazyFrame:
        """
        Writes every sample `Samples.near` reads within `meters` of a
        gauge to one Parquet file in `folder` through one streaming scan of
        `paths`, in the order the scan reads them, on its first read.

        Returns:
            The samples written, as a lazy frame of the columns and types
            `Samples.near` reads, holding no row where `paths` names no file
            or no sample sits near a gauge.
        """
        written = self.folder / "near.parquet"
        self.table.near(self.meters, self.stations, self.paths).sink_parquet(written)

        return scan_parquet(written)

    @classmethod
    def around(
        cls,
        meters   : int,
        samples  : Snapshot[Samples],
        stations : StationFrame
    ) -> Self:
        """
        Sets out the samples of the files `samples` lists within `meters`
        of each of `stations`, reading none of them until a caller reads
        `frame`.
        """
        return cls(
            fingerprint = samples.fingerprint,
            meters      = meters,
            paths       = samples.paths,
            stations    = stations,
            table       = samples.record
        )
