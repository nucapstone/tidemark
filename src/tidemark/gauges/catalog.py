"""
Holds every Maine tide gauge this project compares against SWOT in one
table the package ships as `stations.csv`, carrying the low-cost gauges
the NERACOOS ERDDAP publishes beside the NOAA reference stations whose
datums are already established. `Catalog.shipped` reads that table and
`Catalog.assembled` builds it again from the services, which is what
`tidemark catalog` and the `data:catalog` task run. The columns a survey
supplies stay empty until the stakeholder shares those records.
"""

from dataclasses         import dataclass, field
from importlib.resources import files
from itertools           import chain
from pandas              import DataFrame, isna, read_csv
from pathlib             import Path
from typing              import Self

from tidemark.gauges.schemas import (
    CoopsRoster,
    CoopsStation,
    ErddapCatalog,
    ErddapDataset,
    ErddapVariables,
    HohonuStation
)

# The order `stations.csv` writes, identity and position first and the survey last.
COLUMNS = [
    "name", "latitude", "longitude", "datum", "source", "operator",
    "anchor", "vendor", "sensor", "hohonu", "coops_id",
    "retired", "sensor_navd88_m", "survey_date", "survey_method", "survey_uncertainty_m"
]
# What no service publishes, so a rebuild reads each out of the shipped table.
SUPPLIED = [
    "hohonu", "sensor_navd88_m", "survey_date", "survey_method", "survey_uncertainty_m"
]


@dataclass
class Catalog:
    """
    The station table beside the notices a rebuild gathered about what it
    could not read from the services.

    Each property returns a subset a later stage reads, meaning the low-cost
    gauges the NERACOOS ERDDAP publishes, the NOAA reference stations whose
    datums are already established, and the gauges that carry no surveyed
    sensor elevation yet. `drift` compares this table against another one
    station at a time.

    This is a dataclass rather than a Pydantic model, because a `DataFrame`
    is a type Pydantic does not validate.
    """

    stations : DataFrame
    notices  : list[str] = field(default_factory=list)

    @property
    def low_cost(self) -> DataFrame:
        """
        Returns the gauges whose sensor elevation a survey establishes,
        which is the network this project exists to place without one.
        """
        return self.stations[~self.stations.anchor]

    @property
    def reference(self) -> DataFrame:
        """
        Returns the gauges whose vertical reference an agency has already
        established, which the comparison holds as anchors rather than
        estimating.
        """
        return self.stations[self.stations.anchor]

    @property
    def unsurveyed(self) -> DataFrame:
        """
        Returns the gauges carrying no surveyed sensor elevation, which is
        every gauge until the stakeholder shares those records.
        """
        return self.stations[self.stations.sensor_navd88_m.isna()]

    @classmethod
    def assembled(cls, shipped: Self | None = None) -> Self:
        """
        Reads every service the catalog draws on and returns the table it
        would ship, beside the notices it gathered along the way.

        A notice names one of:

        - A column the shipped table no longer carries, which every gauge
          then reads as empty
        - A gauge the shipped table maps to no Hohonu station, so its
          sensor type stays unread
        - A gauge whose Hohonu page lists no sensor at all
        - A gauge the two services place more than a thousandth of a
          degree apart, which is about 111 meters from north to south and
          about 80 meters from east to west at these latitudes

        Wells is asked for by name, because the CO-OPS listing reports only
        the stations NOAA still operates.
        """
        existing = (cls.shipped() if shipped is None else shipped).stations
        notices  = [
            f"{column} is absent from the shipped table, so every gauge reads it "
            "as empty"
            for column in SUPPLIED if column not in existing.columns
        ]
        carried = existing.reindex(columns=SUPPLIED)
        gauges  = []

        for dataset in ErddapCatalog.from_service().maine:
            row, unread = cls.read_gauge(carried, dataset)
            gauges.append(row)
            notices.extend(unread)

        wanted   = dict.fromkeys([*CoopsRoster.from_service().maine, "8419317"])
        stations = DataFrame.from_records(
            chain(
                gauges,
                (CoopsStation.from_identifier(each).record for each in wanted)
            ),
            index = "station"
        )

        return cls(
            notices  = notices,
            stations = stations.reindex(columns=COLUMNS).sort_index()
        )

    @classmethod
    def destination(cls) -> Path:
        """
        Returns the path of the `stations.csv` the package ships, resolved
        through the installed package so it reads the same from any working
        directory.
        """
        return files("tidemark.gauges") / "stations.csv"

    def drift(self, live: Self) -> list[str]:
        """
        Returns one line for each station `live` adds, drops, or changes
        against this catalog, and an empty list where the two agree. This
        catalog is the committed side of every line.

        Both tables are first widened to every column either one carries,
        because `compare` reads two frames only when they carry the same
        labels. It returns one row per station that differs, widened again
        to every column that differs on any station, so a pair of cells
        empty on both sides means that column matched on that station.
        """
        mine, theirs = self.stations, live.stations
        shared       = mine.index.intersection(theirs.index)
        columns      = mine.columns.union(theirs.columns)
        cells        = mine.reindex(columns=columns, index=shared).compare(
            theirs.reindex(columns=columns, index=shared),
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

    @classmethod
    def read_gauge(
        cls,
        carried : DataFrame,
        dataset : ErddapDataset
    ) -> tuple[dict[str, object], list[str]]:
        """
        Returns the row `dataset` contributes to the catalog, beside the
        notices naming what the services left unread about that gauge.

        The row carries forward every column no service publishes, read out
        of `carried` under this gauge's dataset id, takes its sensor type
        from the Hohonu station that the `hohonu` column names, and takes
        its vertical datum from the attribute the ERDDAP publishes on the
        dataset's own water level variable.

        Args:
            carried : The shipped table widened to the columns no service
                      publishes, indexed by dataset id.
            dataset : One tide dataset the NERACOOS ERDDAP publishes.
        """
        row = dataset.record | {
            column: carried[column].get(dataset.identifier) for column in SUPPLIED
        }
        datum = ErddapVariables.from_dataset(dataset.identifier).datum

        row["datum"] = datum
        mapped       = row["hohonu"]
        notices      = [] if datum == "NAVD88" else [
            f"{dataset.identifier} names {datum!r} as the datum its water level "
            "sits on rather than NAVD88"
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
        """
        return cls(
            stations = read_csv(
                cls.destination(),
                dtype = {
                    "coops_id" : str,
                    "hohonu"   : str,
                    "retired"  : str,
                    "station"  : str
                }
            ).set_index("station")
        )

    def write(self):
        """
        Writes the table to the `stations.csv` the package ships.
        """
        self.stations.to_csv(self.destination())
