"""
Holds the air temperature fit the package ships, one Parquet file for each
term of the fit of a low-cost gauge's error against the air temperature, the
hour of day, and the season, one for the daily and the seasonal size of that
error across every reading and at the passes, and one for the share of a
correction recomputing the speed of sound that error carries. `Temperature`
reads those files back and computes them again beside the comparison, which
is what `tidemark compare` and the `data:compare` task run, and writes what
the temperature page sets out of them, which `docs:render` runs.
"""

from polars import DataFrame, col

from tidemark.analysis.matchup.comparison import ComparedTables
from tidemark.analysis.pipeline.promises  import Promises
from tidemark.analysis.temperature.frames import CorrectionFrame, SensitivityFrame, SizeFrame
from tidemark.site.docs.outputs           import Table
from tidemark.site.identity.terminal      import Sheet, Unit
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY


class Temperature(ComparedTables):
    """
    The fit of each low-cost gauge's error against the air temperature, the
    hour, and the season, the size of that error, and the share of the full
    speed of sound correction that error carries.

    Constructing one validates each table against its schema.
    """

    correction  : CorrectionFrame
    sensitivity : SensitivityFrame
    sizes       : SizeFrame

    @property
    def ledger(self) -> Sheet:
        """
        Lists each table as the ledger `tidemark compare` closes on adds
        them, naming its file, how many rows it holds, what one row is, and
        a count read from the table.
        """
        paired = self.sizes.filter(col("sampled") == "readings")["readings"].sum()

        return self.tabled(
            {
                "correction"  : (
                    "gauge and reference",
                    Unit.GAUGE.amount(self.correction[KEY].n_unique())
                ),
                "sensitivity" : (
                    "term, gauge, and reference",
                    Unit.GAUGE.amount(self.sensitivity[KEY].n_unique())
                ),
                "sizes"       : (
                    "gauge, reference, and instants",
                    f"{paired:,} readings"
                )
            }
        )

    def acoustic(self, catalog: Catalog) -> str:
        """
        Writes the sentence the temperature page opens its limits on, naming
        each NOAA station a gauge pairs with under the water level sensor
        the station catalog names there.

        Args:
            catalog: The station catalog naming each station and its sensor.
        """
        sensed = (
            catalog.labeled(self.paired(catalog).filter(col("noaa"))["reference"])
                   .join(catalog.stations.select(KEY, "sensor"), on=KEY)
                   .group_by("sensor")
                   .agg(col("label").sort())
                   .sort("sensor")
        )
        named = [
            f"{'an' if sensor[0] in 'aeiou' else 'a'} {sensor} sensor at "
            f"{Promises.listed(labels)}"
            for sensor, labels in sensed.iter_rows()
        ]

        return (
            "Of the NOAA stations the gauges pair with, the station catalog names "
            f"{Promises.listed(named)}."
        )

    def cell(self, part: str, row: dict[str, float | None]) -> str:
        """
        Writes the value `row` holds under `part`, the air term and the
        share to a hundredth and every other value to a tenth, or nothing
        where the table holds no value.
        """
        value = row[part]
        return (
            ""
            if value is None
            else self.said(value, 2 if part in ("air", "share") else 1)
        )

    def control(self, catalog: Catalog) -> str:
        """
        Writes the sentences the temperature page sets out of the radar at
        Machias against its nearest NOAA station, the distance between them
        in kilometers to a tenth, the air term in millimeters per degree
        Celsius to a hundredth beside its interval, and the seasonal size at
        the passes in centimeters to a tenth beside the ultrasonic gauge's
        against the radar, then names each gauge whose share's interval lies
        wholly above 0 against its NOAA station.

        Args:
            catalog: The station catalog naming each gauge.
        """
        paired  = self.paired(catalog)
        direct  = paired.filter(~col("noaa")).row(0, named=True)
        control = paired.filter(
            col("noaa"),
            col(KEY) == direct["reference"]
        ).row(0, named=True)

        above = paired.filter(col("noaa"), col("share_low") > 0)["label"].to_list()
        air   = self.stated("air", control, scale=1000, unit=" mm")

        return (
            f"The difference between the radar at Machias, which reads the "
            f"distance to the water without sound, and "
            f"{control['reference_label']}, {self.said(control['distance_km'])} km "
            f"away, changes by {air}, for each degree "
            f"Celsius. The monthly means of the part of that difference the fit "
            f"gives the season and the air temperature span "
            f"{self.said(control['seasonal'] * 100)} cm at "
            f"the passes, against {self.said(direct['seasonal'] * 100)} cm for the "
            f"ultrasonic gauge against the radar. The radar's share against the "
            f"station is {self.stated('share', control)}, and the share's "
            f"interval lies wholly above 0 at "
            f"{Promises.listed(above) if above else 'no gauge'} among the gauges "
            f"against a NOAA station."
        )

    def direct(self, catalog: Catalog) -> str:
        """
        Writes the sentences the temperature page sets out of the ultrasonic
        gauge at Machias against the radar beside it, the air term in
        millimeters per degree Celsius to a hundredth beside its interval,
        the daily and the seasonal size at the passes in centimeters to a
        tenth, and the share of the full correction to a hundredth beside
        its interval.

        Args:
            catalog: The station catalog naming each gauge.
        """
        direct = (
            self.paired(catalog)
                .filter(~col("noaa"))
                .row(0, named=True)
        )

        air = self.stated("air", direct, scale=1000, unit=" mm")

        return (
            f"The difference between the ultrasonic gauge at Machias and the radar "
            f"beside it changes by {air}, for each degree "
            f"Celsius. At the passes, the part of the difference the fit gives the "
            f"hour and the air temperature within each day has a root-mean-square "
            f"of {self.said(direct['daily'] * 100)} cm, and the monthly means of "
            f"the part it gives the season and the air temperature span "
            f"{self.said(direct['seasonal'] * 100)} cm. Beside the whole fit, the "
            f"difference carries a share of {self.stated('share', direct)}, of the "
            f"correction recomputing the speed of sound from the air temperature, "
            f"where 0 means the published readings already remove the whole "
            f"effect, 1 means they remove none, and a share below 0 means they "
            f"remove more than the whole effect."
        )

    def network(self, catalog: Catalog) -> str:
        """
        Writes the table the temperature page sets out of each low-cost
        gauge against its nearest NOAA station under a caption naming
        its units, one row for each gauge in the order of its label, the
        distance in kilometers to a tenth, the air term and its interval
        in millimeters per degree Celsius to a hundredth, the daily and the
        seasonal size at the passes in centimeters to a tenth, and the share
        of the full correction and its interval to a hundredth, each cell
        left empty where the table holds no value.

        Args:
            catalog: The station catalog naming each gauge and station.
        """
        scaled = self.paired(catalog).filter(col("noaa")).with_columns(
            col("air", "air_low", "air_high") * 1000,
            col("daily", "seasonal") * 100
        )

        return (
            "Each low-cost gauge against its nearest NOAA station, the distance in "
            "kilometers, the air term and its 95% interval in millimeters per "
            "degree Celsius, the daily and the seasonal size at the passes in "
            "centimeters, and the share of the full correction and its 95% "
            "interval where the level the gauge publishes where it measures no "
            "distance gives its sensor's elevation.\n\n"
        ) + str(
            Table(
                headers = [
                    "Gauge", "Station", "Distance", "Air", "Interval",
                    "Daily", "Seasonal", "Share", "Interval"
                ],
                rows = [
                    [
                        row["label"],
                        row["reference_label"],
                        self.cell("distance_km", row),
                        self.cell("air", row),
                        self.spanned("air", row),
                        self.cell("daily", row),
                        self.cell("seasonal", row),
                        self.cell("share", row),
                        self.spanned("share", row)
                    ]
                    for row in scaled.iter_rows(named=True)
                ]
            )
        )

    def paired(self, catalog: Catalog) -> DataFrame:
        """
        Gathers one row for each gauge and reference across the three
        tables, in the order of the gauge's label.

        Args:
            catalog: The station catalog naming each gauge and station.

        Returns:
            The gauge's label under `label` and the reference's under
            `reference_label`, `noaa` true where the reference is the NOAA
            station whose air temperature the fit reads, the distance between
            them under `distance_km`, the air term and its interval in meters
            per degree Celsius under `air`, `air_low`, and `air_high`, the
            daily and the seasonal size at the passes in meters, empty where
            no pass reaches the gauge, and the share of the full correction
            beside the whole fit and its interval under `share`, `share_low`,
            and `share_high`, empty where the sensor's elevation is unknown.
        """
        pair   = [KEY, "reference"]
        labels = catalog.labeled(
            [*self.sensitivity[KEY], *self.sensitivity["reference"]]
        )

        return (
            self.sensitivity.filter(col("term") == "air")
                .select(
                    *pair,
                    air         = col("coefficient"),
                    air_high    = col("coefficient_high"),
                    air_low     = col("coefficient_low"),
                    distance_km = col("reference_distance_m") / 1000,
                    noaa        = col("air_station") == col("reference")
                )
                .join(
                    self.sizes.filter(col("sampled") == "passes").select(
                        *pair,
                        "daily",
                        "seasonal"
                    ),
                    how = "left",
                    on  = pair
                )
                .join(
                    self.correction.select(
                        *pair,
                        share      = col("fitted_share"),
                        share_high = col("fitted_share_high"),
                        share_low  = col("fitted_share_low")
                    ),
                    how = "left",
                    on  = pair
                )
                .join(labels.select(KEY, "label"), on=KEY)
                .join(
                    labels.select(
                        reference       = col(KEY),
                        reference_label = col("label")
                    ),
                    on = "reference"
                )
                .sort("label")
        )

    def spanned(
        self,
        part  : str,
        row   : dict[str, float | None],
        *,
        scale : float = 1
    ) -> str:
        """
        Writes the 95% interval `row` holds of the value under `part`, from
        its low end to its high, each scaled by `scale` to a hundredth, or
        nothing where the table holds no value.
        """
        if row[part] is None:
            return ""

        return " to ".join(
            self.said(row[f"{part}_{end}"] * scale, 2) for end in ("low", "high")
        )

    def stated(
        self,
        part  : str,
        row   : dict[str, float],
        *,
        scale : float = 1,
        unit  : str   = ""
    ) -> str:
        """
        Writes the value `row` holds under `part`, scaled by `scale` to a
        hundredth and followed by `unit`, beside its 95% interval.
        """
        return (
            f"{self.said(row[part] * scale, 2)}{unit}, with a 95% interval from "
            f"{self.spanned(part, row, scale=scale)}{unit}"
        )
