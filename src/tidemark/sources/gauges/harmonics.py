"""
Holds `Harmonics`, the harmonic constituents NOAA publishes for each NOAA
station the station catalog carries, in one table the package ships as
`constants.parquet` beside `stations.parquet`. `Harmonics.assembled` reads
them again from the CO-OPS metadata API, which `tidemark catalog` and the
`data:catalog` task run beside the station catalog's rebuild.
"""

from collections.abc import Callable, Iterable, Sequence
from polars          import DataFrame, col, from_dicts
from typing          import Self

from tidemark.site.identity.terminal import Sheet
from tidemark.sources.gauges.frames  import HarmonicFrame, HarmonicSchema, KEY
from tidemark.sources.gauges.schemas import CoopsHarmonics, Fetched
from tidemark.sources.storage.tables import Tables


class Harmonics(Tables):
    """
    The constants NOAA publishes for each harmonic constituent at each NOAA
    station.

    Constructing one validates the table against `HarmonicSchema`.
    """

    constants: HarmonicFrame

    @property
    def ledger(self) -> Sheet:
        """
        Lists the table as the row the ledger of `tidemark catalog` adds,
        counting its constituents beside the stations they cover.
        """
        return self.tabled(
            {
                "constants": (
                    "constituent",
                    f"{self.constants[KEY].n_unique()} NOAA stations"
                )
            }
        )

    @classmethod
    def assembled(
        cls,
        stations : DataFrame,
        *,
        track    : Callable[[Sequence[str]], Iterable[str]] = iter
    ) -> Self:
        """
        Reads the constituents of each of `stations` from the CO-OPS
        metadata API, every station at once, each through `Fetched.sent`.

        Args:
            stations : The NOAA stations, `station` beside `coops_id`.
            track    : Hands over each read as it answers.
        """
        keys = dict(stations.select("coops_id", KEY).iter_rows())

        return cls(
            constants = from_dicts(
                [
                    {
                        "amplitude"   : each.amplitude,
                        "constituent" : each.name,
                        "first_year"  : min(harmonics.years, default=None),
                        "last_year"   : max(harmonics.years, default=None),
                        "phase"       : each.phase,
                        KEY           : keys[identifier]
                    }
                    for identifier, harmonics in zip(
                        keys,
                        Fetched.sent(list(keys), CoopsHarmonics.from_station, track),
                        strict = True
                    )
                    for each in harmonics.constituents
                ],
                schema = HarmonicSchema.empty().schema
            )
            .select(HarmonicSchema.columns())
            .sort(KEY, "constituent")
        )

    def years(self, station: str) -> list[int]:
        """
        Lists each calendar year NOAA's analysis at `station` spans, both
        ends included, or none where the table names no years.
        """
        spanned = self.constants.filter(col(KEY) == station).drop_nulls("first_year")

        if spanned.is_empty():
            return []

        return list(range(spanned["first_year"].min(), spanned["last_year"].max() + 1))
