"""
Declares `Gathered`, the usable samples of one level of SWOT product on one
pass at one gauge, which reduces them to the one height, spread, and set of
uncertainties a row of the heights table carries. The `heights` step of the
analysis graph, which `tidemark run` computes, builds one for each pass at
each gauge.
"""

from collections.abc   import Iterator, Sequence
from dataclasses       import dataclass, fields, replace
from math              import pi, sqrt
from numpy             import arange, argmin, argsort, column_stack, cumsum, diff, errstate, exp, full, inf, isfinite
from numpy             import isinf, median, nan, nanmedian, nanstd, ndarray, ones_like, sort, stack, take_along_axis
from numpy             import vectorize, where
from numpy.linalg      import matrix_rank, pinv
from numpy.random      import Generator
from polars            import DataFrame, Series, col, struct
from scipy.interpolate import griddata
from scipy.spatial     import QhullError
from scipy.special     import comb
from scipy.stats       import binom, median_abs_deviation
from typing            import Self
from warnings          import catch_warnings

from tidemark.analysis.pipeline.config import PipelineConfig, Reduction, Reference

_READ = {
    Reduction.GAUSSIAN         : ("distances",),
    Reduction.INVERSE_DISTANCE : ("distances",),
    Reduction.LINEAR           : ("east", "north"),
    Reduction.NEAREST          : ("distances",),
    Reduction.PLANE            : ("east", "north"),
    Reduction.WEIGHTED         : ("errors",)
}


def _linear(east: ndarray, heights: ndarray, north: ndarray) -> float:
    """
    Interpolates the heights that hold a value linearly to the gauge at the
    origin across the Delaunay triangulation of their positions.

    Returns:
        The height at the gauge, NaN where the gauge lies outside the
        samples or where the samples span no triangle, as fewer than three
        do.
    """
    held = isfinite(heights)

    if held.sum() < 3:
        return nan

    try:
        return float(
            griddata(column_stack([east[held], north[held]]), heights[held], (0.0, 0.0))
        )
    except QhullError:
        return nan


def _median_deviation(heights: ndarray) -> float:
    """
    Reads the standard deviation of the median of `len(heights)` samples
    drawn with replacement, over the draws that hold a height, which is the
    limit the standard deviation of the bootstrap's draws approaches.

    Of the `k` draws, a binomial count holds a height, and their median
    is the order statistic of rank `j = ceil(k / 2)` among the `m` sorted
    heights, or the mean of ranks `j` and `j + 1` for even `k`. Each rank's
    law is a binomial tail of the cumulative share of heights (Maritz
    and Jarrett 1978), and the two ranks' joint law separates across the
    heights, so each moment sums in one pass.

    Returns:
        The standard deviation in meters.
    """
    count  = len(heights)
    values = sort(heights[isfinite(heights)])
    held   = len(values)
    # Centers on the middle height, since moments of heights far from zero lose digits
    values = values - values[held // 2]

    every  = arange(1, count + 1)
    weight = binom.pmf(every, count, held / count)
    share  = arange(held + 1) / held
    # Counts under 1e-20 hold under 1e-17 of the weight across at most 1,000 counts
    kept  = weight > 1e-20
    draws = every[kept, None]
    rank  = (draws + 1) // 2
    even  = draws % 2 == 0

    def mass(order: ndarray) -> ndarray:
        """
        Reads the chance that the order statistic of rank `order` among each
        count of draws falls on each sorted height.
        """
        return diff(binom.sf(order - 1, draws, share), axis=-1)

    lower = mass(rank)
    upper = where(even, mass(rank + 1), lower)
    # Pairs ranks j and j + 1 at two heights, the lower first, then at one height
    above = (1 - share) ** (draws - rank)
    first = comb(draws, rank) * diff(share**rank, axis=-1)
    after = -diff(above, axis=-1)
    cross = (
        after * values * (cumsum(first * values, axis=-1) - first * values)
    ).sum(axis=-1) + (lower - first * above[:, 1:]) @ values**2

    mean   = (lower + upper) @ values / 2
    moment = where(
        even[:, 0],
        ((lower + upper) @ values**2 + 2 * cross) / 4,
        lower @ values**2
    )
    weight = weight[kept] / weight[kept].sum()

    return sqrt(max(weight @ moment - (weight @ mean) ** 2, 0.0))


@dataclass(frozen=True, kw_only=True)
class Gathered:
    """
    The usable samples of one level on one pass at one gauge, one entry
    per sample along the last axis of each array, holding the height in
    meters on the reference the settings name, the random error in meters
    the product states, NaN for a level that states none, the distance in
    meters from the gauge and its parts east and north of the gauge, and the
    instant in microseconds since 1970 in UTC, beside each column `terms`
    holds under its name. A bootstrap's resamples stack along the axes ahead
    of the last.
    """

    distances : ndarray
    east      : ndarray
    errors    : ndarray
    heights   : ndarray
    instants  : ndarray
    north     : ndarray
    terms     : dict[str, ndarray]

    @property
    def independent(self) -> float:
        """
        Counts the independent samples among those the height rests on,
        meaning a quarter of them, since JPL D-56407 oversamples the
        Unsmoothed file so that each pixel of 250 meters is a quarter of the
        resolution cell of 500 meters (§4.1.3).
        """
        return len(self.heights) / 4

    def beside(self, name: str) -> Self:
        """
        Reads the column `terms` holds under `name` in place of the heights,
        over the samples whose height holds a value, so a reduction reads
        that column over the samples the clip keeps.
        """
        return replace(
            self,
            heights = where(isfinite(self.heights), self.terms[name], nan)
        )

    def bootstrapped(self, config: PipelineConfig, rng: Generator) -> float:
        """
        Reads the standard deviation of the heights the resamples reduce
        to, read exactly where the reduction is the median with no clip over
        at most 1,000 samples, and otherwise over `config.resamples` draws
        of `rng`. The draws leave out each resample giving no height, since
        scipy's `bootstrap` gives no standard error once one does.

        Returns:
            The standard deviation over the resamples that give a height.
        """
        count = len(self.heights)

        if (
            config.reduction           is Reduction.MEDIAN
            and config.clip_deviations is None
            # C(1030, 515) already exceeds the largest float the exact form sums
            and count <= 1_000
        ):
            return _median_deviation(self.heights)

        return float(
            nanstd(
                self.resampled(
                    config,
                    rng.integers(0, count, (config.resamples, count))
                ),
                ddof = 1
            )
        )

    def center(self, config: PipelineConfig) -> ndarray:
        """
        Reduces the heights that hold a value along the last axis to one
        height at the gauge, through the reduction `config` names, as
        `Reduction` sets out each one.

        Returns:
            One height for each stack of samples, NaN where the reduction
            gives none.
        """
        held = isfinite(self.heights)

        match config.reduction:
            case Reduction.LINEAR:
                return vectorize(_linear, signature="(n),(n),(n)->()")(
                    self.east,
                    self.heights,
                    self.north
                )
            case Reduction.MEDIAN:
                with catch_warnings(action="ignore", category=RuntimeWarning):
                    return nanmedian(self.heights, axis=-1)
            case Reduction.NEAREST:
                return take_along_axis(
                    self.heights,
                    argmin(where(held, self.distances, inf), axis=-1)[..., None],
                    axis = -1
                )[..., 0]
            case Reduction.PLANE:
                # (..., n, 3), one and the kilometers east and north, zero where empty
                design = where(
                    held[..., None],
                    stack(
                        [ones_like(self.east), self.east / 1_000, self.north / 1_000],
                        axis = -1
                    ),
                    0.0
                )
                inverse = pinv(design)
                fitted  = (inverse @ where(
                    held,
                    self.heights,
                    0.0
                )[..., None])[..., 0, 0]
                leverage = (inverse[..., 0, :] ** 2).sum(axis=-1)
                return where((matrix_rank(design) == 3) & (leverage <= 1), fitted, nan)

        weights = self.weights(config)
        weights = where(held & isfinite(weights), weights, 0.0)

        with errstate(invalid="ignore"):
            return (weights * where(held, self.heights, 0.0)).sum(
                axis = -1
            ) / weights.sum(
                axis = -1
            )

    def clipped(self, config: PipelineConfig) -> Self:
        """
        Empties each height further than `clip_deviations` standard
        deviations from the median of the heights along the last axis, each
        standard deviation read through `deviation`, or none where `config`
        sets no clip.
        """
        if config.clip_deviations is None:
            return self

        middle  = nanmedian(self.heights, axis=-1, keepdims=True)
        reach   = config.clip_deviations * self.deviation(self.heights)[..., None]
        outside = abs(self.heights - middle) > reach

        return replace(self, heights=where(outside, nan, self.heights))

    @staticmethod
    def deviation(heights: ndarray) -> ndarray:
        """
        Reads the standard deviation of the heights along the last axis as
        their median absolute deviation scaled by 1/Φ⁻¹(3/4), about 1.4826,
        the scaling Bazzi and colleagues apply and scipy names `normal`,
        which equals the standard deviation of normally distributed heights
        while one outlier barely moves it.
        """
        return median_abs_deviation(heights, axis=-1, nan_policy="omit", scale="normal")

    @classmethod
    def grouped(
        cls,
        frame     : DataFrame,
        keys      : Sequence[str],
        reference : Reference
    ) -> Iterator[tuple[tuple[object, ...], Self]]:
        """
        Groups `frame` by `keys` in the order each group first appears,
        gathers the columns `read` reads once into that order, and reads
        each column to NumPy once.

        Args:
            frame: One row per sample, holding `keys` and every column
                   `read` reads for `reference`.
            keys: The columns naming a pass.
            reference: The reference whose column holds the heights and
                       whose `terms` name the carried columns.

        Yields:
            Each group's key tuple beside a `Gathered` slicing those
            arrays.
        """
        if frame.is_empty():
            return

        groups = (
            frame.select(*keys)
                 .with_row_index("_row")
                 .group_by(*keys, maintain_order=True)
                 .agg("_row")
        )
        order   = groups["_row"].explode()
        columns = list(
            dict.fromkeys(
                (
                    "distance", "east", "north",
                    "sample_uncertainty", "time", reference.column,
                    *reference.terms
                )
            )
        )
        whole = cls.read(
            frame.select(col(name).gather(order) for name in columns),
            reference
        )
        offset = 0

        for key, length in zip(
            groups.select(*keys).iter_rows(),
            groups["_row"].list.len().to_list(),
            strict = True
        ):
            stop = offset + length
            yield key, whole.sliced(offset, stop)
            offset = stop

    def kept(self) -> Gathered:
        """
        Narrows the samples to those whose height holds a value.
        """
        held = isfinite(self.heights)

        return replace(
            self,
            terms = {name: values[held] for name, values in self.terms.items()},
            **{
                field.name: getattr(self, field.name)[held]
                for field in fields(self)
                if field.name != "terms"
            }
        )

    def nearest(self, count: int) -> Self:
        """
        Narrows each stack of samples to the `count` nearest the gauge among
        those whose height holds a value, NaN filling a stack holding fewer,
        and each column `terms` holds to the same samples.
        """
        order = argsort(
            where(isfinite(self.heights), self.distances, inf),
            axis = -1
        )[..., :count]

        return replace(
            self,
            terms = {
                name: take_along_axis(values, order, axis=-1)
                for name, values in self.terms.items()
            },
            **{
                field.name: take_along_axis(getattr(self, field.name), order, axis=-1)
                for field in fields(self)
                if field.name != "terms"
            }
        )

    @classmethod
    def read(cls, part: DataFrame, reference: Reference) -> Self:
        """
        Reads the samples of one pass at one gauge out of `part`, one row
        per sample, taking each height from the column `reference` names
        beside the columns its `terms` name, and reading as NaN each random
        error the level leaves empty.
        """
        return cls(
            distances = part["distance"].to_numpy(),
            east      = part["east"].to_numpy(),
            errors    = part["sample_uncertainty"].to_numpy(),
            heights   = part[reference.column].to_numpy(),
            instants  = part["time"].dt.epoch("us").to_numpy(),
            north     = part["north"].to_numpy(),
            terms     = {name: part[name].to_numpy() for name in reference.terms}
        )

    def reduced(
        self,
        config : PipelineConfig,
        rng    : Generator
    ) -> dict[str, object] | None:
        """
        Reduces the samples to the row of the heights table they give,
        through the clip and the reduction `config` names.

        The analytic uncertainty and the product's own each divide a spread
        by the square root of the independent samples, scaled by √(π/2),
        the ratio of a median's standard error to a mean's over normally
        distributed values, so each reads the median's standard error
        whatever the reduction. The bootstrap resamples single samples, each
        with its position and its error, clipping and reducing each resample
        as the height itself is, which treats each sample as independent,
        so its standard error is scaled by the square root of the count over
        `independent`, and leaves out each resample the reduction gives no
        height for, such as one leaving the gauge outside its samples under
        `linear`. The spread excess is the part of the samples' standard
        deviation their random error leaves unexplained, both read as
        variances that add.

        Args:
            config: The settings naming the clip, the reduction, the search
                    radius, the resamples, and the uncertainty the row names
                    as the height's own.
            rng: The generator the bootstrap draws from.

        Returns:
            Each column the row carries beside its gauge and its pass, under
            the column's name, empty where the level states no random error
            or no sample kept holds the term, or none where the reduction
            gives no height.
        """
        kept   = self.clipped(config).kept()
        height = float(kept.center(config))

        if not isfinite(height):
            return None

        deviation = float(self.deviation(kept.heights))
        error = float(nanmedian(kept.errors)) if isfinite(kept.errors).any() else None
        scale = sqrt(pi / 2 / kept.independent)
        row   = {
            "sample_uncertainty" : error,
            "mad"                : float(median_abs_deviation(kept.heights)),
            "mean_distance"      : float(kept.distances.mean()),
            "uncertainty_analytic" : scale * deviation,
            "samples"              : len(kept.heights),

            "spread_excess": sqrt(
                max(deviation**2 - error**2, 0)
            ) if error is not None else None,

            "time"             : int(median(kept.instants)),
            "time_end"         : int(kept.instants.max()),
            "time_start"       : int(kept.instants.min()),
            "uncertainty_swot" : scale * error if error is not None else None,

            "uncertainty_bootstrap": self.bootstrapped(config, rng) * sqrt(
                len(self.heights) / self.independent
            ),

            config.reference.column: height
        } | {
            name: float(nanmedian(values)) if isfinite(values).any() else None
            for name, values in kept.terms.items()
        }

        return row | {"uncertainty": row[config.uncertainty.column]}

    def resampled(self, config: PipelineConfig, draws: ndarray) -> ndarray:
        """
        Reduces each resample `draws` indexes to one height through the clip
        and the reduction `config` names, gathering only the columns they
        read, and taking the median without a NaN check where the reduction
        is the median, `config` sets no clip, and every height holds a
        value.

        Returns:
            One height for each resample, NaN where the reduction gives none.
        """
        if config.reduction is Reduction.MEDIAN and config.clip_deviations is None:
            drawn = self.heights[draws]

            if isfinite(self.heights).all():
                return median(drawn, axis=-1)

            with catch_warnings(action="ignore", category=RuntimeWarning):
                return nanmedian(drawn, axis=-1)

        return replace(
            self,
            **{
                name: getattr(self, name)[draws]
                for name in ("heights", *_READ.get(config.reduction, ()))
            }
        ).clipped(config).center(config)

    def sliced(self, start: int, stop: int) -> Self:
        """
        Narrows every array to the half-open slice from `start` to `stop`.
        """
        return type(self)(
            distances = self.distances[start:stop],
            east      = self.east[start:stop],
            errors    = self.errors[start:stop],
            heights   = self.heights[start:stop],
            instants  = self.instants[start:stop],
            north     = self.north[start:stop],
            terms     = {
                name: values[start:stop] for name, values in self.terms.items()
            }
        )

    @classmethod
    def stacked(
        cls,
        frame     : DataFrame,
        keys      : list[str],
        reference : Reference,
        *carried  : str
    ) -> tuple[DataFrame, Self]:
        """
        Reads the samples of every pass `frame` holds into one stack, a row
        of each array per pass and a sample per entry along the last axis,
        each row padded with NaN past the samples of its pass, so one call
        of `clipped` and `center` reduces every pass at once.

        Args:
            frame: One row per sample, sorted by `keys`, with the columns
                   `read` reads.
            keys: The columns naming a pass.
            reference: The reference whose column holds the heights.
            carried: The columns of `frame` the stack's `terms` hold.

        Returns:
            The keys of each pass in the order of the rows, beside the
            stack.
        """
        placed = frame.select(
            row  = struct(keys).rle_id(),
            slot = col(keys[0]).cum_count().over(keys) - 1
        )
        rows, slots = placed["row"].to_numpy(), placed["slot"].to_numpy()

        def padded(column: Series) -> ndarray:
            """
            Lays `column` out one pass to a row, NaN past its samples.
            """
            values              = full((rows.max() + 1, slots.max() + 1), nan)
            values[rows, slots] = column.to_numpy()

            return values

        return frame.select(keys).unique(maintain_order=True), cls(
            distances = padded(frame["distance"]),
            east      = padded(frame["east"]),
            errors    = padded(frame["sample_uncertainty"]),
            heights   = padded(frame[reference.column]),
            instants  = padded(frame["time"].dt.epoch("us")),
            north     = padded(frame["north"]),
            terms     = {name: padded(frame[name]) for name in carried}
        )

    def weights(self, config: PipelineConfig) -> ndarray:
        """
        Weighs each sample along the last axis for a reduction that takes a
        weighted mean, where a sample at the gauge itself takes every weight
        for `INVERSE_DISTANCE`, whose inverse squared distance is infinite
        there.
        """
        with errstate(divide="ignore"):
            match config.reduction:
                case Reduction.GAUSSIAN:
                    return exp(-self.distances**2 / (2 * (config.radius_m / 2) ** 2))
                case Reduction.INVERSE_DISTANCE:
                    inverse = 1 / self.distances**2
                    exact   = isinf(inverse)

                    return where(exact.any(axis=-1, keepdims=True), exact, inverse)
                case Reduction.WEIGHTED: return 1 / self.errors**2
                case _: return ones_like(self.heights)
