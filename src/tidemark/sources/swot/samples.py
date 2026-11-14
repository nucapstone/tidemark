"""
Holds `Samples`, the samples table, kept as one Parquet file per part of the
Level 2 Expert, the Level 2 Unsmoothed, and the Level 3 Unsmoothed fetches
in the `samples/` folder of the SWOT directory in `data/`, beside `Footer`,
what one file of it records, and `Sampling`, what every file is read with.
`tidemark fetch swot` brings the folder up to date after each fetch, as
`tidemark run` does in its `samples` step, and the `heights` and `selection`
steps read it, as `docs:render` does to draw the methods page's passes.
"""

from collections.abc    import Collection, Iterable, Mapping
from concurrent.futures import Executor
from importlib.metadata import version
from importlib.util     import find_spec
from itertools          import chain, repeat
from pathlib            import Path
from polars             import Expr, Int64, LazyFrame, all_horizontal, col, concat, int_ranges, scan_parquet
from pyarrow            import ArrowInvalid
from pyarrow.parquet    import read_metadata
from pydantic           import BaseModel, Field, JsonValue
from pydantic_core      import from_json
from typing             import ClassVar, Self

from tidemark.analysis.geodesy.coast   import Coastline
from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import Latitude, Level, Longitude, PipelineConfig, Variant
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY, StationFrame
from tidemark.sources.storage.store    import Fingerprint, Request, Snapshot, Source, Store
from tidemark.sources.swot.aviso       import AvisoSubset
from tidemark.sources.swot.frames      import SampleSchema
from tidemark.sources.swot.schemas     import Parts, Reach, Subset


class Footer(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What the footer of one samples file records, read without reading any of
    its samples.
    """

    recorded: frozendict[str, str]
    """
    The file's Parquet metadata, each key and value as text.
    """

    rows: int
    """
    The samples the file holds.
    """

    @classmethod
    def read(cls, path: Path) -> Self | None:
        """
        Reads the footer of the samples file at `path` through `pyarrow`.

        Returns:
            The footer, or `None` where the file does not read as Parquet,
            as one a write stopped partway leaves.
        """
        try:
            footer = read_metadata(path)
        except ArrowInvalid:
            return None

        return cls(
            recorded = frozendict(
                {key.decode(): value.decode() for key, value in footer.metadata.items()}
            ),
            rows = footer.num_rows
        )

    def records(self, stamp: Mapping[str, str]) -> bool:
        """
        Reads whether the file records every digest `stamp` names, each
        under the same key.
        """
        return stamp.items() <= self.recorded.items()


class Sampling(Request):
    """
    What every part's samples in the samples folder are read with, which
    `Samples.update` records as the folder's `manifest.json`, so a change to
    any of it empties the folder and every part is staged again.
    """

    libraries: ClassVar[tuple[str, ...]] = (
        "netCDF4", "numpy", "pandera", "polars", "scipy", "xarray"
    )
    """
    The distributions whose version the folder's `manifest.json` records,
    each one a read of a part runs.
    """

    modules: ClassVar[tuple[str, ...]] = (
        "tidemark.sources.gauges.frames", "tidemark.analysis.geodesy.coast",
        "tidemark.analysis.geodesy.sphere", "tidemark.analysis.pipeline.config",
        "tidemark.sources.storage.store", "tidemark.sources.swot.aviso",
        "tidemark.sources.swot.frames", "tidemark.sources.swot.schemas"
    )
    """
    The `tidemark` modules whose code a read of a part of any file runs
    once each module it imports has loaded, beside each module declaring a
    record the read takes the table's checks or a row's level and file from.
    """

    coastline: str
    """
    The SHA-256 digest of the coastline each sample's distance to the coast
    is measured from.
    """

    gauges: tuple[tuple[Latitude, Longitude], ...]
    """
    The latitude and the longitude in decimal degrees of every gauge the
    samples are kept around, which each fetch's own manifest leaves out.
    """

    manifests: tuple[JsonValue, ...]
    """
    The manifest of each fetch the samples are read from, as the record
    reading its parts writes it.
    """

    sources: frozendict[str, str] = Field(
        default_factory = lambda: frozendict(
            {
                name: Fingerprint.digest(Path(find_spec(name).origin))
                for name in Sampling.modules
            }
        )
    )
    """
    The SHA-256 digest of the source of each module `modules` names, under
    the module's name.
    """

    versions: frozendict[str, str] = Field(
        default_factory = lambda: frozendict(
            {name: version(name) for name in Sampling.libraries}
        )
    )
    """
    The version of each distribution `libraries` names, under its name.
    """


class Samples(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The samples table, kept as one Parquet file per part of each fetch it
    is read from in the folder `folder` locates, which no release's tar
    carries. Each file takes its part's name and holds the part's samples
    within reach of a gauge, as `Parts.read` reads them.
    """

    coastline: Coastline
    """
    The OpenStreetMap coastline each sample's distance to the coast is
    measured from.
    """

    expert: Subset
    """
    The fetch of the Level 2 Expert file, whose terms each Unsmoothed sample
    takes and whose load tide each Level 3 sample takes.
    """

    level3: AvisoSubset
    """
    The fetch of AVISO's Level 3 Unsmoothed file.
    """

    unsmoothed: Subset
    """
    The fetch of the Level 2 Unsmoothed file.
    """

    @property
    def fetches(self) -> tuple[Parts, ...]:
        """
        Names each fetch the samples are read from, Level 2 before Level 3.
        """
        return self.expert, self.unsmoothed, self.level3

    @property
    def files(self) -> list[Path]:
        """
        Locates the files `Store.records` names in the folder, its
        `manifest.json` where `update` has written it, and the samples file
        of every part.
        """
        return [*Store.records(self.folder()), *self.tables]

    @property
    def fingerprint(self) -> Fingerprint:
        """
        Reads the fingerprint of `files`, as `Fingerprint.read` reads it.
        """
        return Fingerprint.read(self.folder(), self.files)

    @property
    def footers(self) -> dict[Path, Footer | None]:
        """
        Reads the footer of each samples file the folder holds, as
        `Footer.read` reads it, none for a file whose footer does not read.
        """
        return {table: Footer.read(table) for table in self.tables}

    @property
    def sampling(self) -> Sampling:
        """
        Gathers what every part's samples are read with, meaning each
        fetch's manifest, the digest of the coastline the samples are
        measured from, every gauge's position, and the code and the
        libraries the read runs, which `update` records as the folder's
        `manifest.json`.

        Raises:
            FileNotFoundError: When `data/coast/` holds no coastline, naming
                               the task that fetches it.
        """
        return Sampling(
            coastline = Fingerprint.digest(self.coastline.held()),
            gauges    = self.expert.reach.gauges,
            manifests = tuple(from_json(fetch.manifest) for fetch in self.fetches)
        )

    @property
    def tables(self) -> list[Path]:
        """
        Lists the samples file of each part the folder holds.

        Returns:
            The files in the order of their names, which runs by level, then
            by file, then by cycle and pass, as the parts' names do.
        """
        return sorted(self.folder().glob("*.parquet"))

    def carrying(self, keys: list[str], near: LazyFrame, *columns: str) -> LazyFrame:
        """
        Sets each Level 3 sample of `near` beside the median of each of
        `columns` over the Level 2 Expert samples of `near` sharing its
        `keys`, in place of its own, so a Level 3 sample whose pass the
        Expert fetch never kept holds none.
        """
        return (
            near.filter(self.level3.rows)
                .drop(*columns)
                .join(
                    (
                        near.filter(self.expert.rows)
                            .group_by(keys)
                            .agg(col(*columns).median())
                    ),
                    how = "left",
                    on  = keys
                )
        )

    @staticmethod
    def conditions(config: PipelineConfig, level: Level) -> Expr:
        """
        Reads whether each sample of `level` meets the quality, coast,
        and surface conditions, as `SampleSchema.selected` reads each one,
        from columns the samples files hold, a condition the level carries
        nothing for keeping the sample.
        """
        *_, quality, coast, surface = SampleSchema.selected(config, level)

        return all_horizontal(quality, coast.fill_null(True), surface.fill_null(True))

    @classmethod
    def folder(cls) -> Path:
        """
        Locates the folder holding the samples file of each part.

        Returns:
            `samples/` in the SWOT directory in `data/`, whether or not
            `update` has created it yet.
        """
        return Store().directory(Source.SWOT) / "samples"

    def narrowed(self, parts: Collection[str]) -> Snapshot[Self]:
        """
        Takes a snapshot of the samples files of the parts `parts` names
        alone, beside the files `Store.records` names in the folder, so a
        step reading the snapshot reads the samples of exactly those parts
        however many more the folder holds.
        """
        stems = {Path(name).stem for name in parts}

        return Snapshot(
            fingerprint = Fingerprint.read(
                self.folder(),
                [
                    *Store.records(self.folder()),
                    *(table for table in self.tables if table.stem in stems)
                ]
            ),
            record = self
        )

    @staticmethod
    def near(
        meters   : int,
        stations : StationFrame,
        tables   : Iterable[Path]
    ) -> LazyFrame:
        """
        Reads every sample of `tables` within `meters` of a gauge beside the
        gauge's key and its distance in meters, measured as `Reach` measures
        a reach, one row for each gauge a sample sits near.

        The files are read through one scan, and each sample is joined, on
        the cell of a grid holding it, to every gauge in that cell or one
        beside it. A cell spans what `Reach.spans` measures, which places
        every sample within `meters` of a gauge no more than one cell from
        it. The hash table of the join holds only the gauges' cells, so
        a step that collects the frame on the streaming engine keeps each
        sample in memory only as it passes through, and the distance is
        measured only for the few samples beside each gauge.

        Args:
            meters   : The distance from a gauge a sample is read within.
            stations : The gauges.
            tables   : The samples files to read.

        Returns:
            The samples as a lazy frame, read from the files only once a
            step collects it, holding no row where `tables` names no file.
        """
        north_south, east_west = Reach.spans(stations["latitude"], meters)
        north = col("latitude")
        east  = col("longitude")
        cells = {
            "band"  : (north // north_south).cast(Int64),
            "strip" : (east // east_west).cast(Int64)
        }
        gauges = (
            stations.lazy()
            .select(
                KEY,
                gauge_latitude  = north,
                gauge_longitude = east,
                **{axis: int_ranges(cell - 1, cell + 2) for axis, cell in cells.items()}
            )
            .explode("band")
            .explode("strip")
        )

        return (
            scan_parquet(list(tables), schema=SampleSchema.empty().schema)
            .with_columns(**cells)
            .join(gauges, build_side="force_right", on=list(cells))
            .drop(*cells)
            .with_columns(
                distance = Reach.RADIUS * Position(north, east).separation(
                    Position(col("gauge_latitude"), col("gauge_longitude"))
                )
            )
            .filter(col("distance") <= meters)
        )

    def nearby(
        self,
        config   : PipelineConfig,
        stations : StationFrame,
        tables   : Iterable[Path],
        *,
        usable   : bool = False
    ) -> LazyFrame:
        """
        Gathers every Level 3 and Level 2 Unsmoothed sample of `tables`
        within `radius_m` of a gauge, as `SampleSchema.selected` reads each
        level, marking each sample that meets every condition as usable.

        A condition a level carries nothing for, such as the surface type
        on Level 3, leaves its column empty and keeps the sample, whereas
        a sample with no height or no quality is never usable. Each Level
        3 sample takes as `load_tide_fes` the median load tide of the Level
        2 Expert samples of its pass within `radius_m` of its gauge, so a
        Level 3 sample whose pass the Expert fetch never kept has no height.
        The files are read through the one scan `near` makes, and the
        samples stay lazy, so each step reading them scans the files itself.

        Under `usable`, the scan of each level leaves out each sample that
        fails the quality, coast, or surface condition, as `conditions`
        reads them, ahead of the join and the distance.

        Args:
            config   : The settings naming the radius and every condition.
            stations : Every gauge the catalog holds.
            tables   : The samples files to read, such as the ones a
                       `Snapshot` of the samples table lists.
            usable   : Whether to read only the samples those conditions
                       keep.
        """
        rows = {Level.L2: self.unsmoothed.rows, Level.L3: self.level3.rows}

        if usable:
            rows = {
                level: kept & self.conditions(config, level)
                for level, kept in rows.items()
            }

        keys     = [KEY, "cycle_number", "pass_number"]
        near     = self.near(config.radius_m, stations, tables)
        gathered = {
            Level.L3 : self.carrying(
                keys,
                near.filter(rows[Level.L3] | self.expert.rows),
                "load_tide_fes"
            ),
            Level.L2 : near.filter(rows[Level.L2])
        }

        return concat(
            [
                rows.select(
                    *keys,
                    "time",
                    "latitude",
                    "longitude",
                    "distance",
                    *SampleSchema.selected(config, level)
                )
                for level, rows in gathered.items()
            ]
        ).with_columns(col("quality").fill_null(False)).with_columns(
            usable = all_horizontal(
                col("height_ellipsoid").is_not_null(),
                "quality",
                col("coast", "surface").fill_null(True)
            )
        )

    @classmethod
    def over(
        cls,
        catalog : Catalog | None        = None,
        config  : PipelineConfig | None = None
    ) -> Self:
        """
        Builds the fetch of each file the samples are read from, the Level
        2 Expert and Unsmoothed files of the collection `config` names
        and the Level 3 Unsmoothed file, each within the reach `config`
        names for it of every gauge `catalog` holds, as `Subset.over` and
        `AvisoSubset.over` build them.
        """
        return cls(
            coastline  = Coastline.over(catalog, config),
            expert     = Subset.over(catalog, config, Variant.EXPERT),
            level3     = AvisoSubset.over(catalog, config),
            unsmoothed = Subset.over(catalog, config, Variant.UNSMOOTHED)
        )

    def table(self, path: Path) -> Path:
        """
        Locates the samples file of the part at `path`, named for the part,
        whether or not `update` has written it yet.
        """
        return self.folder() / f"{path.stem}.parquet"

    def update(self, cores: Executor) -> dict[Path, int]:
        """
        Brings the folder up to date with the parts each fetch's directory
        holds, staging on `cores` each part whose samples file is
        missing, does not read, or records digests other than its fetch's
        `Parts.stamps` gives, and removing each file whose part is gone, so
        a part's samples are read again exactly where it, or the Expert part
        an Unsmoothed part takes its terms from, changed.

        `Store.prepare` first records `sampling` as the folder's
        `manifest.json`, emptying the folder where it records another. No
        part is sent to `cores` where none is stale, so a pool of processes
        starts no worker.

        Returns:
            How many samples each part holds, under the part's path, as its
            file's footer counts them.
        """
        Store.prepare(self.folder(), self.sampling)
        footers = self.footers
        stamps  = {fetch: fetch.stamps for fetch in self.fetches}
        counts  = {
            path: footer.rows
            for stamped in stamps.values()
            for path, stamp in stamped.items()
            if (footer := footers.get(self.table(path))) and footer.records(stamp)
        }
        kept = {self.table(path) for stamped in stamps.values() for path in stamped}

        for orphan in footers.keys() - kept:
            orphan.unlink()

        staging = {
            fetch: [path for path in stamped if path not in counts]
            for fetch, stamped in stamps.items()
        }
        staged = [
            zip(
                stale,
                cores.map(
                    fetch.staged,
                    repeat(self.coastline),
                    stale,
                    map(stamps[fetch].get, stale),
                    map(self.table, stale),
                    chunksize = 16
                ),
                strict = True
            )
            for fetch, stale in staging.items()
        ]

        return counts | dict(chain.from_iterable(staged))
