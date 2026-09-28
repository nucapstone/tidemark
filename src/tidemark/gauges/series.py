"""
Loads each gauge's water level series into one frame, reading the Parquet
file the NERACOOS ERDDAP answered with beside any file the stakeholder
provides for the same gauge. `tidemark fetch gauges`, which the
`data:fetch:gauges` task runs, fetches the file, and `load_series` reads it.
"""

from datetime import timedelta
from erddapy  import ERDDAP
from pathlib  import Path
from polars   import DataFrame, Datetime, any_horizontal, col, concat, lit, read_parquet, scan_parquet
from pydantic import BaseModel
from requests import HTTPError
from typing   import Self

from tidemark.gauges.frames   import KEY, SeriesFrame, SeriesSchema
from tidemark.gauges.schemas  import ErddapRecord, ErddapVariables
from tidemark.pipeline.config import Days, Identifier, Names
from tidemark.storage.store   import Request, Source, Store


class ErddapRequest(Request):
    """
    The query a series fetch sends the NERACOOS ERDDAP, naming the dataset,
    the days it covers, and the columns it asks for.
    """

    dataset   : Identifier
    span      : Days
    variables : Names

    @property
    def url(self) -> str:
        """
        Builds the address of the query through `erddapy`, asking for the
        server's Parquet response and for every reading taken at or after
        the start of the first day and before the start of the day after
        the last.

        Returns:
            That address.
        """
        return ERDDAP(
            protocol = "tabledap",
            response = "parquet",
            server   = ErddapRecord.service
        ).get_download_url(
            constraints = dict(zip(("time>=", "time<"), self.span.instants)),
            dataset_id  = self.dataset,
            variables   = self.variables
        )

    @classmethod
    def from_dataset(cls, identifier: str, span: Days) -> Self:
        """
        Asks the NERACOOS ERDDAP which columns of a series the dataset
        `identifier` publishes, and builds the query for them over `span`.

        Returns:
            The query for the time, the water surface elevation, and each
            QARTOD flag column the dataset publishes.
        """
        return cls(
            dataset   = identifier,
            span      = span,
            variables = ErddapVariables.from_dataset(identifier).series
        )

    def save(self, path: Path):
        """
        Sends the query to the NERACOOS ERDDAP and writes the Parquet file
        it answers with to `path`, writing an empty series carrying the
        requested columns where no reading matches.

        Raises:
            HTTPError: When the server refuses the query for any reason
                       but an empty span, such as a dataset id it does not
                       carry.
        """
        try:
            path.write_bytes(ErddapRecord.answered(self.url).content)
        except HTTPError as refused:
            # ERDDAP answers a query no reading matches with a 404 naming it.
            if "Your query produced no matching results" not in refused.response.text:
                raise
            (
                SeriesSchema.empty()
                            .select(self.variables)
                            .write_parquet(path)
            )


class Series(BaseModel, extra="forbid", frozen=True):
    """
    One gauge's water level series over one span, meaning where its fetched
    file sits, where a file the stakeholder provides sits, and the frame the
    two make together.

    Each station and span keeps a directory of its own under `data/gauges/`,
    so fetching a second span of a gauge leaves the first in place.
    """

    span    : Days
    station : Identifier

    @property
    def directory(self) -> Path:
        """
        Places the series under `data/gauges/`, in a directory named for the
        station holding one directory named for each span.

        Returns:
            That directory, whether or not a fetch has created it yet.
        """
        return Store().directory(Source.GAUGES) / self.station / self.span.name

    @property
    def fetched(self) -> Path:
        """
        Locates the Parquet file the ERDDAP answered with.

        Returns:
            `series.parquet` in the series' own directory.
        """
        return self.directory / "series.parquet"

    @property
    def frame(self) -> SeriesFrame:
        """
        Reads the series into one frame, one row per reading, ordered by
        time.

        A provided file's readings fall into stretches, a new stretch
        starting wherever two of them sit more than an hour apart. Across
        each stretch, from its first reading to its last, the readings the
        file carries replace the ones the ERDDAP answered with, and every
        reading outside every stretch comes from the ERDDAP.

        Returns:
            The series, checked against `SeriesSchema` and carrying its
            columns in the order `SeriesSchema.columns` gives.

        Raises:
            FileNotFoundError: When no fetch has written the series for this
                               station and span, naming the command that
                               fetches it.
        """
        if not self.fetched.is_file():
            raise FileNotFoundError(
                f"{self.station} has no series fetched over {self.span.name}, which "
                f"tidemark fetch gauges {self.station} --start {self.span.start} "
                f"--end {self.span.end} fetches"
            )

        supplied = self.supplied
        # An hour spans four fifteen-minute intervals, the coarsest a gauge reads at.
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
        covered = any_horizontal(
            lit(False),
            *(
                col("time").is_between(first, last)
                for first, last in stretches.select("first", "last").iter_rows()
            )
        )
        readings = concat(
            [supplied, read_parquet(self.fetched).remove(covered)],
            how = "diagonal_relaxed"
        )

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
    def size(self) -> int:
        """
        Counts the readings the fetched file holds.

        Returns:
            The number of rows in `series.parquet`, which a fetch that found
            no reading in the span writes as none.
        """
        return (
            scan_parquet(self.fetched)
            .select(col("time").len())
            .collect()
            .item()
        )

    @property
    def supplied(self) -> DataFrame:
        """
        Reads the readings a provided file carries inside the span.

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
            .filter(col("time").is_between(*self.span.instants, closed="left"))
        )

    def fetch(self) -> str:
        """
        Fetches the series from the NERACOOS ERDDAP into its directory,
        sending the query `ErddapRequest.from_dataset` builds for the
        gauge's dataset.

        A directory whose `manifest.json` records the same request and
        already holds the file is left as it is, so a rerun fetches only the
        stations and spans no earlier fetch finished. The file is written
        under a temporary name and then renamed, so an interrupted fetch
        never leaves a partial file under the name a rerun reads as done.

        Returns:
            The line `tidemark fetch gauges` prints for this series, naming
            how many readings it fetched or kept from an earlier fetch.
        """
        request = ErddapRequest.from_dataset(self.station, self.span)
        Store().prepare(self.directory, request)
        done = "Kept"

        if not self.fetched.is_file():
            partial = self.fetched.with_suffix(".part")
            request.save(partial)
            partial.replace(self.fetched)
            done = "Fetched"

        size = self.size

        return (
            f"{done} {size:,} {'reading' if size == 1 else 'readings'} of "
            f"{self.station} over {self.span.name}"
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
    return Series(span=span, station=station).frame
