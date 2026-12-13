"""
Holds `Shared`, which reads the error each overpass shares across the gauges
it crosses from the residuals of the passes before it, as a stable principal
component pursuit of the gauges' departures laid out by overpass, for the
`pairings` step in `tidemark.analysis.matchup.steps` to set beside each
pair.
"""

from itertools    import chain
from numpy        import maximum, median, ndarray, sign, where, zeros, zeros_like
from numpy.linalg import svd
from polars       import DataFrame, Float64, Int64, col
from pydantic     import BaseModel, InstanceOf

from tidemark.analysis.matchup.measures import screened
from tidemark.analysis.matchup.pairing  import gathered
from tidemark.analysis.pipeline.config  import PipelineConfig
from tidemark.sources.gauges.frames     import KEY
from tidemark.sources.swot.frames       import PassHeightSchema

OVERPASS = ["cycle_number", "pass_number"]
"""
The columns naming one overpass, which every gauge it crosses shares.
"""


class Shared(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The residuals of the passes the screen keeps, one row per pass at each
    gauge.
    """

    residuals: InstanceOf[DataFrame]
    """
    Each pass's gauge key, cycle, and pass number, and its residual in
    meters.
    """

    @property
    def corrections(self) -> DataFrame:
        """
        Reads the correction of each pass of every gauge that enters the
        fit at its cycle, from that gauge's earlier cycles and every other
        gauge's passes at earlier cycles and at the overpasses it crosses in
        the same cycle alone, so no fit reads the residual it corrects.

        Returns:
            One row per corrected pass, holding its gauge's key, its cycle
            and pass number, and `shared`, the meters the correction adds to
            the pass's height.
        """
        tasks = []

        for cycle in self.residuals["cycle_number"].unique(maintain_order=True):
            anomalies = self.anomalies(cycle)

            tasks.extend(
                (anomalies, cycle, station)
                for station in anomalies.filter(col("cycle_number") == cycle)[
                    KEY
                ].unique()
            )

        return DataFrame(
            chain.from_iterable(gathered(tasks, lambda task: self.fitted(*task))),
            orient = "row",
            schema = {
                "cycle_number" : Int64,
                "pass_number"  : Int64,
                "shared"       : Float64,
                KEY            : self.residuals.schema[KEY]
            }
        )

    def anomalies(self, cycle: int) -> DataFrame:
        """
        Reads the passes of every earlier cycle and of `cycle` itself at
        the gauges that enter the fit at `cycle` as each residual less its
        gauge's median over the earlier cycles, in centimeters. A gauge
        enters with at least 10 earlier passes and a median within 20
        centimeters of zero.
        """
        medians = (
            self.residuals.filter(col("cycle_number") < cycle)
            .group_by(KEY)
            .agg(
                median = col("residual").median(),
                passes = col("residual").len()
            )
            .filter(col("passes") >= 10, col("median").abs() <= 0.2)
        )

        return (
            self.residuals.filter(col("cycle_number") <= cycle)
            .join(medians, on=KEY)
            .select(
                KEY,
                *OVERPASS,
                anomaly = (col("residual") - col("median")) * 100
            )
        )

    def fitted(self, anomalies: DataFrame, cycle: int, station: str) -> list[tuple]:
        """
        Fits the pursuit of the `anomalies` of every gauge at every earlier
        cycle and of every gauge but `station` at the overpasses `station`
        crosses in `cycle`, and reads the low-rank part at the overpasses
        `station` crosses in `cycle`. The sparse part's threshold is
        the panel's median absolute deviation scaled by 1/Φ⁻¹(3/4), and
        the low-rank part's threshold starts at half the panel's largest
        singular value and halves twice, each fit starting from the one
        before. No slope or scale is fitted to the result, since the gauge's
        own earlier departures sit in the panel.

        Returns:
            The cycle, the pass number, the negative of the low-rank part
            there in meters, and the gauge's key, for each overpass.
        """
        held      = (col(KEY) == station) & (col("cycle_number") == cycle)
        anomalies = anomalies.filter(
            (col("cycle_number") < cycle)
            | col("pass_number").is_in(anomalies.filter(held)["pass_number"])
        )
        overpasses = (
            anomalies.select(OVERPASS)
                     .unique()
                     .sort(OVERPASS)
                     .with_row_index("column")
        )
        rows  = sorted(anomalies[KEY].unique())
        cells = (
            anomalies.filter(~held)
                     .join(overpasses, on=OVERPASS)
                     .with_columns(
                         row = col(KEY).replace_strict(
                             {name: row for row, name in enumerate(rows)}
                         )
                     )
        )
        index = (cells["row"].to_numpy(), cells["column"].to_numpy())

        panel           = zeros((len(rows), overpasses.height))
        observed        = zeros_like(panel, dtype=bool)
        panel[index]    = cells["anomaly"].to_numpy()
        observed[index] = True

        values  = panel[observed]
        penalty = 1.4826 * median(abs(values - median(values)))
        largest = svd(where(observed, panel, 0.0), compute_uv=False)[0]
        low     = zeros_like(panel)
        sparse  = zeros_like(panel)

        for halving in (1, 2, 3):
            low, sparse = pursued(
                low      = low,
                observed = observed,
                panel    = panel,
                penalty  = penalty,
                shrink   = largest * 0.5 ** halving,
                sparse   = sparse
            )

        today = anomalies.filter(held).join(overpasses, on=OVERPASS)
        own   = low[rows.index(station)]

        return [
            (cycle, number, -own[column] / 100, station)
            for number, column in zip(today["pass_number"], today["column"])
        ]

    @classmethod
    def read(cls, config: PipelineConfig, pairs: DataFrame) -> DataFrame:
        """
        Reads the correction of each pass of `pairs` the screen keeps, from
        the one row of each pass `PassHeightSchema.preferred` keeps.

        Returns:
            Each pass's gauge key, cycle, and pass number beside `shared`,
            the meters its correction adds, and no row where `config` turns
            `shared_pass` off.
        """
        kept = (
            pairs.filter(screened(config).not_())
            if config.shared_pass
            else pairs.clear()
        )

        return cls(
            residuals = PassHeightSchema.preferred(kept).select(
                KEY,
                *OVERPASS,
                "residual"
            )
        ).corrections


def pursued(
    low      : ndarray,
    observed : ndarray,
    panel    : ndarray,
    sparse   : ndarray,
    *,
    penalty  : float,
    shrink   : float
) -> tuple[ndarray, ndarray]:
    """
    Fits the stable principal component pursuit of the `panel` cells
    `observed` marks, minimizing half the squared difference over those
    cells between the panel and the sum of a low-rank and a sparse part,
    plus `shrink` times the low-rank part's nuclear norm and `penalty` times
    the sparse part's absolute sum, as Zhou et al. 2010 set it out. Block
    coordinate descent starts from the parts `low` and `sparse` and takes
    the singular values of the observed panel less the sparse part, filled
    with the low-rank part where unobserved, down by `shrink`, then the
    observed difference down by `penalty`, until the squared change of both
    parts falls to 1e-7 of their squared size.

    Returns:
        The low-rank part and the sparse part.
    """
    for _ in range(5000):
        left, values, right = svd(
            where(observed, panel - sparse, low),
            full_matrices = False
        )
        fresh       = left * maximum(values - shrink, 0.0) @ right
        gap         = where(observed, panel - fresh, 0.0)
        gross       = sign(gap) * maximum(abs(gap) - penalty, 0.0)
        moved       = ((fresh - low) ** 2).sum() + ((gross - sparse) ** 2).sum()
        low, sparse = fresh, gross

        if moved <= 1e-7 * max((low ** 2).sum() + (sparse ** 2).sum(), 1e-12):
            break

    return low, sparse
