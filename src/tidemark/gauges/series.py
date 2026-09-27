"""
Loads each gauge's water level series into one frame, reading every range
of the gauge's record the NERACOOS ERDDAP answered with beside any file
the stakeholder provides for the same gauge. `tidemark fetch gauges`, which
the `data:gauges` task runs, fetches what each gauge's record lacks, and
`load_series` reads it.
"""

from collections.abc import Sequence
from datetime        import UTC, date, datetime, time, timedelta
from operator        import attrgetter
from pathlib         import Path
from polars          import DataFrame, Datetime, LazyFrame, any_horizontal, col, concat, len as len_, lit, read_parquet
from polars          import scan_parquet
from pydantic        import AwareDatetime, BaseModel
from requests        import HTTPError
from typing          import Self

from tidemark.gauges.frames   import KEY, SeriesFrame, SeriesSchema
from tidemark.gauges.schemas  import ErddapRecord, ErddapVariables
from tidemark.pipeline.config import Days, Identifier, Names
from tidemark.storage.cache   import Request, Source, Store


class ErddapRequest(Request):
    """
    The dataset a gauge's series is read from and the columns every query
    of it asks the NERACOOS ERDDAP for, which `Store.prepare` records as the
    `manifest.json` of the gauge's directory.
    """

    dataset   : Identifier
    variables : Names

    @classmethod
    def from_dataset(cls, identifier: str) -> Self:
        """
        Asks the NERACOOS ERDDAP which columns of a series the dataset
        `identifier` publishes.

        Returns:
            The request for the time, the water surface elevation, and each
            QARTOD flag column the dataset publishes.
        """
        return cls(
            dataset   = identifier,
            variables = ErddapVariables.from_dataset(identifier).series
        )

    def save(self, covered: Range, path: Path):
        """
        Asks the NERACOOS ERDDAP for every reading taken inside `covered`
        and writes the Parquet file it answers with to `path`, writing
        an empty series carrying the requested columns where no reading
        matches.

        Raises:
            HTTPError  : When the server refuses the query for any reason
                         but an empty range or a status the session retries,
                         such as a dataset id it does not carry.
            RetryError : When the server still answers a status the session
                         retries once its last retry has run.
        """
        try:
            path.write_bytes(ErddapRecord.answered(self.url(covered)).content)
        except HTTPError as refused:
            # ERDDAP answers a query no reading matches with a 404 naming it.
            if "Your query produced no matching results" not in refused.response.text:
                raise
            (
                SeriesSchema.empty()
                            .select(self.variables)
                            .write_parquet(path)
            )

    def url(self, covered: Range) -> str:
        """
        Builds the address of the query through `erddapy`, asking for the
        server's Parquet response and for every reading taken at or after
        the first instant of `covered` and before its end.

        Returns:
            That address.
        """
        return ErddapRecord.tabledap().get_download_url(
            constraints = {"time<": covered.end, "time>=": covered.start},
            dataset_id  = self.dataset,
            response    = "parquet",
            variables   = self.variables
        )


class Range(BaseModel, extra="forbid", frozen=True):
    """
    The instants one query of a gauge's record covers, from its first
    instant up to the instant after its last, which name the file the
    ERDDAP's answer is saved in.
    """

    end   : AwareDatetime
    start : AwareDatetime

    @property
    def name(self) -> str:
        """
        Joins the two instants in the basic format of ISO 8601, separated
        by the double hyphen ISO 8601-1:2019 permits in place of its usual
        slash, which a path would read as a directory separator.

        Returns:
            The name of the file the answer is saved in, such as
            `20260826T103000Z--20260927T134500Z.parquet`.
        """
        return f"{self.start:%Y%m%dT%H%M%SZ}--{self.end:%Y%m%dT%H%M%SZ}.parquet"

    @classmethod
    def from_path(cls, path: Path) -> Self:
        """
        Reads the range a saved answer's file name records.

        Returns:
            The range the name joins.
        """
        start, end = map(datetime.fromisoformat, path.stem.split("--"))

        return cls(end=end, start=start)

    def overlaps(self, other: Range) -> bool:
        """
        Reads whether this range and `other` share any instant.
        """
        return self.start < other.end and other.start < self.end

    def superseded(self, asked: Sequence[Range]) -> bool:
        """
        Reads whether another of `asked` covers every instant this range
        covers, which leaves out a range equal to this one, since a fetch
        landing in the same second as the one before it saves its newest
        range under the name that range already takes.
        """
        return any(
            covered != self and covered.start <= self.start and self.end <= covered.end
            for covered in asked
        )

    @classmethod
    def whole(cls, end: datetime) -> Self:
        """
        Covers a gauge's whole record up to `end`, from 1970-01-01, the
        instant ERDDAP counts every time from, which falls before the first
        reading of any gauge.

        Returns:
            That range.
        """
        return cls(end=end, start=datetime.fromtimestamp(0, UTC))


class Series(BaseModel, extra="forbid", frozen=True):
    """
    One gauge's water level series, meaning the ranges of its record the
    NERACOOS ERDDAP answered with, the file the stakeholder may provide for
    it, and the frame the two make together over a span.

    Each gauge keeps one directory under `data/gauges/`, holding one file
    for each range beside the `manifest.json` naming the columns every range
    carries.
    """

    station: Identifier

    @property
    def directory(self) -> Path:
        """
        Places the gauge's ranges under `data/gauges/`, in a directory named
        for the station.

        Returns:
            That directory, whether or not a fetch has created it yet.
        """
        return Store().directory(Source.GAUGES) / self.station

    @property
    def extent(self) -> tuple[datetime | None, datetime | None]:
        """
        Finds the first and the newest reading the gauge's ranges hold.

        Returns:
            Both instants, or `None` for both where the ranges hold no
            reading.
        """
        return (
            self.scanned(self.ranges)
                .select(first=col("time").min(), last=col("time").max())
                .collect()
                .row(0)
        )

    @property
    def holding(self) -> str:
        """
        Names the days the gauge's ranges hold readings over.

        Returns:
            The days of the first and the newest reading, or `none` where the
            ranges hold no reading.
        """
        first, last = self.extent

        return (
            "none" if first is None else
            f"readings from {first:%Y-%m-%d} to {last:%Y-%m-%d}"
        )

    @property
    def provided(self) -> Path:
        """
        Locates the file the stakeholder may provide for this gauge, which
        carries the columns the ERDDAP answers with under the same names.

        Returns:
            `data/provided/gauges/<station>.parquet`, whether or not the
            stakeholder has provided it.
        """
        return Store().provided / Source.GAUGES / f"{self.station}.parquet"

    @property
    def ranges(self) -> list[Range]:
        """
        Reads which ranges of its record the gauge holds from the names
        of the files in its directory, leaving out any file an interrupted
        fetch left under a temporary name.

        Returns:
            Those ranges in the order of the instants they end on, which is
            the order they were fetched in wherever two of them overlap.
        """
        return sorted(
            map(Range.from_path, self.directory.glob("*.parquet")),
            key = attrgetter("end")
        )

    def fetch(self, *, refresh: bool = False, start: date | None = None) -> str:
        """
        Fetches what the gauge's record lacks from the NERACOOS ERDDAP
        into its directory, asking for each range through the request
        `ErddapRequest.from_dataset` builds, and saves each answer as its
        own file.

        A fetch of a gauge holding no range, or of any gauge under
        `refresh`, asks for the whole record from `start` to now. Any other
        fetch asks for:

        - Its newest range again, from that range's first instant to now,
          while the newest reading the gauge holds falls less than 30 days
          after that instant
        - A new newest range once that reading falls 30 days or more after
          it, from three hours before that reading to now, since a reading
          can reach the ERDDAP more than an hour after it is taken
        - An earlier range, from `start` to the first instant its ranges
          cover, only where `start` falls before that instant

        A range whose every instant a range fetched here covers is removed
        once the new answer is saved, which bounds how many files a gauge
        keeps. A dataset publishing other columns than its `manifest.json`
        records empties the directory first, so the whole record is fetched
        again. Each file is written under a temporary name and then renamed,
        so an interrupted fetch never leaves a partial file under a name a
        later fetch reads as a range the gauge holds, and the next fetch of
        the gauge removes the partial file.

        Args:
            refresh : Whether to fetch the record again from `start`, or
                      from the gauge's first reading, replacing every range
                      that fetch covers.
            start   : The first day to fetch, in UTC, or `None` for the
                      gauge's first reading.

        Returns:
            The line `tidemark fetch gauges` prints for this gauge, naming
            how many readings it fetched and the days its ranges now hold.
        """
        request = ErddapRequest.from_dataset(self.station)
        Store().prepare(self.directory, request)

        for stale in self.directory.glob("*.part"):
            stale.unlink()

        held  = self.ranges
        first = None if start is None else datetime.combine(start, time(tzinfo=UTC))
        asked = self.lacking(
            first = first,
            held  = [] if refresh else held,
            now   = datetime.now(UTC).replace(microsecond=0)
        )

        for covered in asked:
            partial = self.directory / f"{covered.name}.part"
            request.save(covered, partial)
            partial.replace(self.directory / covered.name)

        for older in held:
            if older.superseded(asked):
                (self.directory / older.name).unlink()

        size = (
            self.scanned(asked)
                .select(len_())
                .collect()
                .item()
        )
        return (
            f"Fetched {size:,} {'reading' if size == 1 else 'readings'} of "
            f"{self.station}, holding {self.holding}"
        )

    def frame(self, span: Days) -> SeriesFrame:
        """
        Reads the series over `span` into one frame, one row per reading,
        ordered by time.

        Every range overlapping the span is read, and wherever two ranges
        hold readings at one instant, those of the range fetched later are
        kept, since a reading the server revised between the two fetches
        would otherwise appear twice.

        A provided file's readings fall into stretches, a new stretch
        starting wherever two of them sit more than an hour apart. Across
        each stretch, from its first reading to its last, the readings the
        file carries replace the ones the ERDDAP answered with, and every
        reading outside every stretch comes from the ERDDAP.

        Returns:
            The series, checked against `SeriesSchema` and carrying its
            columns in the order `SeriesSchema.columns` gives.

        Raises:
            FileNotFoundError : When no fetch has saved any range of the
                                gauge's record, naming the command that
                                fetches it.
            ValueError        : When the span ends before the day it starts.
        """
        ranges = self.ranges

        if not ranges:
            raise FileNotFoundError(
                f"{self.station} has no series fetched, which tidemark fetch gauges "
                f"{self.station} fetches"
            )

        opening, after = span.ordered().instants
        wanted         = Range(end=after, start=opening)
        fetched        = (
            self.scanned([covered for covered in ranges if covered.overlaps(wanted)])
                .filter(col("time").is_between(opening, after, closed="left"))
                .collect()
        )
        supplied = self.supplied(span)
        # An hour spans four fifteen-minute steps, the coarsest step a gauge reads at.
        stretches = (
            supplied.sort("time")
                    .group_by(
                        (
                            (col("time").diff() > timedelta(hours=1))
                            .fill_null(False)
                            .cum_sum()
                        ),
                        maintain_order = True
                    )
                    .agg(first=col("time").min(), last=col("time").max())
        )
        replaced = any_horizontal(
            lit(False),
            *(
                col("time").is_between(first, last)
                for first, last in stretches.select("first", "last").iter_rows()
            )
        )
        readings = concat([supplied, fetched.remove(replaced)], how="diagonal_relaxed")

        # The ERDDAP sometimes repeats the first reading of a month, every column alike.
        return SeriesSchema.validate(
            (
                readings.unique(maintain_order=True)
                        .with_columns(
                            col("navd88_meters").fill_nan(None),
                            lit(self.station).alias(KEY)
                        )
                        .sort("time", maintain_order=True)
            )
        ).select(SeriesSchema.columns())

    def lacking(
        self,
        *,
        first : datetime | None,
        held  : Sequence[Range],
        now   : datetime
    ) -> list[Range]:
        """
        Decides which ranges a fetch asks for, from what the gauge holds and
        the first instant the fetch reaches back to.

        Args:
            first : The first instant to fetch, or `None` for the gauge's
                    first reading.
            held  : The ranges the gauge holds, in the order `ranges` gives,
                    or none where the whole record is fetched again.
            now   : The instant the fetch runs at, which ends the newest
                    range it asks for.

        Returns:
            The whole record where the gauge holds no range, and otherwise
            its newest range beside any earlier one, as `fetch` sets out.
        """
        if not held:
            return [Range.whole(now) if first is None else Range(end=now, start=first)]

        earliest = min(covered.start for covered in held)
        newest   = held[-1]
        _, last  = self.extent
        full     = last is not None and last - newest.start >= timedelta(days=30)
        # Three hours outlasts the hour and more a reading can take to reach the ERDDAP.
        renewed = Range(
            end   = now,
            start = (last - timedelta(hours=3)).replace(microsecond=0)
                    if full else newest.start
        )

        return (
            [Range(end=earliest, start=first), renewed]
            if first is not None and first < earliest else [renewed]
        )

    def scanned(self, ranges: Sequence[Range]) -> LazyFrame:
        """
        Reads the files `ranges` names as one table, keeping at each instant
        only the readings of the range latest among them.

        An empty series leads the table, so every column the schema declares
        is present and an empty list of ranges reads as no reading at all.

        Args:
            ranges: The ranges to read, in the order they were fetched in.

        Returns:
            The readings, not yet read from disk.
        """
        return (
            concat(
                [
                    (
                        SeriesSchema.empty()
                                    .lazy()
                                    .with_columns(fetched=lit(0))
                    ),
                    *(
                        scan_parquet(self.directory / covered.name).with_columns(
                            fetched = lit(order)
                        )
                        for order, covered in enumerate(ranges)
                    )
                ],
                how = "diagonal_relaxed"
            )
            .filter(col("fetched") == col("fetched").max().over("time"))
            .drop("fetched", KEY)
        )

    def supplied(self, span: Days) -> DataFrame:
        """
        Reads the readings a provided file carries inside `span`.

        Each time is read as UTC, so a time the file writes with no zone
        counts as UTC and a time in another zone is converted. An empty
        series forms no stretch in `frame`, so it replaces nothing.

        Returns:
            Those readings, none where the file holds no reading inside
            the span, or an empty series where the stakeholder has
            provided no file for this gauge.
        """
        if not self.provided.is_file():
            return SeriesSchema.empty()

        return (
            read_parquet(self.provided)
            .with_columns(col("time").cast(Datetime("us", "UTC")))
            .filter(col("time").is_between(*span.instants, closed="left"))
        )


def load_series(*, span: Days, station: str) -> SeriesFrame:
    """
    Loads one gauge's water level series over `span`, as `tidemark fetch
    gauges` fetched it and with any file the stakeholder provides for the
    gauge preferred across each stretch of the readings that file carries.

    Args:
        span    : The first and the last day the series covers, both in UTC.
        station : The key the station catalog files the gauge under, which
                  is the gauge's NERACOOS ERDDAP dataset id.

    Returns:
        The series, one row per reading, carrying the station, the UTC
        instant, the water surface elevation the network publishes in meters
        above NAVD 88, and each QARTOD flag, which stays empty where the
        gauge's dataset publishes none.
    """
    return Series(station=station).frame(span)
