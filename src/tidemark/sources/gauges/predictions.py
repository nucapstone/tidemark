"""
Reads the tide NOAA's CO-OPS Data API predicts at a harmonic station
from the constants NOAA publishes for it, every six minutes of each
year from SWOT's launch on, which `tidemark fetch tides`, run by the
`data:fetch:tides` task, writes under `data/gauges/predictions/`, and which
`Heads` reads at each pass's instant.
"""

from datetime  import UTC, date, datetime
from functools import cached_property
from numpy     import interp
from pathlib   import Path
from polars    import Float64, Series, col, concat, read_csv, read_parquet
from typing    import ClassVar

from tidemark.analysis.geodesy.datums  import Datum
from tidemark.analysis.pipeline.config import Identifier
from tidemark.site.identity.terminal   import Item
from tidemark.sources.gauges.frames    import Instant
from tidemark.sources.gauges.schemas   import CoopsLevels
from tidemark.sources.storage.releases import Credit, Pack
from tidemark.sources.storage.store    import Fingerprint, Request, Source, Store


class CoopsPredictions(Request):
    """
    The harmonic station a predicted tide is read for and the datum it
    sits on, which `Store.prepare` records as the `manifest.json` of the
    station's directory under `data/gauges/predictions/`.

    Each year is asked for as the six-minute `predictions` product in meters
    and in GMT, the interval for which the Data API answers a year at most
    per query. The Data API predicts from the constants NOAA publishes, so
    a station NOAA has removed whose constants it still publishes, as it
    does Fort Point, 8423898, keeps answering. The Data API writes the CSV's
    header as `Date Time, Prediction`.
    """

    credit: ClassVar[Credit] = Credit(
        cut = (
            "This tar holds NOAA's six-minute predicted tide on MSL at each "
            "harmonic station a head reads, a year to a file, as `tidemark fetch "
            "tides` requested it from the CO-OPS Data API, and leaves out the "
            "EC2015 tidal database."
        )
    )
    """
    How the fetch cuts the tar's files, which the release's `NOTICE.md` sets
    under the tar's name.
    """

    # SWOT launched on 16 December 2022, so no pass falls before this year.
    first: ClassVar[int] = 2022

    pack: ClassVar[Pack] = Pack.COOPS_PREDICTIONS

    station : Identifier
    datum   : Datum = Datum.MSL

    @cached_property
    def directory(self) -> Path:
        """
        Places the station's years under `data/gauges/predictions/`, in a
        directory named for the station.
        """
        return Store().directory(Source.GAUGES) / "predictions" / self.station

    @property
    def files(self) -> list[Path]:
        """
        Locates the files `Store.records` names and the file of each year a
        fetch has written.
        """
        return [
            *Store.records(self.directory),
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
        Lists the station as a row of the ledger `tidemark fetch tides`
        closes on, naming its directory beside the years it holds.
        """
        return Item(
            count = len(self.written),
            label = self.station,
            link  = self.directory,
            rest  = ("year", "of NOAA's six-minute predicted tide on MSL")
        )

    @property
    def lacking(self) -> list[int]:
        """
        Lists each of `years` whose file the directory does not hold.
        """
        return [year for year in self.years if not self.path(year).is_file()]

    @property
    def written(self) -> list[Path]:
        """
        Locates the file of each year a fetch has written.
        """
        return [*filter(Path.is_file, map(self.path, self.years))]

    @property
    def years(self) -> range:
        """
        Counts the years from `first` through the current one, in UTC.
        """
        return range(self.first, datetime.now(UTC).year + 1)

    def at(self, times: Series) -> Series:
        """
        Reads the predicted tide at each of `times`, interpolated linearly
        between the six-minute predictions on either side.

        Returns:
            The tide in meters above `datum`.

        Raises:
            FileNotFoundError: When the directory holds no year one of
                               `times` falls in, naming the task that
                               fetches it.
        """
        instants = times.cast(Instant)

        if missing := sorted(
            year
            for year in instants.dt.year().unique()
            if not self.path(year).is_file()
        ):
            raise FileNotFoundError(
                f"{self.directory} holds no predicted tide for {missing}, which "
                f"`mise run data:fetch:tides` fetches"
            )

        held = concat(map(read_parquet, self.written)).sort("time")

        return Series(
            "tide",
            interp(
                instants.dt.epoch("us").to_numpy(),
                held["time"].dt.epoch("us").to_numpy(),
                held["tide"].to_numpy()
            )
        )

    def fetch(self) -> int:
        """
        Writes each of `years` the directory does not hold yet under this
        request, each whole, since the Data API predicts a year to its end
        before it begins.

        Returns:
            The years written.

        Raises:
            HTTPError: When the Data API refuses a query, as
                       `CoopsLevels.table` sets out.
        """
        with Store.refresh(self.directory, self) as staged:
            candidate = self.model_copy(update={"directory": staged})
            lacking   = candidate.lacking
            for year in lacking:
                candidate.save(year)

        return len(lacking)

    def lags(self, instant: datetime) -> bool:
        """
        Reads whether the directory lacks a year of `years` or records
        another request than this one, either of which a release published
        at `instant` may fill, since a year's file is whole once written.
        """
        return bool(self.lacking) or not Store.matches(self.directory, self)

    def path(self, year: int) -> Path:
        """
        Names the file holding `year`'s predictions.
        """
        return self.directory / f"{year}.parquet"

    def save(self, year: int):
        """
        Asks the Data API for every six-minute prediction of `year` and
        writes them as Parquet, as `Store.replacing` sets out, `time` beside
        `tide`.

        Raises:
            HTTPError: When the Data API refuses the query or finds no
                       prediction, as `CoopsLevels.table` sets out.
        """
        table = CoopsLevels.table(
            "Date Time",
            application = "tidemark",
            begin_date  = f"{date(year, 1, 1):%Y%m%d}",
            datum       = self.datum.name,
            end_date    = f"{date(year, 12, 31):%Y%m%d} 23:54",
            format      = "csv",
            interval    = "6",
            product     = "predictions",
            station     = self.station,
            time_zone   = "gmt",
            units       = "metric"
        )

        if table is None:
            raise FileNotFoundError(
                f"NOAA's CO-OPS Data API predicts no tide at {self.station} in {year}"
            )

        with Store.replacing(self.path(year)) as partial:
            read_csv(table, new_columns=["time", "tide"]).select(
                (
                    col("time").str.to_datetime("%Y-%m-%d %H:%M", time_zone="UTC")
                               .cast(Instant)
                ),
                col("tide").cast(Float64)
            ).write_parquet(partial)

    def seed(self, staged: Path) -> int:
        """
        Moves into the directory each year of `years` it lacks that the
        release's tar unpacked under `staged` holds for the station, once
        the directory is readied for this request, where `Store.matches`
        reads the unpacked `manifest.json` as recording it.

        Args:
            staged: The directory a release's tar was unpacked in, holding
                    each file under its path below `data/`.

        Returns:
            How many years it moved.
        """
        unpacked = Store().staged(self.directory, staged)

        if not Store.matches(unpacked, self):
            return 0

        taken = {
            year: held
            for year in self.lacking
            if (held := unpacked / self.path(year).name).is_file()
        }

        if taken:
            with Store.refresh(self.directory, self) as staged:
                for year, held in taken.items():
                    held.replace(staged / self.path(year).name)

        return len(taken)
