"""
Reads the water level NOAA's Gulf of Maine Operational Forecast System
(GoMOFS) nowcasts each hour around a gauge, which `tidemark fetch tides`,
run by the `data:fetch:tides` task, cuts from NCEI's archive of the model's
files into `data/gauges/gomofs/` for the hours around each look the pass
schedule lists at the gauge, and which `Heads` reads at each pass's instant.

NOAA's pages for GoMOFS,
https://tidesandcurrents.noaa.gov/ofs/gomofs/gomofs.html and
https://tidesandcurrents.noaa.gov/ofs/gomofs/gomofs_info.html,
describe a ROMS model on a grid of about 700 m forced by weather,
river flow, and the tide, run four times a day. NCEI's THREDDS catalog,
https://www.ncei.noaa.gov/thredds/catalog/model-gomofs-files/catalog.html,
serves its files from 2018 on, a month behind the present. The model's
output is a work of the United States government and so free of copyright
under 17 U.S.C. § 105, https://www.copyright.gov/title17/92chap1.html.
"""

from collections.abc import Iterable
from datetime        import UTC, datetime, timedelta
from functools       import cached_property
from more_itertools  import consume
from numpy           import asarray, column_stack, cos, full, nan, ndarray, nonzero, radians
from operator        import attrgetter
from pathlib         import Path
from polars          import DataFrame, Float32, Int64, Series, col, concat, datetime_ranges, read_parquet
from pydap.model     import DatasetType
from re              import Pattern, compile
from requests        import HTTPError
from scipy.spatial   import KDTree
from typing          import ClassVar, Self

from tidemark.analysis.geodesy.sphere   import Position
from tidemark.analysis.pipeline.config  import Identifier, PipelineConfig
from tidemark.site.identity.terminal    import Item
from tidemark.sources.gauges.exceptions import Misdated
from tidemark.sources.gauges.frames     import Instant, KEY, StationFrame
from tidemark.sources.services.schemas  import Fetched
from tidemark.sources.storage.store     import Fingerprint, Request, Source, Store
from tidemark.sources.swot.aviso        import Thredds
from tidemark.sources.swot.frames       import LookFrame
from tidemark.sources.swot.schemas      import Reach, bracketed


class GomofsField(Thredds):
    """
    One hourly field of GoMOFS's surface nowcast as NCEI's THREDDS
    catalog lists it, a `2ds` file holding one `ocean_time` and the free
    surface `zeta` in meters on every cell of the grid, beside each cell's
    `lon_rho`, `lat_rho`, and `mask_rho`, 1 over water and 0 over land.

    Each cycle, at 00, 06, 12, and 18 UTC, writes six such files, `n001`
    through `n006`, the last at the cycle's own hour and each before
    it an hour earlier, as each file's `ocean_time` reads. The file
    names take one form, `nos.gomofs.2ds.nHHH.YYYYMMDD.tCCz.nc`, for
    the cycles before the 00 UTC cycle of 9 September 2024, and another,
    `gomofs.tCCz.YYYYMMDD.2ds.nHHH.nc`, from that cycle on in NCEI's
    archive, a day before the 10 September NOAA's page gives, each filed
    under the year and the month of its cycle.

    Every request goes to the server's DAP2 service, with pydap decoding
    each answer through `unpacked`.
    """

    epoch  : ClassVar[datetime] = datetime(2016, 1, 1, tzinfo=UTC)
    folder : ClassVar[str]      = "model-gomofs-files"
    names  : ClassVar[tuple[Pattern[str], ...]] = (
        compile(
            r"nos\.gomofs\.2ds\.n(?P<hour>\d{3})\."
            r"(?P<day>\d{8})\.t(?P<cycle>\d{2})z\.nc"
        ),
        compile(
            r"gomofs\.t(?P<cycle>\d{2})z\.(?P<day>\d{8})\.2ds\.n(?P<hour>\d{3})\.nc"
        )
    )
    service: ClassVar[str] = "https://www.ncei.noaa.gov/thredds"

    time: datetime
    """
    The instant the field holds, in UTC.
    """

    def cut(self, columns: range, rows: range) -> ndarray:
        """
        Reads `zeta` on `rows` of `eta_rho` and `columns` of `xi_rho`, in
        one request beside `ocean_time`, the seconds since 2016 the file's
        `units` attribute names.

        Returns:
            The free surface in meters, one row per row of the grid.

        Raises:
            Misdated: When the file's `ocean_time` reads another instant
                      than `time`.
        """
        answer = self.requested(
            ["ocean_time", f"zeta[0:1:0]{bracketed(rows)}{bracketed(columns)}"]
        )
        instant = self.epoch + timedelta(
            seconds = float(asarray(answer["ocean_time"].data)[0])
        )

        if instant != self.time:
            raise Misdated(f"{self.address} holds {instant} rather than {self.time}")

        return asarray(answer["zeta"].data)[0]

    @classmethod
    def first(cls, times: Series) -> Self | None:
        """
        Finds the earliest field the catalog lists in the month the earliest
        of `times` falls in, which every gauge's fetch over the same looks
        finds alike.

        Returns:
            The field, or `None` where `times` is empty or the catalog lists
            no field that month.
        """
        if times.is_empty():
            return None

        month = (
            times.cast(Instant)
                 .dt.truncate("1mo")
                 .min()
        )

        return min(
            cls.listed(month),
            key     = attrgetter("time"),
            default = None
        )

    def grid(self) -> tuple[ndarray, ndarray, ndarray]:
        """
        Reads the position and the mask of every cell of the grid, in one
        request.

        Returns:
            The latitude and the longitude in decimal degrees and the mask,
            each one row per row of the grid.
        """
        answer = self.requested(["lat_rho", "lon_rho", "mask_rho"])

        return tuple(
            asarray(answer[name].data) for name in ("lat_rho", "lon_rho", "mask_rho")
        )

    @classmethod
    def listed(cls, month: datetime) -> list[Self]:
        """
        Lists every `2ds` nowcast file the catalog files under `month`, as
        `catalogued` reads it, reading the instant each holds out of its
        name, or none where the catalog holds no folder for the month and
        answers 404, as it does for September 2025 and for each month past
        the archive's newest.

        Raises:
            HTTPError: When the server refuses the request otherwise, as
                       `Fetched.answered` sets out.
        """
        try:
            listed = cls.catalogued(f"{cls.folder}/{month:%Y/%m}")
        except HTTPError as error:
            if error.response is None or error.response.status_code != 404:
                raise

            return []

        return [found for path in listed if (found := cls.named(path))]

    @classmethod
    def named(cls, path: str) -> Self | None:
        """
        Reads the instant the file at `path` holds out of its name, in
        either form, as its cycle's hour less six hours and plus its nowcast
        hour.

        Returns:
            The field, or `None` where the name is no `2ds` nowcast file's.
        """
        name = path.rsplit("/", 1)[-1]

        for pattern in cls.names:
            if matched := pattern.fullmatch(name):
                cycle = datetime.strptime(matched["day"], "%Y%m%d").replace(tzinfo=UTC)

                return cls(
                    path = path,
                    time = cycle + timedelta(
                        hours = int(matched["cycle"]) - 6 + int(matched["hour"])
                    )
                )

        return None

    def requested(self, clauses: Iterable[str]) -> DatasetType:
        """
        Reads the variables `clauses` name, each beside the slice it takes,
        in one request to the server's DAP2 service, decoding the answer in
        the attempt `Fetched.answered` sends it in.

        Returns:
            The variables, holding the data the slices name.
        """
        return self.answered(
            f"{self.address}.dods?{','.join(clauses)}",
            read = self.unpacked
        )


class GomofsNowcasts(Request):
    """
    The gauge GoMOFS's water level is cut around and the reach the cut
    holds, which `Store.prepare` records as the `manifest.json` of the
    gauge's directory under `data/gauges/gomofs/`.

    The directory holds `cells.parquet`, the row and the column on the grid
    and the position of each wet cell inside the box around the reach, and
    one file per hour, named for the hour, holding `zeta` at each of those
    cells in their order. GoMOFS names no surface `zeta` is measured from,
    the new-form standard name reading only a height above a geopotential
    datum, so a level read here means something only beside another read at
    the same instant.
    """

    reach: Reach
    """
    The reach around the gauge whose box the cut holds.
    """

    station: Identifier
    """
    The key of the gauge in the station catalog.
    """

    @property
    def cells(self) -> Path:
        """
        Names the file holding each wet cell the cut keeps.
        """
        return self.directory / "cells.parquet"

    @cached_property
    def directory(self) -> Path:
        """
        Places the gauge's hours under `data/gauges/gomofs/`, in a directory
        named for the gauge.
        """
        return Store().directory(Source.GAUGES) / "gomofs" / self.station

    @property
    def files(self) -> list[Path]:
        """
        Locates the files `Store.records` names, the file of cells, and the
        file of each hour a fetch has written.
        """
        return [
            *Store.records(self.directory),
            *filter(Path.is_file, [self.cells]),
            *self.written
        ]

    @property
    def fingerprint(self) -> Fingerprint:
        """
        Reads the fingerprint of `files`, as `Fingerprint.read` reads it.
        """
        return Fingerprint.read(self.directory, self.files)

    @property
    def item(self) -> Item:
        """
        Lists the gauge as a row of the ledger `tidemark fetch tides` closes
        on, naming its directory beside the hours it holds.
        """
        return Item(
            count = len(self.written),
            label = self.station,
            link  = self.directory,
            rest  = ("hour", "of GoMOFS's nowcast water level around the gauge")
        )

    @property
    def scale(self) -> float:
        """
        Reads the cosine of the gauge's latitude, which turns a degree of
        longitude into the length of a degree of latitude there.
        """
        return cos(radians(self.reach.gauges[0][0]))

    @cached_property
    def tree(self) -> KDTree:
        """
        Indexes each wet cell by its longitude and latitude in degrees, the
        longitude scaled by `scale`.
        """
        return KDTree(
            column_stack(
                [
                    self.wet["longitude"].to_numpy() * self.scale,
                    self.wet["latitude"].to_numpy()
                ]
            )
        )

    @cached_property
    def wet(self) -> DataFrame:
        """
        Reads each wet cell the cut keeps, its row and its column on the
        grid beside its latitude and its longitude.

        Raises:
            FileNotFoundError: When the directory holds no cells, naming the
                               task that fetches them.
        """
        if not self.cells.is_file():
            raise FileNotFoundError(
                f"{self.cells} does not hold GoMOFS's cells around {self.station}, "
                "which `mise run data:fetch:tides` fetches"
            )

        return read_parquet(self.cells)

    @property
    def written(self) -> list[Path]:
        """
        Locates the file of each hour a fetch has written, in the order of
        the hours.
        """
        return sorted(self.directory.glob("[0-9]*T[0-9][0-9].parquet"))

    def fetch(self, looks: LookFrame) -> int:
        """
        Writes each hour `wanted` gives for the looks at the gauge among
        `looks` that the fetched passes hold, wherever the directory does
        not hold it yet and the catalog lists it, all at once, and the cells
        where the directory holds none.

        The cells come from the first such hour's file, or, where
        the catalog lists none of the gauge's hours, from the field
        `GomofsField.first` finds among every look the fetched passes hold.
        Every field shares one grid, so `nearest` measures even a gauge no
        look reaches.

        Returns:
            The hours written.

        Raises:
            HTTPError: When the server refuses a request, as
                       `Fetched.answered` sets out.
            Misdated: When a file holds another instant than its name reads.
            Truncated: When an answer still ends short of its data once
                       `Fetched.patience` stops sending it again.
        """
        with Store.refresh(self.directory, self) as staged:
            return self.model_copy(update={"directory": staged}).fill(looks)

    def fill(self, looks: LookFrame) -> int:
        """
        Fill the staged grid and hours.
        """
        seen    = looks.filter(col("seen"))
        times   = seen.filter(col(KEY) == self.station)["time"]
        lacking = [hour for hour in self.wanted(times) if not self.path(hour).is_file()]

        if not lacking and self.cells.is_file():
            return 0

        # A field sits in the folder of its cycle's month, up to six hours later.
        hours  = Series(lacking, dtype=Instant)
        months = (
            concat([hours, hours + timedelta(hours=6)])
            .dt.truncate("1mo")
            .unique()
            .sort()
        )
        served = {
            field.time: field
            for listed in Fetched.sent(months, GomofsField.listed)
            for field in listed
        }
        found = [served[hour] for hour in lacking if hour in served]

        if not self.cells.is_file() and (
            field := found[0] if found else GomofsField.first(seen["time"])
        ):
            self.keep(*field.grid())

        consume(Fetched.sent(found, self.save))

        return len(found)

    def keep(self, latitude: ndarray, longitude: ndarray, mask: ndarray):
        """
        Writes the row, the column, and the position of each wet cell inside
        the box around `reach` as the file of cells.
        """
        row, column = nonzero((mask == 1) & self.reach.covers(latitude, longitude))

        with Store.replacing(self.cells) as partial:
            DataFrame(
                {
                    "column"    : column,
                    "latitude"  : latitude[row, column],
                    "longitude" : longitude[row, column],
                    "row"       : row
                },
                schema_overrides = {"column": Int64, "row": Int64}
            ).write_parquet(partial)

    def levels(self, times: Series) -> ndarray:
        """
        Reads the water level at every wet cell at each of `times`,
        interpolated linearly in time between the hourly fields on either
        side.

        Returns:
            The level in meters, one row per instant and one column per
            row of the file of cells, NaN through each row whose fields
            the directory lacks.
        """
        instants = times.cast(Instant)
        before   = instants.dt.truncate("1h")
        after    = before + timedelta(hours=1)
        weights  = ((instants - before).dt.total_microseconds() / 3_600e6).to_numpy()
        lacking  = full(self.wet.height, nan)
        held     = {
            hour: read_parquet(path)["zeta"].to_numpy()
            for hour in {*before, *after}
            if (path := self.path(hour)).is_file()
        }

        # (instants, cells)
        return (
            (1 - weights[:, None]) * asarray(
                [held.get(hour, lacking) for hour in before]
            )
            + weights[:, None] * asarray([held.get(hour, lacking) for hour in after])
        )

    def nearest(self, latitude: ndarray, longitude: ndarray) -> tuple[ndarray, ndarray]:
        """
        Finds the wet cell nearest each position and how far it lies, on the
        sphere `Reach` measures on.

        Returns:
            The row of each nearest cell in the file of cells, and its
            distance in meters.
        """
        _, found = self.tree.query(
            column_stack([asarray(longitude) * self.scale, asarray(latitude)])
        )
        cells = self.wet[found]

        return found, Reach.RADIUS * Position(
            asarray(latitude),
            asarray(longitude)
        ).separation(
            Position(cells["latitude"].to_numpy(), cells["longitude"].to_numpy())
        )

    @classmethod
    def over(cls, config: PipelineConfig, station: str, stations: StationFrame) -> Self:
        """
        Builds the request for GoMOFS's water level around `station`, within
        the wider of the reaches `config` names for the two grids, which
        holds every pixel a pass at the gauge reduces.
        """
        return cls(
            reach = Reach(
                gauges = tuple(
                    (
                        stations.filter(col(KEY) == station)
                                .select("latitude", "longitude")
                                .rows()
                    )
                ),
                meters = max(config.reach_m, config.unsmoothed_reach_m)
            ),
            station = station
        )

    def path(self, hour: datetime) -> Path:
        """
        Names the file holding the field of `hour`.
        """
        return self.directory / f"{hour:%Y%m%dT%H}.parquet"

    def save(self, field: GomofsField):
        """
        Writes `zeta` at each wet cell of `field` as Parquet, as
        `Store.replacing` sets out, cutting the field to the rows and the
        columns of the grid the wet cells span.
        """
        row, column = (self.wet[name].to_numpy() for name in ("row", "column"))
        rows        = range(row.min(), row.max() + 1)
        columns     = range(column.min(), column.max() + 1)
        cut         = field.cut(columns=columns, rows=rows)

        with Store.replacing(self.path(field.time)) as partial:
            DataFrame(
                {"zeta": cut[row - rows.start, column - columns.start]},
                schema = {"zeta": Float32}
            ).write_parquet(partial)

    @staticmethod
    def wanted(times: Series) -> list[datetime]:
        """
        Lists every hour whose field a level read within a minute of one of
        `times` interpolates between, since a pass's instant, the median of
        its pixels', sits seconds from the instant its look names.

        Returns:
            Each hour once, in order.
        """
        instants = times.cast(Instant)

        return (
            datetime_ranges(
                (instants - timedelta(minutes=1)).dt.truncate("1h"),
                (instants + timedelta(minutes=1)).dt.truncate("1h") + timedelta(
                    hours = 1
                ),
                "1h",
                eager = True
            )
            .explode()
            .unique()
            .sort()
            .to_list()
        )
