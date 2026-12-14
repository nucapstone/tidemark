"""
Holds `Medians`, the passes' residuals at each gauge beside the weight each
carries, with the single-gauge baseline the network fit is measured against
and the convergence curves that read off how many passes a gauge needs.
"""

from numpy        import arange, argsort, cumsum, quantile, sum, take_along_axis
from numpy.random import default_rng
from numpy.typing import NDArray
from polars       import DataFrame
from polars.dataframe.group_by import GroupBy
from pydantic import BaseModel, InstanceOf

from tidemark.analysis.network.frames import Order
from tidemark.sources.gauges.frames   import KEY

LEVEL = 0.95
"""
The coverage of each interval the baseline and the curves state.
"""

TAILS = [(1 - LEVEL) / 2, (1 + LEVEL) / 2]
"""
The quantiles bounding an interval of `LEVEL` coverage.
"""


BASELINE = {
    "high"   : float,
    "low"    : float,
    "median" : float,
    "passes" : int,
    KEY      : str
}
"""
The columns of the baseline `Medians.baseline` returns.
"""


CURVE = {
    "estimate" : float,
    "high"     : float,
    "low"      : float,
    "n"        : int,
    "order"    : str,
    KEY        : str
}
"""
The columns of the curves `Medians.curves` returns.
"""


class Medians(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Each gauge's pass residuals, in time order.
    """

    residuals: InstanceOf[DataFrame]
    """
    One row per pass at each gauge, holding `station`, `time`, `residual`,
    `spread`, the pass's spread in meters, and `tide_error`, the error of
    the gauge's reading through its fitted tide, empty where the tide
    reaches none.
    """

    @staticmethod
    def arrays(group: DataFrame) -> tuple[NDArray, NDArray]:
        """
        Reads one gauge's residuals and each pass's weight, the inverse of
        its spread squared plus its reading's error squared.
        """
        weights = 1 / (
            group["spread"] ** 2 + group["tide_error"].fill_null(0) ** 2
        )

        return group["residual"].to_numpy(), weights.to_numpy()

    def baseline(self, resamples: int, seed: int) -> DataFrame:
        """
        Takes each gauge's median residual with each pass weighted by the
        inverse of its variance, the pass's spread and its reading's error
        added in quadrature, with an interval from resampling the passes
        whole.

        Returns:
            One row per gauge holding `passes`, `median`, `low`, and `high`.
        """
        rows = []

        for (station,), group in self.each():
            values, weights = self.arrays(group)
            draws           = default_rng([seed, *station.encode()]).integers(
                len(values),
                size = (resamples, len(values))
            )
            low, high = quantile(
                weighted_median(values[draws], weights[draws]),
                TAILS
            )
            rows.append(
                {
                    KEY      : station,
                    "passes" : len(values),
                    "median" : float(weighted_median(values, weights)),
                    "low"    : float(low),
                    "high"   : float(high)
                }
            )

        return DataFrame(rows, schema=BASELINE)

    def curves(self, orderings: int, resamples: int, seed: int) -> DataFrame:
        """
        Takes each gauge's estimate and interval after its first `n` passes
        for every `n`, in time order with an interval from resampling
        those passes, and over `orderings` random orders of the passes,
        the estimate the median of the estimates they give and the interval
        their middle `LEVEL`.

        Returns:
            One row per gauge, order, and `n` holding `estimate`, `low`, and
            `high`.
        """
        rows = []

        for (station,), group in self.each():
            values, weights = self.arrays(group)
            rng             = default_rng([seed, *station.encode()])
            shuffled        = argsort(rng.random((orderings, len(values))), axis=-1)

            for count in arange(1, len(values) + 1):
                draws = rng.integers(count, size=(resamples, count))
                rows.append(
                    self.row(
                        count    = count,
                        draws    = weighted_median(values[draws], weights[draws]),
                        estimate = weighted_median(values[:count], weights[:count]),
                        order    = Order.TIME,
                        station  = station
                    )
                )
                first = shuffled[:, :count]
                rows.append(
                    self.row(
                        count    = count,
                        draws    = weighted_median(values[first], weights[first]),
                        estimate = None,
                        order    = Order.RANDOM,
                        station  = station
                    )
                )

        return DataFrame(rows, schema=CURVE)

    def each(self) -> GroupBy:
        """
        Groups the residuals by gauge, each gauge's passes in time order.
        """
        return self.residuals.sort(KEY, "time").group_by(KEY, maintain_order=True)

    @staticmethod
    def row(
        *,
        count    : int,
        draws    : NDArray,
        estimate : float | None,
        order    : str,
        station  : str
    ) -> dict:
        """
        Sets out one point of a curve, the estimate the draws' median gives
        where none is passed, and their interval.
        """
        low, high = quantile(draws, TAILS)

        return {
            "order"    : order,
            "estimate" : float(quantile(draws, 0.5) if estimate is None else estimate),
            "high"     : float(high),
            "low"      : float(low),
            "n"        : int(count),
            KEY        : station
        }


def weighted_median(values: NDArray, weights: NDArray) -> NDArray:
    """
    Takes the weighted median along the last axis, the lowest value whose
    cumulative weight reaches half the total.
    """
    order      = argsort(values, axis=-1)
    cumulative = cumsum(take_along_axis(weights, order, axis=-1), axis=-1)

    return take_along_axis(
        take_along_axis(values, order, axis=-1),
        sum(cumulative < cumulative[..., -1:] / 2, axis=-1, keepdims=True),
        axis = -1
    )[..., 0]
