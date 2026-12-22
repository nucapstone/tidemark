"""
Holds `Samples`, the samples table, kept as one Parquet file per part of
the Level 2 Expert, the Level 2 Unsmoothed, and the Level 3 Unsmoothed
fetches in the `samples/` folder of the SWOT directory in `data/`, beside
`Restaged`, one part staged again, `Footer`, what one file of it records,
and `Sampling`, what every file is read with. `tidemark fetch swot`
brings the folder up to date after each fetch, as `tidemark run` does in
its `samples` step, and the `heights` and `selection` steps read it, as
`docs:render` does to draw the methods page's passes.
"""

from ast                import AsyncFunctionDef, ClassDef, Constant, Expr as Standalone, FunctionDef, Module, dump
from ast                import parse, stmt, walk
from collections.abc    import Collection, Iterable, Iterator, Mapping
from concurrent.futures import Executor
from copy               import deepcopy
from functools          import cache
from hashlib            import sha256
from importlib.metadata import version
from importlib.util     import find_spec
from itertools          import chain, repeat
from pathlib            import Path
from polars             import DataFrame, Expr, Int64, LazyFrame, all_horizontal, col, concat, int_ranges, read_parquet
from polars             import scan_parquet, selectors as cs, struct
from pyarrow            import ArrowInvalid
from pyarrow.parquet    import read_metadata
from pydantic           import BaseModel, Field, JsonValue
from pydantic_core      import from_json
from random             import Random
from typing             import ClassVar, Self

from tidemark.analysis.geodesy.coast        import Coastline
from tidemark.analysis.geodesy.geoid        import GeoidGrid
from tidemark.analysis.geodesy.realizations import FrameChange
from tidemark.analysis.geodesy.sphere       import Position
from tidemark.analysis.pipeline.config      import Latitude, Level, Longitude, PipelineConfig, Reference, Variant
from tidemark.sources.gauges.catalog        import Catalog
from tidemark.sources.gauges.frames         import KEY, StationFrame
from tidemark.sources.storage.store         import Fingerprint, Request, Snapshot, Source, Store
from tidemark.sources.swot.aviso            import AvisoSubset
from tidemark.sources.swot.corrections      import CRUST, Correction, GROUND, OCEANIC
from tidemark.sources.swot.frames           import SampleSchema
from tidemark.sources.swot.schemas          import Parts, Reach, Subset

COAST_EDGES = (0, 1_000, 2_000, 5_000, 10_000)
"""
The distances in meters from the OpenStreetMap coastline at which a sample
passes into the next of `COAST_BANDS`, the first reading land.
"""

COAST_BANDS = ("land", "0-1 km", "1-2 km", "2-5 km", "5-10 km", "10+ km")
"""
Names the band of coast distance each of `COAST_EDGES` closes, in order.
"""

NULLED = (*CRUST, "height_cor_xover", "ocean_tide_fes")
"""
The columns whose empty value `voided` tallies, the ones the Level 2 rebuilt
height reads beside the `ocean_tide_fes` that only switches the pole tide
share.
"""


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


class Restaged(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One part `Samples.restaged` staged again, beside every digest it was
    checked under, so a part whose fetch or sampling has changed since
    compares unequal to the one checked.
    """

    name: str
    """
    The part's name.
    """

    sampling: str
    """
    The SHA-256 digest of the manifest `Samples.sampling` writes, in
    hexadecimal.
    """

    stamp: frozendict[str, str]
    """
    The digests `Parts.stamps` of the part's fetch gives it.
    """


class Sampling(Request):
    """
    What every part's samples in the samples folder are read with, which
    `Samples.update` records as the folder's `manifest.json`, so a change to
    any of it stages every part again into a folder of its own.
    """

    definitions: ClassVar[tuple[str, ...]] = (
        "tidemark.analysis.geodesy.coast:Coastline",
        "tidemark.analysis.geodesy.coast:Coastline.measured",
        "tidemark.analysis.geodesy.coast:Segments",
        "tidemark.analysis.geodesy.coast:Segments.distances",
        "tidemark.analysis.geodesy.coast:Segments.from_lines",
        "tidemark.analysis.geodesy.coast:angle",
        "tidemark.analysis.geodesy.coast:unit",
        "tidemark.analysis.geodesy.sphere:Position",
        "tidemark.analysis.geodesy.sphere:Position.separation",
        "tidemark.analysis.geodesy.sphere:Position.vectors",
        "tidemark.analysis.pipeline.config:Quality",
        "tidemark.analysis.pipeline.config:Quality.banded",
        "tidemark.analysis.pipeline.config:Quality.ranked",
        "tidemark.analysis.pipeline.config:Variant",
        "tidemark.analysis.pipeline.config:Variant.groups",
        "tidemark.sources.gauges.frames:TableSchema",
        "tidemark.sources.storage.store:Request",
        "tidemark.sources.storage.store:Store",
        "tidemark.sources.storage.store:Store.directory",
        "tidemark.sources.swot.aviso:AvisoSubset",
        "tidemark.sources.swot.frames:PartSchema",
        "tidemark.sources.swot.frames:PartSchema.attributed",
        "tidemark.sources.swot.frames:PartSchema.bands",
        "tidemark.sources.swot.frames:PartSchema.held",
        "tidemark.sources.swot.frames:PartSchema.masks",
        "tidemark.sources.swot.frames:PartSchema.stored",
        "tidemark.sources.swot.frames:PartSchema.unmasked",
        "tidemark.sources.swot.frames:PassSchema",
        "tidemark.sources.swot.frames:SampleSchema",
        "tidemark.sources.swot.schemas:Parts",
        "tidemark.sources.swot.schemas:Parts.carried",
        "tidemark.sources.swot.schemas:Parts.decoded",
        "tidemark.sources.swot.schemas:Parts.directory",
        "tidemark.sources.swot.schemas:Parts.groups",
        "tidemark.sources.swot.schemas:Parts.numbered",
        "tidemark.sources.swot.schemas:Parts.opened",
        "tidemark.sources.swot.schemas:Parts.passes",
        "tidemark.sources.swot.schemas:Parts.read",
        "tidemark.sources.swot.schemas:Parts.sampled",
        "tidemark.sources.swot.schemas:Parts.staged",
        "tidemark.sources.swot.schemas:Parts.stored",
        "tidemark.sources.swot.schemas:Reach",
        "tidemark.sources.swot.schemas:Reach.box",
        "tidemark.sources.swot.schemas:Reach.centered",
        "tidemark.sources.swot.schemas:Reach.covers",
        "tidemark.sources.swot.schemas:Reach.distances",
        "tidemark.sources.swot.schemas:Reach.near",
        "tidemark.sources.swot.schemas:Reach.spans",
        "tidemark.sources.swot.schemas:Reach.tree",
        "tidemark.sources.swot.schemas:Reach.widened",
        "tidemark.sources.swot.schemas:Subset",
        "tidemark.sources.swot.schemas:Subset.beside",
        "tidemark.sources.swot.schemas:Subset.carried",
        "tidemark.sources.swot.schemas:Subset.expert",
        "tidemark.sources.swot.schemas:Subset.experts",
        "tidemark.sources.swot.schemas:Subset.groups",
        "tidemark.sources.swot.schemas:Subset.joined"
    )
    """
    The `tidemark` definitions a read of a part of any file runs, each
    written as `module:qualname`, beside the class holding each method among
    them and each class the samples schema or a fetch record inherits.
    """

    libraries: ClassVar[tuple[str, ...]] = (
        "netCDF4", "numpy", "pandera", "polars", "scipy", "xarray"
    )
    """
    The distributions whose version the folder's `manifest.json` records,
    each one a read of a part runs.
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
        default_factory = lambda: Sampling.sourced()
    )
    """
    The digest of the code of each definition `definitions` names, under
    its name, and of each module holding one with its functions and
    methods left out, under the module's name, as `digest` reads each one.
    """

    versions: frozendict[str, str] = Field(
        default_factory = lambda: frozendict(
            {name: version(name) for name in Sampling.libraries}
        )
    )
    """
    The version of each distribution `libraries` names, under its name.
    """

    @staticmethod
    def declared(body: Iterable[stmt], within: str = "") -> Iterator[tuple[str, stmt]]:
        """
        Lists each class and function `body` defines, and each one those
        classes define in turn, under its qualified name beneath `within`,
        leaving out each function a function defines, whose code is its own.
        """
        for node in body:
            if isinstance(node, AsyncFunctionDef | ClassDef | FunctionDef):
                yield f"{within}{node.name}", node
            if isinstance(node, ClassDef):
                yield from Sampling.declared(node.body, f"{within}{node.name}.")

    @staticmethod
    def digest(node: stmt | Module) -> str:
        """
        Hashes the tree of `node` through SHA-256, as `ast.dump` writes it
        once every string standing alone as a statement is left out, which
        removes every docstring, and once each class leaves out its methods
        and a module its functions, unless `node` is a function.

        A comment and the layout of the code play no part, since the tree
        holds neither.

        Returns:
            The digest, in hexadecimal.
        """
        kept   = deepcopy(node)
        nested = ClassDef | Module if isinstance(kept, ClassDef | Module) else ()

        for inner in walk(kept):
            if isinstance(body := getattr(inner, "body", None), list):
                inner.body = [
                    statement
                    for statement in body
                    if not (
                        isinstance(statement, Standalone)
                        and isinstance(statement.value, Constant)
                        and isinstance(statement.value.value, str)
                    )
                    and not (
                        isinstance(inner, nested)
                        and isinstance(statement, AsyncFunctionDef | FunctionDef)
                    )
                ]

        return sha256(dump(kept).encode()).hexdigest()

    @staticmethod
    @cache
    def digested(
        definitions : tuple[str, ...],
        modules     : tuple[tuple[str, bytes], ...]
    ) -> frozendict[str, str]:
        """
        Hashes each definition in `definitions` and each module holding
        one, as `digest` hashes each, from the source of each module in
        `modules`. Caches the digests under `definitions` and every source
        in `modules` together, and the first call after any one source
        changes hashes every module again.
        """
        trees = {module: parse(source) for module, source in modules}
        held  = {
            f"{module}:{qualname}": node
            for module, tree in trees.items()
            for qualname, node in Sampling.declared(tree.body)
        }

        return frozendict(
            {
                **{module: Sampling.digest(tree) for module, tree in trees.items()},
                **{name: Sampling.digest(held[name]) for name in definitions}
            }
        )

    @classmethod
    def sourced(cls) -> frozendict[str, str]:
        """
        Reads the digest of each definition `definitions` names and of each
        module holding one, as `digest` hashes each, from the source of
        each module.

        Returns:
            Each digest, under the definition's name or the module's.

        Raises:
            KeyError: When `definitions` names a definition its module does
                      not hold.
        """
        return cls.digested(
            cls.definitions,
            tuple(
                (module, Path(find_spec(module).origin).read_bytes())
                for module in dict.fromkeys(
                    name.partition(":")[0] for name in cls.definitions
                )
            )
        )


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
        Expert fetch never kept holds none. The pole tide is the median of
        the samples over the ocean alone, the only ones whose `pole_tide`
        holds the ocean's part, and is empty where none lies over it.
        """
        return (
            near.filter(self.level3.rows)
                .drop(*columns)
                .join(
                    (
                        near.filter(self.expert.rows)
                            .group_by(keys)
                            .agg(
                                (
                                    col(name).filter(OCEANIC)
                                    if name == Correction.POLE_TIDE.column
                                    else col(name)
                                ).median()
                                for name in columns
                            )
                    ),
                    how = "left",
                    on  = keys
                )
        )

    @staticmethod
    def chosen(config: PipelineConfig, gathered: LazyFrame) -> LazyFrame:
        """
        Keeps the usable samples of `gathered` as `taken` does, those of the
        first level `levels` names that keeps `min_samples` of them.

        Args:
            config: The settings naming the levels in the order a pass takes
                    them, and the fewest samples.
            gathered: The samples `gathered` reads under `usable`.
        """
        keys   = [KEY, "cycle_number", "pass_number"]
        usable = gathered.filter("usable")

        return usable.join(
            (
                Samples.sufficient(config, usable)
                       .sort(
                           col("product").replace_strict(
                               {level: rank for rank, level in enumerate(config.levels)}
                           )
                       )
                       .unique(keys, keep="first", maintain_order=True)
            ),
            on = [*keys, "product"]
        )

    @staticmethod
    def conditions(config: PipelineConfig, level: Level) -> Expr:
        """
        Reads whether each sample of `level` meets the quality, surface,
        coast, and cross-track conditions, as `SampleSchema.selected` reads
        each one, from columns the samples files hold, a condition the level
        carries nothing for keeping the sample.
        """
        *_, quality, surface, coast, track = SampleSchema.selected(config, level)

        return all_horizontal(
            quality,
            *(condition.fill_null(True) for condition in (surface, coast, track))
        )

    def eligible(
        self,
        config   : PipelineConfig,
        stations : StationFrame,
        tables   : Iterable[Path]
    ) -> LazyFrame:
        """
        Reads the Expert samples within `radius_m` of a gauge that meet
        every condition and carry `ssh_karin_2`, marking each sample
        `removed` where its Level 2 height is empty, each pass `lost` where
        its samples number at least `min_samples` and fewer keep a height,
        and each sample `kept` where its pass keeps at least `min_samples`.
        """
        keys = [KEY, "cycle_number", "pass_number"]

        return (
            self.near(config.radius_m, stations, tables)
                .filter(
                    self.expert.rows,
                    self.conditions(config, Level.L2),
                    col("ssh_karin_2").is_not_null()
                )
                .with_columns(
                    removed = SampleSchema.rebuilt(config, Level.L2).is_null()
                )
                .with_columns(
                    height_count = (~col("removed")).sum().over(keys),
                    sample_count = col("removed").len().over(keys)
                )
                .with_columns(kept=col("height_count") >= config.min_samples)
                .with_columns(
                    lost = (col("sample_count") >= config.min_samples) & ~col("kept")
                )
        )

    @classmethod
    def folder(cls) -> Path:
        """
        Locates the link to the folder holding the samples file of each
        part, which `update` moves to a new folder once it has staged every
        part under a new `sampling`.

        Returns:
            `samples` in the SWOT directory in `data/`, whether or not
            `update` has created it yet.
        """
        return Store().directory(Source.SWOT) / "samples"

    def gathered(
        self,
        config   : PipelineConfig,
        near     : LazyFrame,
        *carried : str,
        usable   : bool = False
    ) -> LazyFrame:
        """
        Reads each Level 3 and Level 2 Unsmoothed sample of `near` as
        `nearby` does, keeping each of `carried` beside them, so a frame
        read once at a wider radius gives the samples of each narrower one.

        Args:
            config: The settings naming every condition.
            near: The samples near each gauge, as `near` reads them.
            carried: The columns of `near` each sample keeps.
            usable: Whether to read only the samples the conditions keep.
        """
        rows = {Level.L2: self.unsmoothed.rows, Level.L3: self.level3.rows}

        if usable:
            rows = {
                level: kept & self.conditions(config, level)
                for level, kept in rows.items()
            }

        keys     = [KEY, "cycle_number", "pass_number"]
        gathered = {
            Level.L3 : self.carrying(
                keys,
                near.filter(rows[Level.L3] | self.expert.rows),
                "load_tide_fes",
                "pole_tide"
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
                    "east",
                    "north",
                    *carried,
                    *SampleSchema.selected(config, level),
                    SampleSchema.streamed(level)
                )
                for level, rows in gathered.items()
            ]
        ).with_columns(col("quality").fill_null(False)).with_columns(
            usable = all_horizontal(
                col("height_ellipsoid").is_not_null(),
                "quality",
                col("coast", "surface", "track").fill_null(True)
            )
        )

    def held(
        self,
        config   : PipelineConfig,
        stations : StationFrame,
        tables   : Iterable[Path]
    ) -> LazyFrame:
        """
        Counts, for each gauge, the Level 2 passes whose eligible samples,
        read as `voided` reads them, leave at least `min_samples` with a
        rebuilt height, beside the passes holding an eligible sample, and
        measures what the samples with no `ocean_tide_fes` take in the two
        terms they take out, as median absolute millimeters: the load tide,
        and the ocean share of the pole tide, which those samples read as
        land and so take out in full.

        Args:
            config: The settings naming the radius, every condition, and
                    `min_samples`.
            stations: Every gauge the catalog holds.
            tables: The samples files to read.

        Returns:
            One row per gauge, holding the `removed` samples, the `empty`
            samples with no ocean tide, the `passes` holding an eligible
            sample, the `held` passes, and the `load_mm` and `pole_mm` of the
            empty samples.
        """
        return (
            self.eligible(config, stations, tables)
                .group_by(KEY)
                .agg(
                    removed = col("removed").sum(),
                    empty   = (~OCEANIC).sum(),
                    passes  = struct("cycle_number", "pass_number").n_unique(),
                    held    = (
                        struct("cycle_number", "pass_number")
                        .filter(col("kept"))
                        .n_unique()
                    ),
                    load_mm = (
                        (1000 * col("load_tide_fes").abs())
                        .filter(~OCEANIC)
                        .median()
                    ),
                    pole_mm = (
                        (1000 * (1 - GROUND) * col("pole_tide").abs())
                        .filter(~OCEANIC)
                        .median()
                    )
                )
                .with_columns(col("removed", "empty", "passes", "held").cast(Int64))
                .sort(KEY)
        )

    def holds(self, path: Path, stamp: Mapping[str, str]) -> bool:
        """
        Reads whether the folder holds the samples file of the part at
        `path`, recording every digest `stamp` names.
        """
        return (
            (table := self.table(path)).is_file()
            and (footer := Footer.read(table)) is not None
            and footer.records(stamp)
        )

    def narrowed(self, parts: Collection[str]) -> Snapshot[Self]:
        """
        Takes a snapshot of the samples files of the parts `parts` names
        alone, beside the files `Store.records` names in the folder, so a
        step reading the snapshot reads the samples of exactly those parts
        however many more the folder holds.
        """
        stems = {Path(name).stem for name in parts}

        return Snapshot(
            narrowed    = True,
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
        Reads every sample of `tables` within `meters` of a gauge beside
        the gauge's key and its distance in meters, measured as `Reach`
        measures a reach, and how far east and north of the gauge it sits,
        as `Position.track_offsets` splits the angle toward it along true
        north, one row for each gauge a sample sits near.

        The files are read through one scan, and each sample is joined, on
        the cell of a grid holding it, to every gauge in that cell or one
        beside it. A cell spans what `Reach.spans` measures, which places
        every sample within `meters` of a gauge no more than one cell from
        it. The scan first keeps only the samples of a cell beside a gauge,
        through one key combining each cell's band and strip, so the join
        and the distance read only those. The hash table of the join holds
        only the gauges' cells, so a step that collects the frame on the
        streaming engine keeps each sample in memory only as it passes
        through, and the distance is measured only for the few samples
        beside each gauge.

        Args:
            meters: The distance from a gauge a sample is read within.
            stations: The gauges.
            tables: The samples files to read.

        Returns:
            The samples as a lazy frame, read from the files only once a
            step collects it, holding no row where `tables` names no file.
        """
        north_south, east_west = Reach.spans(stations["latitude"], meters)
        north         = col("latitude")
        east          = col("longitude")
        gauge         = Position(col("gauge_latitude"), col("gauge_longitude"))
        along, across = gauge.track_offsets(0.0, Position(north, east))
        cells         = {
            "band"  : (north // north_south).cast(Int64),
            "strip" : (east // east_west).cast(Int64)
        }
        # A band takes 2^32 keys, more than the strips a span of one meter cuts.
        keyed  = col("band") * 2**32 + col("strip")
        gauges = (
            stations.select(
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
            .filter(
                keyed.is_in(
                    (
                        gauges.select(keyed.unique())
                              .to_series()
                              .implode()
                    )
                )
            )
            .join(gauges.lazy(), build_side="force_right", on=list(cells))
            .drop(*cells)
            .with_columns(
                distance = Reach.RADIUS * Position(north, east).separation(gauge)
            )
            .filter(col("distance") <= meters)
            .with_columns(
                east  = Reach.RADIUS * across,
                north = Reach.RADIUS * along
            )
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
        level beside the stream `SampleSchema.streamed` reads its pass as
        processed in, marking each sample that meets every condition as
        usable.

        A condition a level carries nothing for, such as the surface type
        on Level 3, leaves its column empty and keeps the sample, whereas
        a sample with no height or no quality is never usable. Each Level 3
        sample takes as `load_tide_fes` and `pole_tide` the median load and
        pole tides `carrying` reads from the Level 2 Expert samples of its
        pass within `radius_m` of its gauge, so a Level 3 sample whose pass
        the Expert fetch never kept, or kept over land alone there, has no
        height. The files are read through the one scan `near` makes, and
        the samples stay lazy, so each step reading them scans the files
        itself.

        Under `usable`, the scan of each level leaves out each sample that
        fails the quality, coast, or surface condition, as `conditions`
        reads them, ahead of the join and the distance.

        Args:
            config: The settings naming the radius and every condition.
            stations: Every gauge the catalog holds.
            tables: The samples files to read, such as the ones a `Snapshot`
                    of the samples table lists.
            usable: Whether to read only the samples those conditions keep.
        """
        return self.gathered(
            config,
            self.near(config.radius_m, stations, tables),
            usable = usable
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

    def referenced(
        self,
        config   : PipelineConfig,
        geoid    : GeoidGrid,
        stations : StationFrame,
        tables   : Iterable[Path]
    ) -> DataFrame:
        """
        Reads the samples `taken` keeps, ordered by gauge, pass, instant,
        and position, each moved onto the reference `config` names. On
        NAVD 88, each sample's height above the WGS 84 ellipsoid is read
        as its height in ITRF2014, which `FrameChange.to_nad83` moves to
        NAD83(2011) and `GeoidGrid.to_navd88` moves onto NAVD 88, each at
        the sample's own position and instant.

        Args:
            config: The settings naming the radius, every condition, the
                    levels, the fewest samples, and the reference.
            geoid: The GEOID18 grid.
            stations: Every gauge the catalog holds.
            tables: The samples files to read.

        Raises:
            FileNotFoundError: On NAVD 88, where samples remain and
                               `data/geoid/` does not hold what `tidemark
                               fetch geoid` downloads.
        """
        taken = (
            self.taken(config, stations, tables)
                .sort(
                    KEY,
                    "cycle_number",
                    "pass_number",
                    "time",
                    "latitude",
                    "longitude"
                )
                .collect(engine="streaming")
        )
        if config.reference is not Reference.NAVD88 or taken.is_empty():
            return taken

        return geoid.to_navd88(
            FrameChange().to_nad83(
                taken.with_columns(height_itrf2014="height_ellipsoid")
            )
        )

    def restaged(
        self,
        checked : Collection[Restaged],
        cores   : Executor,
        count   : int,
        drawing : Random
    ) -> dict[Restaged, bool]:
        """
        Stages again in memory on `cores` `count` parts of each fetch,
        drawn through `drawing` from the parts its directory holds, those
        `checked` leaves out ahead of the rest, batching all fetches
        together in one pool pass and comparing each in-memory frame with
        the Parquet file the folder keeps for it via `.equals()`.

        Returns:
            Whether the kept file of each part drawn is there, records its
            fetch's digests, and holds the samples of the part staged again,
            in the order the fetches and the draws name them.
        """
        sampling = sha256(self.sampling.manifest.encode()).hexdigest()
        planned: list[tuple[Parts, Path, Restaged, dict[str, str]]] = []

        for fetch in self.fetches:
            stamps = fetch.stamps
            parts  = {
                path: Restaged(name=path.name, sampling=sampling, stamp=stamp)
                for path, stamp in sorted(stamps.items())
            }
            # The sort is stable, so each group keeps the order it was drawn in.
            drawn = sorted(
                drawing.sample(list(parts), len(parts)),
                key = lambda path: parts[path] in checked
            )[:count]
            planned.extend(
                (fetch, path, parts[path], stamps[path]) for path in drawn
            )

        if not planned:
            return {}

        frames = list(
            cores.map(
                _restage_part,
                repeat(self.coastline),
                (fetch for fetch, _, _, _ in planned),
                (path for _, path, _, _ in planned)
            )
        )

        return {
            part:
                self.holds(path, stamp)
                and read_parquet(self.table(path)).equals(frame)
            for (_, path, part, stamp), frame in zip(planned, frames, strict=True)
        }

    @staticmethod
    def sufficient(config: PipelineConfig, usable: LazyFrame) -> LazyFrame:
        """
        Lists each pass at each gauge beside each level `levels` names that
        keeps `min_samples` of the samples of `usable`.
        """
        keys = [KEY, "cycle_number", "pass_number", "product"]

        return (
            usable.group_by(keys)
                  .len()
                  .filter(
                      col("len") >= config.min_samples,
                      col("product").is_in(config.levels)
                  )
                  .select(keys)
        )

    def table(self, path: Path) -> Path:
        """
        Locates the samples file of the part at `path`, named for the part,
        whether or not `update` has written it yet.
        """
        return self.folder() / f"{path.stem}.parquet"

    def taken(
        self,
        config   : PipelineConfig,
        stations : StationFrame,
        tables   : Iterable[Path]
    ) -> LazyFrame:
        """
        Keeps the usable samples `nearby` gathers that each pass at each
        gauge reduces to a height, those of each level `levels` names that
        keeps `min_samples` of them, and none where no level does.

        Args:
            config: The settings naming the radius, every condition, the
                    levels, and the fewest samples.
            stations: Every gauge the catalog holds.
            tables: The samples files to read.
        """
        usable = self.nearby(config, stations, tables, usable=True).filter("usable")

        return usable.join(
            self.sufficient(config, usable),
            on = [KEY, "cycle_number", "pass_number", "product"]
        )

    def unstaged(self, recorded: Mapping[Parts, Mapping[str, str]]) -> list[str]:
        """
        Names each part `recorded` names whose samples file the folder lacks
        or holds recording digests other than the ones `recorded` gives,
        reading no part, or every part where the folder's `manifest.json`
        records another `sampling`.

        Args:
            recorded: The SHA-256 of each part, under its name and the fetch
                      keeping it.

        Raises:
            FileNotFoundError: When `data/coast/` holds no coastline, naming
                               the task that fetches it.
        """
        experts = {
            Parts.numbered(Path(name)): digest
            for name, digest in sorted(recorded.get(self.expert, {}).items())
        }
        matched = Store.matches(self.folder(), self.sampling)

        return [
            name
            for fetch, digests in recorded.items()
            for name, digest in digests.items()
            if not matched
            or not self.holds(
                Path(name),
                {"part": digest} | (
                    {"expert": experts.get(Parts.numbered(Path(name)), "")}
                    if fetch == self.unsmoothed else {}
                )
            )
        ]

    def update(self, cores: Executor) -> dict[Path, int]:
        """
        Brings the table up to date with the parts each fetch's directory
        holds, staging on `cores` each part whose samples file is
        missing, does not read, or records digests other than its fetch's
        `Parts.stamps` gives, and removing each file whose part is gone, so
        a part's samples are read again exactly where it, or the Expert part
        an Unsmoothed part takes its terms from, changed.

        Each file is written inside the folder `Store.rebuilding` opens for
        `sampling`, and the link `folder` locates moves to that folder only
        once every part is staged, so a change to `sampling` stages every
        part into a folder of its own while each read finds the earlier
        table whole. No part is sent to `cores` where none is stale, so a
        pool of processes starts no worker.

        Returns:
            How many samples each part holds, under the part's path, as its
            file's footer counts them.
        """
        folder = self.expert.directory.parents[1] / self.folder().name
        with Store.rebuilding(folder, self.sampling) as built:
            stamps = {fetch: fetch.stamps for fetch in self.fetches}
            tables = {
                path: built / self.table(path).name
                for stamped in stamps.values()
                for path in stamped
            }
            footers = {table: Footer.read(table) for table in built.glob("*.parquet")}
            counts  = {
                path: footer.rows
                for stamped in stamps.values()
                for path, stamp in stamped.items()
                if (footer := footers.get(tables[path])) and footer.records(stamp)
            }

            for orphan in footers.keys() - tables.values():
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
                        map(tables.get, stale),
                        chunksize = 16
                    ),
                    strict = True
                )
                for fetch, stale in staging.items()
            ]

            counts.update(chain.from_iterable(staged))
            for fetch, recorded in stamps.items():
                if fetch.stamps != recorded:
                    raise RuntimeError(f"Parts changed while staging {fetch.directory}")
            return counts

    def voided(
        self,
        config   : PipelineConfig,
        stations : StationFrame,
        tables   : Iterable[Path]
    ) -> LazyFrame:
        """
        Counts, for each gauge and cycle and each band of `COAST_BANDS` the
        samples sit in, what a void correction term removes from the Level 2
        height of the Expert samples within `radius_m` of a gauge that meet
        every condition and carry `ssh_karin_2`.

        A sample is removed where its rebuilt height is empty, which happens
        where any column `CRUST` or `Correction.CROSSOVER` names is empty,
        whereas a void `ocean_tide_fes` alone only changes the share of
        `pole_tide` taken out. A pass is removed where its eligible samples
        number at least `min_samples` and the ones with a height fall below
        it, and it counts in each band holding one of its eligible samples.

        Args:
            config: The settings naming the radius, every condition, and
                    `min_samples`.
            stations: Every gauge the catalog holds.
            tables: The samples files to read.

        Returns:
            One row per gauge, cycle, and band, holding the eligible
            `samples`, the `removed` samples, the `passes` holding an
            eligible sample, the `removed_passes`, and, for each of the
            `NULLED` columns, the eligible samples where it is empty, as
            `empty_<column>`, and the removed ones where it is, as
            `cause_<column>`.
        """
        return (
            self.eligible(config, stations, tables)
                .with_columns(
                    band = col("coastline_distance").bin_intervals(
                        COAST_EDGES,
                        labels = COAST_BANDS
                    )
                )
                .group_by(KEY, "cycle_number", "band")
                .agg(
                    samples        = col("removed").len(),
                    removed        = col("removed").sum(),
                    passes         = col("pass_number").n_unique(),
                    removed_passes = col("pass_number").filter("lost").n_unique(),
                    **{f"empty_{name}": col(name).is_null().sum() for name in NULLED},
                    **{
                        f"cause_{name}": (col("removed") & col(name).is_null()).sum()
                        for name in NULLED
                    }
                )
                .with_columns(
                    (
                        cs.numeric()
                          .exclude("cycle_number")
                          .cast(Int64)
                    )
                )
                .sort(KEY, "cycle_number", "band")
        )


def _restage_part(coastline: Coastline, fetch: Parts, path: Path) -> DataFrame:
    """
    Reads and validates one SWOT part's samples in memory against
    `coastline` for `Samples.restaged`, avoiding temporary Parquet writes.
    """
    return SampleSchema.validate(coastline.measured(fetch.read(path)))
