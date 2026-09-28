"""
Holds every Maine tide gauge this project compares against SWOT in one
table the package ships as `stations.parquet`, carrying the low-cost gauges
the NERACOOS ERDDAP publishes beside the NOAA reference stations and the
USGS gauges whose datums are already established. `Catalog.shipped` reads
that table and `Catalog.assembled` builds it again from the services, which
is what `tidemark catalog` and the `data:catalog` task run. The columns a
survey supplies stay empty until the stakeholder shares those records.
"""

from importlib.resources import files
from itertools           import chain
from pathlib             import Path
from polars              import col, from_dicts, read_parquet, struct, when
from pydantic            import BaseModel
from typing              import Self

from tidemark.gauges.frames import KEY, NERACOOS, StationFrame, StationSchema
from tidemark.gauges.schemas import (
    CoopsRoster,
    CoopsStation,
    ErddapCatalog,
    ErddapDataset,
    ErddapVariables,
    HohonuStation
)
from tidemark.gauges.series   import Series
from tidemark.pipeline.config import Days

LIVE = "_live"


class Catalog(BaseModel, extra="forbid"):
    """
    The station table beside the notices a rebuild gathered about what it
    could not read from the services.

    Constructing one validates the table against `StationSchema`, so every
    catalog holds a frame whose columns, types, and values that schema
    accepts. A property returns each subset of the table:

    - `erddap`, the gauges whose series the NERACOOS ERDDAP publishes
    - `low_cost`, the low-cost gauges among them
    - `reference`, the NOAA stations and USGS gauges whose vertical
      references another agency has already established
    - `unsurveyed`, the gauges that carry no surveyed sensor elevation

    The other members return:

    - `positions`, every gauge as the site's map reads it
    - `written`, the whole table in the order the file writes it
    - `drift`, one line for each station another catalog adds, drops, or
      changes
    - `series` and `unpublished`, the series of the gauges the ERDDAP
      publishes and the names of the ones it does not
    """

    stations : StationFrame
    notices  : list[str] = []

    @property
    def erddap(self) -> StationFrame:
        """
        Narrows the table to the gauges whose water level series the
        NERACOOS ERDDAP publishes under the gauge's own dataset id.

        Returns:
            The low-cost gauges and the USGS gauges, leaving out the NOAA
            stations, whose series arrive from CO-OPS.
        """
        return self.stations.filter(col("source") == NERACOOS)

    @property
    def low_cost(self) -> StationFrame:
        """
        Narrows the table to the low-cost gauges whose sensor elevation this
        project exists to estimate without a survey.

        Returns:
            Those gauges, some already carrying a GNSS survey to judge an
            estimate against and others none yet.
        """
        return self.stations.filter(~StationSchema.anchored())

    @property
    def positions(self) -> list[dict[str, object]]:
        """
        Lists every gauge the way the site reads it, naming what each
        one is, where it sits, who runs it, whether an agency has already
        established its vertical reference, and whether the NERACOOS ERDDAP
        publishes its series, which is what `tidemark fetch gauges` reads.
        Every position keeps its full precision, and an empty or blank
        `datum` or `retired` becomes null.

        Returns:
            One entry per gauge, in the order of their names.
        """
        return self.stations.sort("name").select(
            "anchor",
            (col("source") == NERACOOS).alias("erddap"),
            "latitude",
            "longitude",
            "name",
            "operator",
            "station",
            "sensor",
            "vendor",
            when(col("datum", "retired").str.strip_chars() != "").then(
                col("datum", "retired")
            )
        ).to_dicts()

    @property
    def reference(self) -> StationFrame:
        """
        Narrows the table to the gauges whose vertical reference an agency
        has already established.

        Returns:
            The gauges whose vertical reference an agency established,
            which the comparison holds as anchors rather than estimating.
        """
        return self.stations.filter(StationSchema.anchored())

    @property
    def unsurveyed(self) -> StationFrame:
        """
        Narrows the table to the gauges no survey has reached.

        Returns:
            The gauges carrying no surveyed sensor elevation, which is
            every gauge until the stakeholder shares those records.
        """
        return self.stations.filter(~StationSchema.surveyed())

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
    def assembled(cls, shipped: Self | None = None) -> Self:
        """
        Reads every service the catalog draws on and assembles the table
        they describe between them.

        A notice names one of:

        - A column the shipped table no longer carries, which every gauge
          then reads as empty
        - A gauge naming a datum other than NAVD 88 for its water level,
          or naming none at all
        - A gauge the shipped table maps to no Hohonu station, so its
          sensor type stays unread
        - A gauge whose Hohonu page lists no sensor at all
        - A gauge the two services place more than a thousandth of a
          degree apart, which is about 111 meters from north to south and
          about 80 meters from east to west at these latitudes

        Wells is requested by name, because the CO-OPS listing reports only
        the stations NOAA still operates.

        Returns:
            The table a rebuild would ship, beside the notices it
            gathered along the way.
        """
        carried  = cls.shipped() if shipped is None else shipped
        gathered = [
            carried.read_gauge(dataset)
            for dataset in ErddapCatalog.from_service().maine
        ]
        wanted = dict.fromkeys([*CoopsRoster.from_service().maine, "8419317"])

        return cls(
            notices = [
                *carried.notices,
                *chain.from_iterable(unread for _, unread in gathered)
            ],
            stations = from_dicts(
                [
                    *(row for row, _ in gathered),
                    *(CoopsStation.from_identifier(each).record for each in wanted)
                ],
                infer_schema_length = None
            ).sort(KEY)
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
            One line for each station `live` adds, drops, or changes, and
            an empty list where the two tables agree.
        """
        return Drift(committed=self.written, live=live.written).lines

    def read_gauge(self, dataset: ErddapDataset) -> tuple[dict[str, object], list[str]]:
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
        row      = dataset.record | next(
            iter(held.select(supplied).to_dicts()),
            dict.fromkeys(supplied)
        )
        variables = ErddapVariables.from_dataset(dataset.identifier)
        datum     = variables.datum

        row["datum"] = datum
        mapped       = row["hohonu"]
        notices      = [] if variables.on_navd88 else [
            f"{dataset.identifier} names {repr(datum) if datum else 'no datum'} "
            "for its water level rather than NAVD 88"
        ]

        if mapped is None:
            return row, [
                *notices,
                f"{dataset.identifier} maps to no Hohonu station, so its sensor "
                "stays unread"
            ]

        reading = HohonuStation.from_station(mapped)
        sensed  = reading.sensed

        row["sensor"] = sensed

        if sensed is None:
            notices.append(f"{dataset.identifier} reads no sensor type from {mapped}")
        # A thousandth of a degree is about 111 meters north to south here.
        if dataset.apart_from(reading) > 0.001:
            notices.append(
                f"{dataset.identifier} sits at {dataset.latitude:.4f},"
                f"{dataset.longitude:.4f} where {mapped} places it at "
                f"{reading.latitude:.4f},{reading.longitude:.4f}"
            )

        return row, notices

    def series(self, span: Days, *stations: str) -> list[Series]:
        """
        Builds the series of each gauge `stations` names over `span`, or
        of every gauge whose series the NERACOOS ERDDAP publishes where it
        names none.

        Returns:
            One series per gauge, in the order the names were given or in
            the table's own order.
        """
        return [
            Series(span=span, station=station)
            for station in stations or self.erddap[KEY]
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
        reports the loss rather than writing the stakeholder's surveyed
        elevations back as empty.
        """
        table = read_parquet(cls.destination())

        return cls(
            notices = [
                f"{column} is absent from the shipped table, so every gauge reads it "
                "as empty"
                for column in StationSchema.supplied()
                if column not in table.columns
            ],
            stations = table
        )

    def unpublished(self, *stations: str) -> list[str]:
        """
        Names each of `stations` that the table files no ERDDAP series
        under, which covers a NOAA station and a name the table never
        carried.

        Returns:
            The lines `tidemark fetch gauges` prints, the last naming every
            gauge the ERDDAP does publish, and an empty list where the table
            files a series under every name.
        """
        published = self.erddap[KEY].to_list()
        missing   = [
            f"{name} has no series on the ERDDAP"
            for name in stations
            if name not in published
        ]

        return [
            *missing,
            f"The ERDDAP publishes {', '.join(published)}"
        ] if missing else []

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

    A station the two tables share is compared column by column, whereas a
    station only one of them carries is reported as added or dropped rather
    than as a row of differing cells.
    """

    committed : StationFrame
    live      : StationFrame

    @property
    def added(self) -> list[str]:
        """
        Names each station the live answer carries that the table does not.
        """
        return self.live.join(self.committed, how="anti", on=KEY)[KEY].sort().to_list()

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
