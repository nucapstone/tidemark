"""
Holds every Maine tide gauge the SWOT fetch keeps samples around in one
table the package ships as `stations.parquet`, carrying the low-cost gauges
the NERACOOS ERDDAP publishes beside the NOAA stations and the USGS gauges
whose datums are already established. `Catalog.shipped` reads that table
and `Catalog.assembled` builds it again from the services, which is what
`tidemark catalog` and the `data:catalog` task run, and `load_series` reads
one gauge's series through the row the table carries for it.
"""

lazy from collections         import Counter
from collections.abc          import Callable, Iterable, Sequence
lazy from functools           import partial
lazy from importlib.resources import files
lazy from more_itertools      import partition
lazy from operator            import attrgetter
lazy from pathlib             import Path
lazy from polars              import String, col, from_dicts, read_parquet, struct, when
from pydantic                 import BaseModel
lazy from typing              import Self

lazy from tidemark.docs.outputs import Table
from tidemark.gauges.frames     import COOPS, KEY, SeriesFrame, StationFrame, StationSchema
lazy from tidemark.gauges.schemas import (
    CoopsRoster,
    CoopsStation,
    ErddapCatalog,
    ErddapDataset,
    ErddapVariables,
    Fetched,
    HohonuStation
)
lazy from tidemark.gauges.series   import CoopsSeries, ErddapSeries
lazy from tidemark.gauges.vendors  import Vendor
lazy from tidemark.geodesy.datums  import Datum
from tidemark.identity.terminal    import Item, Notice, Sheet
lazy from tidemark.pipeline.config import Days

type Read = Callable[[], tuple[dict[str, object], list[Notice]]]

LIVE = "_live"


class Catalog(BaseModel, extra="forbid"):
    """
    The station table beside the notices a rebuild gathered about what it
    could not read from the services, and the dataset id of each gauge it
    left out of the table because no vendor is declared under the prefix the
    id opens on.

    Constructing one validates the table against `StationSchema`, so every
    catalog holds a frame whose columns, types, and values that schema
    accepts.
    """

    stations   : StationFrame
    notices    : list[Notice] = []
    undeclared : list[str]    = []

    @property
    def anchors(self) -> StationFrame:
        """
        Narrows the table to the gauges whose vertical reference an agency
        has already established.

        Returns:
            The NOAA stations and the USGS gauges.
        """
        return self.stations.filter(StationSchema.anchored())

    @property
    def coops(self) -> StationFrame:
        """
        Narrows the table to the rows whose `source` names CO-OPS.

        Returns:
            The NOAA stations, whose series arrive from the CO-OPS Data API.
        """
        return self.stations.filter(col("source") == COOPS)

    @property
    def ledger(self) -> Sheet:
        """
        Lists the table as the one row of the ledger `tidemark catalog`
        closes on, counting its stations beside how many each service
        supplied, the largest share first.
        """
        supplied = self.stations["source"].value_counts(sort=True).iter_rows()
        note     = ", ".join(f"{count} {source}" for source, count in supplied)

        return Sheet.tables(
            [
                Item(
                    count = self.stations.height,
                    label = self.destination().name,
                    link  = self.destination(),
                    rest  = ("station", note)
                )
            ]
        )

    @property
    def low_cost(self) -> StationFrame:
        """
        Narrows the table to the low-cost gauges, whose vertical reference
        no agency has established.

        Returns:
            The targets, whose sensor elevation the comparison estimates.
        """
        return self.stations.filter(~StationSchema.anchored())

    @property
    def noaa(self) -> list[CoopsSeries]:
        """
        Builds the series of each NOAA station the table carries, read from
        the CO-OPS Data API on the datum its row names through the datum
        heights the row keeps, in the table's own order.
        """
        return [
            CoopsSeries.model_validate(row)
            for row in self.coops.select(*CoopsSeries.model_fields).to_dicts()
        ]

    @property
    def positions(self) -> list[dict[str, object]]:
        """
        Lists every gauge the way the site reads it, meaning every column
        the table carries, each datum named as the services list it and each
        vendor as `Vendor.known` spells it. Every position keeps its full
        precision, and an empty or blank string becomes null.

        Returns:
            One entry per gauge, in the order of their names.
        """
        return (
            self.stations.sort("name")
                .with_columns(
                    when(col(String).str.strip_chars() != "").then(col(String))
                )
                .with_columns(
                    col("datum").replace(
                        {datum.value: datum.listed for datum in Datum}
                    ),
                    col("vendor").replace(
                        {prefix: vendor.name for prefix, vendor in (
                            Vendor.known()
                                  .items()
                        )}
                    )
                )
                .to_dicts()
        )

    @property
    def unsurveyed(self) -> StationFrame:
        """
        Narrows the table to the gauges no survey has reached.

        Returns:
            The gauges carrying no surveyed sensor elevation.
        """
        return self.stations.filter(~StationSchema.surveyed())

    @property
    def vendors(self) -> str:
        """
        Writes the table the page on the catalog sets out the vendors in,
        one row per vendor `Vendor.known` declares, naming its prefix, its
        name linked to its home page where it has one, whether its gauges
        are anchors or targets, and how many of them the table carries.
        """
        counted = Counter(self.stations["vendor"])

        return str(
            Table(
                headers = ["Prefix", "Vendor", "Its Gauges", "Gauges in the Table"],
                rows    = [
                    [
                        f"`{vendor.prefix}`",
                        vendor.linked,
                        "Anchors" if vendor.anchor else "Targets",
                        str(counted[vendor.prefix])
                    ]
                    for vendor in Vendor.known().values()
                ]
            )
        )

    @property
    def written(self) -> StationFrame:
        """
        Orders the table's columns the way the schema declares them.

        Returns:
            The table in the order `stations.parquet` carries, which is
            also the order a comparison against another catalog reads.
        """
        return self.stations.select(StationSchema.columns())

    @classmethod
    def assembled(
        cls,
        shipped : Self | None = None,
        *,
        track   : Callable[[Sequence[Read]], Iterable[Read]] = iter
    ) -> Self:
        """
        Reads every service the catalog draws on and assembles the table
        they describe between them, sending every station's read at once and
        waiting on each as `track` hands it over, which a bar counting the
        reads passes through.

        Each NOAA station takes the datum its datum table puts its series
        on, as `CoopsStation.datum` picks it, and each gauge written from
        the ERDDAP takes the one its water level names. A notice names
        one of:

        - A column the shipped table no longer carries, which every gauge
          then reads as empty
        - A gauge written from the ERDDAP naming a datum other than NAVD 88
          for its water level, or naming none at all
        - A gauge the shipped table maps to no Hohonu station, so its
          sensor type stays unread
        - A gauge whose Hohonu page lists no sensor at all
        - A gauge the two services place more than a thousandth of a
          degree apart, which is about 111 meters from north to south and
          about 80 meters from east to west at these latitudes
        - A gauge whose dataset id opens on a prefix no vendor is declared
          under, which the table leaves out and `undeclared` names

        Wells is requested by name, because the CO-OPS listing reports only
        the stations NOAA still operates. The two listings are read at once,
        and once both answer, every gauge and every station is read at once,
        each on the pool `Fetched.pool` opens, each thread through its own
        session.

        Returns:
            The table a rebuild would ship, beside the notices it
            gathered along the way.
        """
        carried = cls.shipped() if shipped is None else shipped

        with Fetched.pool(2) as listings:
            erddap = listings.submit(ErddapCatalog.from_service)
            coops  = listings.submit(CoopsRoster.from_service)

        undeclared, declared = map(
            list,
            partition(attrgetter("declared"), erddap.result().maine)
        )
        reads = [
            *(partial(carried.read_gauge, each) for each in declared),
            *(
                partial(cls.read_coops, each)
                for each in dict.fromkeys([*coops.result().maine, "8419317"])
            )
        ]

        with Fetched.pool(len(reads)) as requests:
            sent     = {read: requests.submit(read) for read in reads}
            gathered = [sent[read].result() for read in track(reads)]

        return cls(
            notices = [
                *carried.notices,
                *(*unread for _, unread in gathered),
                *(
                    Notice(
                        item   = dataset.identifier,
                        reason = (
                            f"opens on {dataset.prefix!r}, which no vendor is "
                            "declared under, so the table leaves it out"
                        )
                    )
                    for dataset in undeclared
                )
            ],
            stations = from_dicts(
                [row for row, _ in gathered],
                infer_schema_length = None
            ).sort(KEY),
            undeclared = [dataset.identifier for dataset in undeclared]
        )

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the `stations.parquet` the package ships, resolving it
        through the installed package.

        Returns:
            The path of that table, which reads the same from any working
            directory.
        """
        return files("tidemark.gauges") / "stations.parquet"

    def drift(self, live: Self) -> list[str]:
        """
        Compares this catalog against `live` one station at a time, with
        this catalog as the committed side of every line.

        Returns:
            One line for each station `live` adds, drops, or changes, with
            each gauge it left out of the table among the added, and an
            empty list where the two tables agree.
        """
        return Drift(
            committed  = self.written,
            live       = live.written,
            undeclared = live.undeclared
        ).lines

    @staticmethod
    def read_coops(identifier: str) -> tuple[dict[str, object], list[Notice]]:
        """
        Builds the row the NOAA station `identifier` contributes to the
        catalog, which no notice accompanies, since CO-OPS publishes every
        column the table reads from it.
        """
        return CoopsStation.from_identifier(identifier).row, []

    def read_gauge(
        self,
        dataset: ErddapDataset
    ) -> tuple[dict[str, object], list[Notice]]:
        """
        Builds the row `dataset` contributes to the catalog.

        The row carries forward every column no service publishes, read out
        of this catalog's own table under the gauge's dataset id, takes its
        sensor type from the Hohonu station that the `hohonu` column names,
        and takes its vertical datum from the attribute the ERDDAP publishes
        on the dataset's own water level variable.

        Args:
            dataset: One tide dataset the NERACOOS ERDDAP publishes.

        Returns:
            That row, beside the notices naming what the services left
            unread about the gauge.
        """
        supplied = StationSchema.supplied()
        held     = self.stations.filter(col(KEY) == dataset.identifier)
        row      = dataset.row | next(
            iter(held.select(supplied).to_dicts()),
            dict.fromkeys(supplied)
        )
        variables = ErddapVariables.from_dataset(dataset.identifier)
        datum     = variables.datum

        row["datum"] = Datum.from_listed(datum)
        mapped       = row["hohonu"]
        notices      = [] if variables.on_navd88 else [
            Notice(
                item   = dataset.identifier,
                reason = (
                    f"names {repr(datum) if datum else 'no datum'} rather than "
                    "NAVD 88"
                )
            )
        ]

        if mapped is None:
            return row, [
                *notices,
                Notice(
                    item   = dataset.identifier,
                    reason = "no Hohonu station, sensor unread"
                )
            ]

        reading = HohonuStation.from_station(mapped)
        sensed  = reading.sensed

        row["sensor"] = sensed

        if sensed is None:
            notices.append(
                Notice(item=dataset.identifier, reason=f"no sensor type from {mapped}")
            )
        # A thousandth of a degree is about 111 meters north to south here.
        if dataset.apart_from(reading) > 0.001:
            notices.append(
                Notice(
                    item   = dataset.identifier,
                    reason = (
                        f"{mapped} places it at {reading.latitude:.4f},"
                        f"{reading.longitude:.4f}, not {dataset.latitude:.4f},"
                        f"{dataset.longitude:.4f}"
                    )
                )
            )

        return row, notices

    def series(self, *stations: str) -> list[CoopsSeries | ErddapSeries]:
        """
        Builds the series of each gauge `stations` names, or of every gauge
        the table carries where it names none, a NOAA station's as `noaa`
        builds it and every other gauge's from the NERACOOS ERDDAP.

        Returns:
            One series per gauge, however often `stations` names it, in the
            order the names were first given or in the table's own order.
        """
        noaa = {series.station: series for series in self.noaa}

        return [
            noaa.get(station) or ErddapSeries(station=station)
            for station in dict.fromkeys(stations) or self.stations[KEY]
        ]

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the table the package ships, indexed by `station`, which holds
        each gauge's NERACOOS ERDDAP dataset id, or its NOAA CO-OPS station
        id where the ERDDAP carries no dataset for it. Parquet records the
        type of every column beside its values, so each identifier reads
        back as the text it was written as and the leading digits of a
        CO-OPS id survive the round trip.

        A notice names each column no service publishes that the file no
        longer carries, read before the schema fills it in, so a rebuild
        reports the loss.
        """
        table = read_parquet(cls.destination())

        return cls(
            notices = [
                Notice(
                    item   = column,
                    reason = "absent from the shipped table, read as empty"
                )
                for column in StationSchema.supplied()
                if column not in table.columns
            ],
            stations = table
        )

    def unlisted(self, *stations: str) -> list[str]:
        """
        Names each of `stations` that the table carries no gauge under.

        Returns:
            Each such name, in the order given, and an empty list where the
            table carries a gauge under every name.
        """
        listed = set(self.stations[KEY])

        return [name for name in stations if name not in listed]

    def write(self):
        """
        Writes the table to the `stations.parquet` the package ships,
        carrying the column order the schema declares, so a rebuild that
        changes nothing writes the same table back.
        """
        self.written.write_parquet(self.destination())


class Drift(BaseModel, extra="forbid"):
    """
    What one station table reads differently from another, station by
    station, with the committed side named first in every line.

    A station the two tables share is compared column by column, and a
    station only one of them carries is reported as added or dropped, as is
    each gauge the live answer left out of its table as `undeclared`.
    """

    committed  : StationFrame
    live       : StationFrame
    undeclared : list[str] = []

    @property
    def added(self) -> list[str]:
        """
        Names each station the live answer carries that the table does not,
        in its table or among the gauges it left out as undeclared.
        """
        return sorted(
            [*self.live.join(self.committed, how="anti", on=KEY)[KEY], *self.undeclared]
        )

    @property
    def changed(self) -> list[tuple[str, str, object, object]]:
        """
        Compares the stations both tables carry, one column at a time.

        Returns:
            The station, the column, the committed value, and the live one,
            for every cell the two tables read differently, where a column
            empty on both sides counts as matching.
        """
        columns = [name for name in StationSchema.columns() if name != KEY]
        paired  = self.committed.join(self.live, on=KEY, suffix=LIVE).sort(KEY).select(
            KEY,
            *(
                struct(
                    mine    = col(name),
                    theirs  = col(name + LIVE),
                    differs = col(name).ne_missing(col(name + LIVE))
                ).alias(name)
                for name in columns
            )
        )

        return [
            (row[KEY], name, row[name]["mine"], row[name]["theirs"])
            for row in paired.iter_rows(named=True)
            for name in columns
            if row[name]["differs"]
        ]

    @property
    def dropped(self) -> list[str]:
        """
        Names each station the table carries that the live answer does not.
        """
        return self.committed.join(self.live, how="anti", on=KEY)[KEY].sort().to_list()

    @property
    def lines(self) -> list[str]:
        """
        Renders every difference as one line a reader of `tidemark catalog`
        sees, the added stations first, then the dropped, then each cell.
        """
        return [
            *(
                f"{station} is on the services and absent from the table"
                for station in self.added
            ),
            *(
                f"{station} is in the table and absent from the services"
                for station in self.dropped
            ),
            *(
                f"{station} carries {column} as {mine!r} and reads {theirs!r}"
                for station, column, mine, theirs in self.changed
            )
        ]


def load_series(*, span: Days, station: str) -> SeriesFrame:
    """
    Loads one gauge's water level series over `span`, as `tidemark fetch
    gauges` fetched it and with any file the stakeholder provides for the
    gauge preferred across each stretch of the readings that file carries.

    Args:
        span    : The first and the last day the series covers, both in UTC.
        station : The key the station catalog files the gauge under, which
                  is the gauge's NERACOOS ERDDAP dataset id, or for a NOAA
                  station, the key the catalog builds from its station id.

    Returns:
        The series, one row per reading, carrying the station, the UTC
        instant, the water surface elevation in meters above NAVD 88, or
        above mean lower low water at a NOAA station without a NAVD 88 tie,
        each QARTOD flag, and each column NOAA's Data API adds, every column
        staying empty where the gauge's source publishes none.
    """
    return Catalog.shipped().series(station)[0].frame(span)
