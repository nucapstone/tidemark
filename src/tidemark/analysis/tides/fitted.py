"""
Holds the tide fit the package ships, one Parquet file for each gauge's
fitted constituents, one for how far the tide's reading misses across gaps
of each length at the anchors, one setting each gauge's fit against the
FES2022 ocean tide at its passes, one for each pass the window between two
readings leaves unpaired beside the tide's reading of the gauge, one setting
the fit at each NOAA station against the constants NOAA publishes, and one
measuring how far fits over records as short as the low-cost gauges' depart
from them. `Tides` reads those files back and computes them again beside
the comparison, which is what `tidemark compare` and the `data:compare`
task run.
"""

from polars import DataFrame, col
from utide  import hours_per_cycle

from tidemark.analysis.matchup.comparison import ComparedTables, PORTLAND
from tidemark.analysis.matchup.measures   import rms
from tidemark.analysis.pipeline.promises  import Promises
from tidemark.analysis.tides.frames       import CHECKED, ConstituentFrame, GapFrame, ModeledFrame, OutageFrame
from tidemark.analysis.tides.frames       import ReferenceFrame, ShortenedFrame
from tidemark.site.docs.outputs           import Table
from tidemark.site.identity.terminal      import Sheet
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import KEY

FORE_RIVER = "Hohonu_tide_Fore_River_Portland_ME"
"""
The Fore River gauge's catalog key, contrasted beside Portland beneath the
FES tide table.
"""


class Tides(ComparedTables):
    """
    The tide fit at every gauge the lab keeps, the miss of the tide's
    reading across each gap the anchors measure, the fit against the FES
    tide at each gauge's passes, the passes the window leaves unpaired, and
    the check of the fit against NOAA's constants.

    Constructing one validates each table against its schema.
    """

    constituents : ConstituentFrame
    gaps         : GapFrame
    modeled      : ModeledFrame
    outages      : OutageFrame
    references   : ReferenceFrame
    shortened    : ShortenedFrame

    @property
    def contrasted(self) -> str:
        """
        Writes the paragraph beneath the FES tide table noting where the
        standard deviation stays near the Bass Strait range, where it
        reaches several decimeters, and Fore River's departure beside
        Portland's in millimeters to a tenth.
        """
        by_gauge = {
            row[KEY]: row["deviation"] * 1000
            for row in self.modeled.select(KEY, "deviation").to_dicts()
        }

        return (
            "The standard deviation stays near the Bass Strait range at most "
            "gauges on open water, and reaches several decimeters where the "
            "gauge's tide departs from the tide at the samples a few kilometers "
            "away, at the gauges up the Kennebec and Machias rivers, and at "
            "Lindsey Brook, whose fit reads almost no tide. Fore River reaches "
            f"{self.said(by_gauge[FORE_RIVER])} mm a few kilometers from "
            f"Portland's {self.said(by_gauge[PORTLAND])} mm, a difference "
            "neither the river nor the fit yet accounts for."
        )

    @property
    def ledger(self) -> Sheet:
        """
        Lists each table as the ledger `tidemark compare` closes on adds
        them, naming its file, how many rows it holds, what one row is, and
        a count read from the table.
        """
        return self.tabled(
            {
                "constituents" : (
                    "constituent and gauge",
                    f"{self.constituents[KEY].n_unique():,} gauges"
                ),
                "gaps"         : ("length", f"{self.gaps['trials'].sum():,} stretches"),
                "modeled"      : ("gauge", f"{self.modeled['passes'].sum():,} passes"),
                "outages"      : (
                    "pass and gauge",
                    f"{self.outages['tide_level_navd88'].count():,} read from the tide"
                ),
                "references"   : (
                    "constituent and station",
                    f"{self.references[KEY].n_unique():,} NOAA stations"
                ),
                "shortened"    : (
                    "constituent, station, and gauge",
                    f"{self.shortened['gauge'].n_unique():,} records"
                )
            }
        )

    @property
    def missed(self) -> str:
        """
        Writes the table the tide page sets out of how far each reading
        misses across each length of stretch hidden at the anchors, the
        tide's reading beside the straight line's, in centimeters to a
        tenth.
        """
        return str(
            Table(
                headers = ["Gap", "Stretches", "Tide Reading", "Straight Line"],
                rows    = [
                    [
                        self.gap(gap["gap_hours"]),
                        f"{gap['trials']:,}",
                        self.said(gap["rmsd"] * 100),
                        self.said(gap["line_rmsd"] * 100)
                    ]
                    for gap in self.gaps.sort("gap_hours").to_dicts()
                ]
            )
        )

    @property
    def unpaired(self) -> str:
        """
        Writes the paragraph the tide page sets out of the passes the window
        between two readings leaves unpaired, how many the tide reads, how
        many of those span a gap no longer than the longest stretch the
        anchors hide and so take an error, and the median of that error in
        centimeters to a tenth.
        """
        read    = self.outages.filter(col("tide_level_navd88").is_not_null())
        errored = read.filter(col("tide_error").is_not_null())
        longest = self.gaps["gap_minutes"].max() / 1440
        median  = errored["tide_error"].median()
        error   = (
            f", with a median error of {self.said(median * 100)} cm"
            if len(errored) else ""
        )

        return (
            f"The window between two readings leaves {len(self.outages):,} passes "
            f"unpaired, and the tide reads the gauge at {len(read):,} of them. "
            f"Of those, {len(errored):,} span a gap no longer than about "
            f"{longest:.0f} days and take the error the anchors measure across "
            f"a gap that long{error}, whereas each of the rest spans a longer gap "
            f"and takes no error."
        )

    @staticmethod
    def captioned(caption: str, table: Table) -> str:
        """
        Writes `table` beneath the sentence saying what it holds and in
        which units.
        """
        return f"{caption}\n\n{table}"

    def checked(self, catalog: Catalog) -> str:
        """
        Writes the table the tide page sets out of the fit at each NOAA
        station against NOAA's constants under a caption naming its
        units, one row for each station and constituent, each amplitude in
        centimeters to a tenth beside its difference in millimeters to a
        tenth, and each Greenwich phase lag in degrees to a tenth beside its
        difference to a hundredth.

        Args:
            catalog: The station catalog naming each station.
        """
        return self.captioned(
            "The fit beside NOAA's constants at each station, each amplitude in "
            "centimeters and its difference in millimeters, and each phase lag "
            "and its difference in degrees.",
            Table(
                headers = [
                    "Station", "Constituent", "Amplitude", "NOAA",
                    "Difference", "Phase", "NOAA", "Difference"
                ],
                rows = [
                    [
                        row["label"],
                        row["constituent"],
                        self.said(row["amplitude"] * 100),
                        self.said(row["noaa_amplitude"] * 100),
                        self.said(row["amplitude_difference"] * 1000),
                        self.said(row["phase"]),
                        self.said(row["noaa_phase"]),
                        self.said(row["phase_difference"], 2)
                    ]
                    for row in self.compared(catalog).to_dicts()
                ]
            )
        )

    def compared(self, catalog: Catalog) -> DataFrame:
        """
        Sets beside the fit at each NOAA station against NOAA's constants
        the label the site gives the station, under `label`, ordered by the
        label and then the constituent.

        Args:
            catalog: The station catalog naming each station.
        """
        return (
            self.references.join(catalog.labeled(self.references[KEY]), on=KEY)
                .sort("label", "constituent")
        )

    def differed(self, catalog: Catalog) -> str:
        """
        Writes the table the tide page sets out of the fitted tide at each
        gauge's passes less the FES tide, one row for each gauge in the
        order of its label, the mean difference in centimeters and its
        standard deviation in millimeters, each to a tenth.

        Args:
            catalog: The station catalog naming each gauge.
        """
        return str(
            Table(
                headers = ["Gauge", "Passes", "Mean", "Standard Deviation"],
                rows    = [
                    [
                        row["label"],
                        f"{row['passes']:,}",
                        self.said(row["offset"] * 100),
                        self.said(row["deviation"] * 1000)
                    ]
                    for row in (
                        self.modeled.join(catalog.labeled(self.modeled[KEY]), on=KEY)
                            .sort("label")
                            .to_dicts()
                    )
                ]
            )
        )

    def drawn(self, catalog: Catalog) -> dict[str, object]:
        """
        Writes what the site's tide figures draw, NOAA's constants at each
        station and constituent, the amplitude in centimeters and the phase
        lag in degrees, the fit less NOAA in millimeters and degrees, each
        constituent's period in hours as UTide sets it, each record length's
        departure from NOAA pooled across the stations as the short record
        tables pool it, in millimeters and degrees, and each gap's miss
        through the tide and along the straight line in centimeters.

        Args:
            catalog: The station catalog naming each station and gauge.

        Returns:
            The entries under `checked`, `gaps`, `periods`, and `short`,
            each to a tenth but the phase less NOAA's, to a hundredth, and
            the periods, to a millionth, `short` as one list per column,
            since its rows run past the size Vite reads an array at as a
            literal.
        """
        checked = (
            self.compared(catalog)
                .select(
                    KEY,
                    "label",
                    "constituent",
                    (col("amplitude_difference") * 1000).round(1).alias("amplitude"),
                    (col("noaa_amplitude") * 100).round(1),
                    col("noaa_phase").round(1),
                    col("phase_difference").round(2).alias("phase")
                )
        )
        short = self.pooled(catalog).with_columns(col("amplitude", "phase").round(1))
        gaps  = self.gaps.sort("gap_hours").select(
            col("gap_hours").alias("hours"),
            "trials",
            (col("rmsd") * 100).round(1).alias("tide"),
            (col("line_rmsd") * 100).round(1).alias("line")
        )

        return {
            "checked" : checked.to_dicts(),
            "gaps"    : gaps.to_dicts(),
            "periods" : {
                constituent: round(float(hours_per_cycle[constituent]), 6)
                for constituent in CHECKED
            },
            "short"   : short.to_dict(as_series=False)
        }

    @staticmethod
    def gap(hours: float) -> str:
        """
        Writes a length of stretch the way the tide page names it, in
        minutes under an hour, in hours under a day, and in days beyond.
        """
        if hours < 1:
            return f"{hours * 60:g} min"

        return f"{hours:g} h" if hours < 24 else f"{hours / 24:g} d"

    def matched(self, catalog: Catalog) -> str:
        """
        Writes the sentence the tide page opens its check on, naming the
        stations, the calendar years each fit covers, and the largest
        difference in amplitude, in millimeters to a tenth, and in phase, in
        degrees to a tenth, across every station and constituent.

        Args:
            catalog: The station catalog naming each station.
        """
        stations = catalog.labeled(self.references[KEY]).sort(
            "label"
        )["label"].to_list()
        years            = self.references["years"]
        amplitude, phase = self.references.select(
            col("amplitude_difference").abs().max() * 1000,
            col("phase_difference").abs().max()
        ).row(0)
        spans = (
            f"{years.min()} calendar years"
            if years.min() == years.max()
            else f"{years.min()} to {years.max()} calendar years"
        )

        return (
            f"Over the {spans} NOAA's analysis spans at each of "
            f"{Promises.listed(stations)}, the fit's amplitude of "
            f"each constituent sits within {self.said(amplitude)} mm of NOAA's and "
            f"its Greenwich phase lag within {self.said(phase)}\N{DEGREE SIGN}."
        )

    def pooled(self, catalog: Catalog) -> DataFrame:
        """
        Pools across the NOAA stations how far fits over records as
        short as each low-cost gauge's depart from NOAA's constants, the
        root-mean-square of the stations' departures of each constituent.

        Args:
            catalog: The station catalog naming each gauge.

        Returns:
            One row for each gauge and constituent, ordered by the record's
            length, the gauge's label, and the constituent, the label under
            `label` beside `days`, the fewest stretches any station fits
            under `stretches`, and the departure in amplitude in millimeters
            and in phase lag in degrees under `amplitude` and `phase`.
        """
        return (
            self.shortened.group_by("gauge", "days", "constituent")
                .agg(
                    amplitude = rms(col("amplitude_rmsd")) * 1000,
                    phase     = rms(col("phase_rmsd")),
                    stretches = col("stretches").min()
                )
                .join(
                    catalog.labeled(self.shortened["gauge"]),
                    left_on  = "gauge",
                    right_on = KEY
                )
                .select(
                    "label",
                    "days",
                    "stretches",
                    "constituent",
                    "amplitude",
                    "phase"
                )
                .sort("days", "label", "constituent")
        )

    def short(self, catalog: Catalog) -> str:
        """
        Writes the two tables the tide page sets out of how far fits
        over records as short as each low-cost gauge's depart from NOAA's
        constants, the amplitude's and then the phase lag's, each under a
        caption naming its unit and each as `shortfall` sets it out.

        Args:
            catalog: The station catalog naming each gauge.
        """
        pooled = self.pooled(catalog)
        return "\n\n".join(
            self.captioned(caption, self.shortfall(part, pooled))
            for part, caption in {
                "amplitude": (
                    "How far a fit over each gauge's record length departs from "
                    "NOAA's amplitude, the RMS departure in millimeters."
                ),
                "phase": "The same departure in NOAA's phase lag, in degrees."
            }.items()
        )

    def shortfall(self, part: str, pooled: DataFrame) -> Table:
        """
        Builds the table of each gauge's departures in `part`, one row for
        each gauge in the order of its record's length, the root-mean-square
        departure of each constituent pooled across the NOAA stations, to a
        tenth, beside the fewest stretches any station fits.

        Args:
            part: The column of `pooled` the table sets out, the `amplitude`
                  or the `phase`.
            pooled: The departures as `pooled` gathers them.
        """
        spread = pooled.pivot(
            "constituent",
            index  = ["label", "days", "stretches"],
            values = part
        )

        return Table(
            headers = ["Gauge", "Days", "Stretches", *CHECKED],
            rows    = [
                [
                    row["label"],
                    f"{row['days']:,}",
                    str(row["stretches"]),
                    *(self.said(row[constituent]) for constituent in CHECKED)
                ]
                for row in spread.to_dicts()
            ]
        )
