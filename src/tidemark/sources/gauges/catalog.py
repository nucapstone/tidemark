"""
Holds every Maine tide gauge the SWOT fetch keeps samples around in one
table the package ships as `stations.parquet`, carrying the low-cost gauges
the NERACOOS ERDDAP publishes beside the NOAA stations and the USGS gauges
whose datums are already established. `Catalog.shipped` reads that table
and `Catalog.assembled` builds it again from the services, which is what
`tidemark catalog` and the `data:catalog` task run, and `load_series` reads
one gauge's series through the row the table carries for it.
"""

from collections         import Counter
from collections.abc     import Callable, Iterable, Sequence
from functools           import partial
from importlib.resources import files
from more_itertools      import partition
from operator            import attrgetter, call
from pathlib             import Path
from polars              import DataFrame, Decimal, String, col, concat_str, format as formatted, from_dicts, lit
from polars              import read_parquet, selectors, struct, when
from pydantic            import BaseModel, ValidationError
from re     import sub
from typing import Self

from tidemark.analysis.geodesy.datums  import Datum
from tidemark.analysis.pipeline.config import Days
from tidemark.site.docs.outputs        import Table
from tidemark.site.identity.terminal   import Failure, Item, Notice, Sheet, documented, relative
from tidemark.sources.gauges.frames    import COOPS, KEY, SeriesFrame, StationFrame, StationSchema
from tidemark.sources.gauges.ratings   import Ratings
from tidemark.sources.gauges.schemas import (
    CoopsRoster,
    CoopsSensors,
    CoopsStation,
    ErddapCatalog,
    ErddapDataset,
    ErddapVariables,
    Fetched,
    UsgsLocations
)
from tidemark.sources.gauges.series  import CoopsSeries, ErddapSeries, Series, UsgsSeries
from tidemark.sources.gauges.vendors import Vendor
from tidemark.sources.storage.atomic import publication, published

type Read = Callable[[], tuple[dict[str, object], list[Notice]]]
LIVE      = "_live"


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
    def listed(self) -> DataFrame:
        """
        Names each gauge the way a list on a page names it, marking an
        anchor as one, beside its name and its latitude.
        """
        return self.stations.select(
            KEY,
            "latitude",
            "name",
            listed = concat_str(
                "name",
                when(StationSchema.anchored()).then(lit(", an anchor")),
                ignore_nulls = True
            )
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
        return self.built(CoopsSeries, self.coops)

    @property
    def offsets(self) -> str:
        """
        Writes the table the page on the catalog sets out each NAVD 88
        offset in, one row per gauge the catalog measures one for, in the
        order of their keys, naming the route that reached it and the PID of
        the mark it is measured from, the offset and VDatum's beside their
        uncertainties, and the offset less VDatum's.

        Every height is in meters, rounded to the millimeter through a
        decimal of three places, and VDatum's cells read `None given` where
        VDatum gives the gauge no offset, as at a gauge beyond its grids or
        one publishing on no tidal datum.
        """
        return str(
            Table(
                headers = [
                    "Station", "Gauge", "Route", "Offset", "VDatum", "Less VDatum's"
                ],
                rows = (
                    self.stations.drop_nulls("navd88_offset_m")
                        .sort(KEY)
                        .with_columns(
                            difference = col("navd88_offset_m") - col("vdatum_offset_m")
                        )
                        .with_columns(
                            (
                                selectors.float()
                                         .cast(Decimal(10, 3))
                                         .cast(String)
                            )
                        )
                        .select(
                            formatted("`{}`", KEY),
                            "name",
                            concat_str(
                                formatted("`{}`", "navd88_offset_route"),
                                formatted("at `{}`", "navd88_offset_mark"),
                                ignore_nulls = True,
                                separator    = " "
                            ),
                            formatted(
                                "{} ± {}",
                                "navd88_offset_m",
                                "navd88_offset_uncertainty_m"
                            ),
                            formatted(
                                "{} ± {}",
                                "vdatum_offset_m",
                                "vdatum_uncertainty_m"
                            ),
                            "difference"
                        )
                        .fill_null("None given")
                        .rows()
                )
            )
        )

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
    def rated(self) -> StationFrame:
        """
        Narrows the table to the gauges the shipped ratings do not drop.
        """
        return self.stations.filter(~col(KEY).is_in(Ratings.shipped().dropped))

    @property
    def unsurveyed(self) -> StationFrame:
        """
        Narrows the table to the gauges no survey has reached.

        Returns:
            The gauges carrying no surveyed sensor elevation.
        """
        return self.stations.filter(~StationSchema.surveyed())

    @property
    def usgs(self) -> list[UsgsSeries]:
        """
        Builds the series of each USGS gauge the table names a monitoring
        location for, read from the USGS Water Data API and on NAVD 88
        through the NAVD 88 offset the row keeps where it keeps one, in the
        table's own order.
        """
        return self.built(UsgsSeries, self.stations.drop_nulls("usgs_id"))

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
        - A USGS gauge that no single USGS monitoring location on a tidal
          stream or an estuary sits within a thousandth of a degree of, so
          its `usgs_id` stays empty
        - A NOAA station whose datum table lists no NAVD 88 that neither a
          bench mark nor VDatum reaches, so its NAVD 88 offset stays empty
        - A NOAA station whose sensor listing names no single water level
          instrument, so its `sensor` stays empty
        - A gauge whose dataset id opens on a prefix no vendor is declared
          under, which the table leaves out and `undeclared` names

        Wells is requested by name, because the CO-OPS listing reports only
        the stations NOAA still operates. The two listings are read at once,
        and once both answer, every gauge and every station is read at once,
        each through `Fetched.sent`, each thread through its own session.

        Args:
            shipped: The table a rebuild replaces, or the one the package
                     ships where it names none.
            track: Hands over each read as it answers.

        Returns:
            The table a rebuild would ship, beside the notices it
            gathered along the way.
        """
        carried = cls.shipped() if shipped is None else shipped

        erddap, coops = Fetched.sent(
            [ErddapCatalog.from_service, CoopsRoster.from_service],
            call
        )
        undeclared, declared = map(
            list,
            partition(attrgetter("declared"), erddap.maine)
        )
        reads = [
            *(partial(carried.read_gauge, each) for each in declared),
            *(
                partial(cls.read_coops, each)
                for each in dict.fromkeys([*coops.maine, "8419317"])
            )
        ]

        gathered = list(Fetched.sent(reads, call, track))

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

    @staticmethod
    def built[S: Series](kind: type[S], rows: StationFrame) -> list[S]:
        """
        Builds a series of `kind` from each of `rows`, reading each field
        `kind` declares that the rows carry, in the rows' own order, which
        leaves `Series.through` unset.
        """
        return [
            kind.model_validate(row)
            for row in rows.select(
                selectors.by_name(*kind.model_fields, require_all=False)
            ).to_dicts()
        ]

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the `stations.parquet` the package ships, resolving it
        through the installed package.

        Returns:
            The path of that table, which reads the same from any working
            directory.
        """
        return files("tidemark.sources.gauges") / "tables" / "stations.parquet"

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

    def labeled(self, keys: Iterable[str]) -> DataFrame:
        """
        Sets the label the site gives each gauge `keys` names, under
        `label`, beside its key and the place the catalog names it by
        without its state, under `name`. The label is that place, beside the
        gauge's sensor where another gauge `keys` names shares the place.
        """
        return (
            self.stations.filter(col(KEY).is_in(list(keys)))
                .select(KEY, col("name").str.replace(r", (ME|Maine)$", ""), "sensor")
                .with_columns(
                    label = concat_str(
                        "name",
                        when(col("name").is_duplicated()).then("sensor"),
                        ignore_nulls = True,
                        separator    = ", "
                    )
                )
                .drop("sensor")
        )

    @staticmethod
    def read_coops(identifier: str) -> tuple[dict[str, object], list[Notice]]:
        """
        Builds the row the NOAA station `identifier` contributes to the
        catalog, beside the NAVD 88 offset `CoopsStation.tie` measures where
        its datum table lists no NAVD 88, and the water level instrument
        `CoopsSensors.water_level` picks from its sensor listing.

        Returns:
            That row, beside a notice where no route reached such a station
            and one where its listing names no single instrument.
        """
        station = CoopsStation.from_identifier(identifier)
        sensor  = CoopsSensors.from_station(identifier).water_level

        return station.row | {"sensor": sensor}, [
            *(
                [
                    Notice(
                        item   = station.key,
                        reason = (
                            "lists no NAVD 88 tie, and neither a bench mark nor "
                            "VDatum reaches it"
                        )
                    )
                ] if station.unreached else []
            ),
            *(
                [
                    Notice(
                        item   = station.key,
                        reason = (
                            "lists no single water level instrument, so its sensor "
                            "stays empty"
                        )
                    )
                ] if sensor is None else []
            )
        ]

    def read_gauge(
        self,
        dataset: ErddapDataset
    ) -> tuple[dict[str, object], list[Notice]]:
        """
        Builds the row `dataset` contributes to the catalog.

        The row carries forward every column no service publishes, read
        out of this catalog's own table under the gauge's dataset id, takes
        its vertical datum from the attribute the ERDDAP publishes on the
        dataset's own water level variable, and, for a USGS gauge, takes
        its `usgs_id` and its NAVD 88 offset from the monitoring location
        `read_usgs` finds.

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
        notices      = [] if variables.on_navd88 else [
            Notice(
                item   = dataset.identifier,
                reason = (
                    f"names {repr(datum) if datum else 'no datum'} rather than "
                    "NAVD 88"
                )
            )
        ]

        if dataset.usgs:
            located, unlocated = self.read_usgs(dataset)
            row               |= located
            notices           += unlocated

        return row, notices

    @staticmethod
    def read_usgs(dataset: ErddapDataset) -> tuple[dict[str, object], list[Notice]]:
        """
        Finds the USGS monitoring location the USGS gauge `dataset` reads,
        the one location on a tidal stream or an estuary within a thousandth
        of a degree of the gauge's position.

        Returns:
            The columns of the gauge's row that location fills, as
            `UsgsLocation.row` builds them, or an empty `usgs_id` beside a
            notice where no such location or more than one sits there.
        """
        box = UsgsLocations.from_position(dataset.position)

        if (matched := box.matched) is not None:
            return matched.row, []

        found = ", ".join(location.identifier for location in box.tidal) or "none"

        return {"usgs_id": None}, [
            Notice(
                item   = dataset.identifier,
                reason = (
                    "matches no single USGS tidal stream or estuary location within "
                    f"a thousandth of a degree, finding {found}"
                )
            )
        ]

    @classmethod
    def refusal(cls, error: ValidationError) -> Failure:
        """
        States why the table the package ships fails `StationSchema`, from
        the first fault `error` names, leaving out the schema and the rows
        `pandera` prints beside it.

        Returns:
            The failure line naming the table and that fault.
        """
        fault = str(error.errors()[0]["ctx"]["error"]).splitlines()[0]

        return Failure(
            item    = relative(cls.destination()),
            link    = documented("reproduce/commands#tidemark-catalog"),
            problem = (
                "does not fit the schema this package declares, "
                f"{sub(r"(DataFrameSchema) \{.*\}", r"\1", fault)}"
            ),
            remedy = "take the table this commit ships"
        )

    def series(self, *stations: str) -> list[CoopsSeries | ErddapSeries | UsgsSeries]:
        """
        Builds the series of each gauge `stations` names, or of every gauge
        the table carries where it names none, a NOAA station's as `noaa`
        builds it, a USGS gauge's as `usgs` builds it, and every other
        gauge's from the NERACOOS ERDDAP.

        Returns:
            One series per gauge, however often `stations` names it, in the
            order the names were first given or in the table's own order.
        """
        built = {series.station: series for series in [*self.noaa, *self.usgs]}

        return [
            built.get(station) or ErddapSeries(station=station)
            for station in dict.fromkeys(stations) or self.stations[KEY]
        ]

    @classmethod
    @published()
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
        with publication() as stage:
            self.written.write_parquet(stage(self.destination()))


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
        span: The first and the last day the series covers, both in UTC.
        station: The key the station catalog files the gauge under, which
                 is the gauge's NERACOOS ERDDAP dataset id, or for a NOAA
                 station, the key the catalog builds from its station id.

    Returns:
        The series, one row per reading, carrying the station, the UTC
        instant, the water surface elevation in meters above NAVD 88, at a
        gauge without a surveyed NAVD 88 tie through the offset the catalog
        measures, and at a NOAA station without a NAVD 88 tie above mean
        lower low water as well, each QARTOD flag,
        and each column NOAA's Data API adds, every column staying empty
        where the gauge's source publishes none.
    """
    return Catalog.shipped().series(station)[0].frame(span)
