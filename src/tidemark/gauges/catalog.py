"""
Holds every Maine tide gauge this project compares against SWOT in one
table the package ships as `stations.csv`, carrying the low-cost gauges
the NERACOOS ERDDAP publishes beside the NOAA reference stations whose
datums are already established. `Catalog.shipped` reads that table and
`Catalog.assembled` builds it again from the services, which is what
`tidemark catalog` and the `data:catalog` task run. The columns a survey
supplies stay empty until the stakeholder shares those records.
"""

from importlib.resources import files
from itertools           import chain
from pandas              import DataFrame, isna, read_csv
from pathlib             import Path
from pydantic            import BaseModel
from typing              import Self

from tidemark.gauges.frames import StationFrame, StationSchema
from tidemark.gauges.schemas import (
    CoopsRoster,
    CoopsStation,
    ErddapCatalog,
    ErddapDataset,
    ErddapVariables,
    HohonuStation
)


class Catalog(BaseModel, extra="forbid"):
    """
    The station table beside the notices a rebuild gathered about what it
    could not read from the services.

    Constructing one validates the table against `StationSchema`, so every
    catalog holds a frame whose columns, types, and values that schema
    accepts. A property returns each subset a later stage reads, meaning
    the low-cost gauges the NERACOOS ERDDAP publishes, the NOAA stations
    and USGS gauges whose vertical references another agency has already
    established, and the gauges that carry no surveyed sensor elevation yet,
    whereas `written` returns the whole table in the order the file writes
    it. `drift` compares this table against another one station at a time.
    """

    stations : StationFrame
    notices  : list[str] = []

    @property
    def low_cost(self) -> StationFrame:
        """
        Narrows the table to the gauges whose sensor elevation comes from
        a survey.

        Returns:
            The gauges whose sensor elevation a survey establishes, which
            is the network this project exists to place without one.
        """
        return self.stations[~self.stations.anchor]

    @property
    def reference(self) -> StationFrame:
        """
        Narrows the table to the gauges whose vertical reference an agency
        has already established.

        Returns:
            The gauges whose vertical reference an agency established,
            which the comparison holds as anchors rather than estimating.
        """
        return self.stations[self.stations.anchor]

    @property
    def unsurveyed(self) -> StationFrame:
        """
        Narrows the table to the gauges no survey has reached.

        Returns:
            The gauges carrying no surveyed sensor elevation, which is
            every gauge until the stakeholder shares those records.
        """
        return self.stations[self.stations.sensor_navd88_m.isna()]

    @property
    def written(self) -> StationFrame:
        """
        Orders the table's columns the way the schema declares them.

        Returns:
            The table in the order `stations.csv` carries, which is also
            the order a comparison against another catalog reads.
        """
        return self.stations[StationSchema.columns()]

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
            stations = DataFrame.from_records(
                chain(
                    (row for row, _ in gathered),
                    (CoopsStation.from_identifier(each).record for each in wanted)
                ),
                index = "station"
            ).sort_index()
        )

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the `stations.csv` the package ships, resolving it through
        the installed package.

        Returns:
            The path of that table, which reads the same from any working
            directory.
        """
        return files("tidemark.gauges") / "stations.csv"

    def drift(self, live: Self) -> list[str]:
        """
        Compares this catalog against `live` one station at a time, with
        this catalog as the committed side of every line.

        Both tables are first put in the schema's column order, because
        `compare` reads two frames only when they carry the same labels, so
        the comparison narrows to the stations they share. It returns one
        row per station that differs, widened to every column that differs
        on any station, so a pair of cells empty on both sides means that
        column matched on that station.

        Returns:
            One line for each station `live` adds, drops, or changes, and
            an empty list where the two tables agree.
        """
        mine, theirs = self.written, live.written
        shared       = mine.index.intersection(theirs.index)
        cells        = mine.reindex(index=shared).compare(
            theirs.reindex(index=shared),
            result_names = ("committed", "live")
        ).stack(level=0).dropna(how="all")

        return [
            *(
                f"{station} is on the services and absent from the table"
                for station in theirs.index.difference(mine.index)
            ),
            *(
                f"{station} is in the table and absent from the services"
                for station in mine.index.difference(theirs.index)
            ),
            *(
                f"{station} carries {column} as {committed!r} and reads {read!r}"
                for (station, column), committed, read in cells.itertuples(name=None)
            )
        ]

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
        row = dataset.record | {
            column: self.stations[column].get(dataset.identifier)
            for column in StationSchema.supplied()
        }
        datum = ErddapVariables.from_dataset(dataset.identifier).datum

        row["datum"] = datum
        mapped       = row["hohonu"]
        notices      = [] if datum == "NAVD88" else [
            f"{dataset.identifier} names {repr(datum) if datum else 'no datum'} "
            "for its water level rather than NAVD88"
        ]

        if isna(mapped):
            return row, [
                *notices,
                f"{dataset.identifier} maps to no Hohonu station, so its sensor "
                "stays unread"
            ]

        reading       = HohonuStation.from_station(mapped)
        row["sensor"] = reading.sensed

        if reading.sensed is None:
            notices.append(f"{dataset.identifier} reads no sensor type from {mapped}")
        # A thousandth of a degree is about 111 meters north to south here.
        if dataset.apart_from(reading) > 0.001:
            notices.append(
                f"{dataset.identifier} sits at {dataset.latitude:.4f},"
                f"{dataset.longitude:.4f} where {mapped} places it at "
                f"{reading.latitude:.4f},{reading.longitude:.4f}"
            )

        return row, notices

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the table the package ships, indexed by `station`, which holds
        each gauge's NERACOOS ERDDAP dataset id, or its NOAA CO-OPS station
        id where the ERDDAP carries no dataset for it. Every identifier
        reads as text, because the leading digits of a CO-OPS id are part of
        the id.

        A notice names each column no service publishes that the file no
        longer carries, read before the schema fills it in, so a rebuild
        reports the loss rather than writing the stakeholder's surveyed
        elevations back as empty.
        """
        table = read_csv(
            cls.destination(),
            dtype = {
                "coops_id" : str,
                "hohonu"   : str,
                "retired"  : str,
                "station"  : str
            }
        ).set_index("station")

        return cls(
            notices = [
                f"{column} is absent from the shipped table, so every gauge reads it "
                "as empty"
                for column in StationSchema.supplied()
                if column not in table.columns
            ],
            stations = table
        )

    def write(self):
        """
        Writes the table to the `stations.csv` the package ships, so a
        rebuild that changes nothing leaves the file byte for byte as it
        was.
        """
        self.written.to_csv(self.destination())
