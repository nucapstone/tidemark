"""
Holds `Network`, the fit of every gauge and every pass together, which sets
each gauge's sensor elevation, each pass's offset, and each pass's tilt from
the SWOT heights beside the gauges' levels, with the anchors holding the
zero point, and the fit of the network with each gauge held out in turn.
"""

from functools            import cached_property
from numpy                import abs, arange, array, bincount, concatenate, full, isfinite, nan, ndarray, ones, quantile
from numpy                import repeat, where, zeros
from numpy.random         import Generator, default_rng
from polars               import DataFrame, col
from pydantic             import BaseModel, InstanceOf
from scipy.sparse         import coo_array, csr_array, diags_array, vstack
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg  import spsolve
from typing               import NamedTuple

from tidemark.analysis.network.medians import TAILS, weighted_median
from tidemark.sources.gauges.frames    import KEY

FREEDOM = 4
"""
The degrees of freedom of the Student's t distribution the fit's errors
follow, which sets how far a bad pass's weight falls.
"""

RIDGE_OFFSET = 10.0
"""
The standard deviation in meters of the weak prior holding each pass's
offset near zero, which leaves a pass crossing one gauge a solution.
"""

RIDGE_TILT = 0.0004
"""
The standard deviation in meters per kilometer of the prior holding each
pass's tilt near zero, 2 cm across 50 km, which keeps a pass crossing one
fixed gauge from taking its tilt from gauges no anchor reaches.
"""

RIDGE_ELEVATION = 1_000.0
"""
The standard deviation in meters of the weak prior on each gauge's
elevation, which leaves a gauge held out no empty column.
"""

TOLERANCE = 1e-6
"""
The change in meters of every elevation under which the fit stops
reweighting.
"""

ITERATIONS = 50
"""
The most reweightings the fit takes.
"""


class System(NamedTuple):
    """
    The design of the fit, one row per observation, per prior, and per weak
    prior, over a column for each gauge's elevation, each pass's offset, and
    each pass's tilt.
    """

    count    : int
    cross    : ndarray
    design   : csr_array
    kind     : ndarray
    owner    : ndarray
    passes   : ndarray
    response : ndarray
    sigma    : ndarray
    stations : list[str]


class Network(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every pair of a pass and a gauge, `level` being the pass's height plus
    the distance to the water, and the elevations the anchors fix.
    """

    priors: InstanceOf[DataFrame]
    """
    One row per gauge with a prior, holding `station`, its `elevation` in
    meters, the prior's `sigma` in meters, and whether the gauge is an
    `anchor`.
    """

    rows: InstanceOf[DataFrame]
    """
    One row per pass at each gauge, holding `station`, `cycle_number`,
    `pass_number`, `level` in meters, `cross_track` in kilometers, positive
    to the right of the flight direction, and `scale`, the standard
    deviation in meters of the row's error.
    """

    @cached_property
    def placed(self) -> ndarray:
        """
        Marks each gauge, in the order `system` names them, whose passes
        reach an anchor through passes shared with other gauges, since only
        those elevations the anchors fix.
        """
        return self.reached()[:len(self.system.stations)]

    @cached_property
    def system(self) -> System:
        """
        Lays the observations, the priors, and the weak priors out as one
        sparse design over `[elevations, offsets, tilts]`.
        """
        stations = sorted(self.rows[KEY].unique())
        rows     = self.rows.with_columns(
            pass_index = col("cycle_number") * 10_000 + col("pass_number")
        ).with_columns(pass_index=col("pass_index").rank("dense") - 1)
        priors = self.priors.filter(col(KEY).is_in(stations))
        count  = rows["pass_index"].max() + 1
        size   = len(stations)
        places = {one: index for index, one in enumerate(stations)}
        s      = array([places[one] for one in rows[KEY]], dtype=int)
        p      = rows["pass_index"].to_numpy().astype(int)
        x      = rows["cross_track"].to_numpy()
        n      = len(rows)
        data   = coo_array(
            (
                concatenate([ones(n), ones(n), x]),
                (
                    concatenate([arange(n)] * 3),
                    concatenate([s, size + p, size + count + p])
                )
            ),
            shape = (n, size + 2 * count)
        )
        owned = array([places[one] for one in priors[KEY]], dtype=int)
        known = coo_array(
            (ones(len(owned)), (arange(len(owned)), owned)),
            shape = (len(owned), size + 2 * count)
        )
        weak  = diags_array(ones(size + 2 * count), format="coo")
        sigma = concatenate(
            [
                rows["scale"].to_numpy(),
                priors["sigma"].to_numpy(),
                repeat(
                    [RIDGE_ELEVATION, RIDGE_OFFSET, RIDGE_TILT],
                    [size, count, count]
                )
            ]
        )

        return System(
            design   = vstack([data, known, weak], format="csr"),
            owner    = concatenate([s, owned, full(size + 2 * count, -1)]),
            passes   = concatenate([p, full(len(owned) + size + 2 * count, -1)]),
            response = concatenate(
                [
                    rows["level"].to_numpy(),
                    priors["elevation"].to_numpy(),
                    zeros(size + 2 * count)
                ]
            ),
            count = count,
            sigma = sigma,
            kind  = concatenate(
                [
                    zeros(n, dtype=int),
                    ones(len(owned), dtype=int),
                    full(size + 2 * count, 2)
                ]
            ),
            stations = stations,
            cross    = concatenate([x, zeros(len(owned) + size + 2 * count)])
        )

    def fit(self, resamples: int, seed: int) -> DataFrame:
        """
        Fits the network, with an interval on each elevation from fitting it
        again over `resamples` draws of the passes with replacement.

        Returns:
            One row per gauge holding `elevation`, empty where no anchor
            reaches the gauge through shared passes, its `low` and `high`
            ends, its `passes`, whether it is an `anchor`, and whether it is
            `placed`.
        """
        system = self.system
        size   = len(system.stations)
        rng    = default_rng(seed)
        draws  = array(
            [self.solve(resample(count=system.count, rng=rng))[:size] for _ in range(
                resamples
            )]
        )
        low, high = quantile(draws, TAILS, axis=0)

        return self.shown(elevation=self.solve()[:size], high=high, low=low)

    def held(self, *, counts: ndarray | None, station: str, used: ndarray) -> float:
        """
        Reads one held-out gauge's elevation under the passes `counts`
        draws, the weighted median over the passes `used` marks of the level
        less the offset and tilt the fit without the gauge gives, empty
        where no drawn pass is left.
        """
        system = self.system
        size   = len(system.stations)
        theta  = self.solve(counts, skip=station)
        passed = system.passes[used]
        weight = 1 / system.sigma[used] ** 2 * (1 if counts is None else counts[passed])

        if not weight.any():
            return nan

        return float(
            weighted_median(
                system.response[used]
                - theta[size + passed]
                - theta[size + system.count + passed] * system.cross[used],
                weight
            )
        )

    def held_out(self, references: DataFrame, resamples: int, seed: int) -> DataFrame:
        """
        Fits the network with each gauge held out in turn, and reads the
        held gauge's elevation from its own passes beside the offsets and
        tilts the rest give those passes, as the weighted median of their
        level less that offset and tilt, with an interval from drawing the
        passes `resamples` times.

        Args:
            references: One row per gauge holding `station` and the
                        `elevation` in meters to hold its held-out one
                        against.
            resamples: The draws of the passes.
            seed: The seed of the draws.

        Returns:
            One row per gauge whose passes beside other gauges reach an anchor
            without it, holding `station`, `elevation`, `low`, `high`,
            `reference`, `passes`, and `covered`, whether the reference falls
            inside the interval.
        """
        system = self.system
        size   = len(system.stations)
        data   = system.kind == 0
        rows   = []
        known  = dict(references.select(KEY, "elevation").iter_rows())

        for index, station in enumerate(system.stations):
            own    = data & (system.owner == index)
            others = data & (system.owner != index)
            shared = bincount(system.passes[others], minlength=system.count) > 0
            passes = where(system.passes < 0, 0, system.passes)
            used   = own & shared[passes] & self.reached(skip=index)[size + passes]

            if not used.any():
                continue

            rng   = default_rng([seed, *station.encode()])
            draws = array(
                [
                    self.held(
                        station = station,
                        used    = used,
                        counts  = resample(count=system.count, rng=rng)
                    )
                    for _ in range(resamples)
                ]
            )
            low, high = quantile(draws[isfinite(draws)], TAILS)
            rows.append(
                {
                    KEY         : station,
                    "covered"   : None if station not in known else bool(
                        low <= known[station] <= high
                    ),
                    "elevation" : self.held(counts=None, station=station, used=used),
                    "high"      : float(high),
                    "low"       : float(low),
                    "reference" : known.get(station),
                    "passes"    : int(used.sum())
                }
            )

        return DataFrame(rows)

    def reached(self, skip: int = -1) -> ndarray:
        """
        Marks each gauge, then each pass, in the order `system` names them,
        that reaches an anchor through passes shared with other gauges, the
        gauge at index `skip` and its observations left out.
        """
        system = self.system
        size   = len(system.stations)
        kept   = (system.kind == 0) & (system.owner != skip)
        graph  = coo_array(
            (
                ones(kept.sum()),
                (system.owner[kept], size + system.passes[kept])
            ),
            shape = (size + system.count,) * 2
        )
        _, labels = connected_components(graph, directed=False)
        anchors   = {
            system.stations.index(one)
            for one in self.priors.filter(col("anchor"))[KEY]
            if one in system.stations and system.stations.index(one) != skip
        }
        tied = {labels[one] for one in anchors}

        return array([one in tied for one in labels])

    def shown(self, *, elevation: ndarray, high: ndarray, low: ndarray) -> DataFrame:
        """
        Sets out each gauge's elevation and interval beside its passes and
        whether it is an anchor and placed.
        """
        system  = self.system
        anchors = set(self.priors.filter(col("anchor"))[KEY])

        return DataFrame(
            {
                "placed"    : self.placed,
                "anchor"    : [one in anchors for one in system.stations],
                "elevation" : where(self.placed, elevation, nan),
                "high"      : where(self.placed, high, nan),
                "low"       : where(self.placed, low, nan),
                "passes"    : bincount(
                    system.owner[system.kind == 0],
                    minlength = len(system.stations)
                ),
                KEY         : system.stations
            }
        )

    def solve(self, counts: ndarray | None = None, skip: str | None = None) -> ndarray:
        """
        Fits the network by Student's t reweighted least squares, each pass
        counting `counts` times and `skip`'s observations and prior left
        out.

        Returns:
            The elevations, offsets, and tilts in the order `system` sets.
        """
        system = self.system
        size   = len(system.stations)
        weight = 1 / system.sigma ** 2
        data   = system.kind == 0
        if counts is not None:
            weight[data] *= counts[system.passes[data]]

        if skip is not None:
            weight[(system.owner == system.stations.index(
                skip
            )) & (system.kind < 2)] = 0

        robust = ones(data.sum())
        theta  = zeros(size + 2 * system.count)

        for _ in range(ITERATIONS):
            used        = weight.copy()
            used[data] *= robust
            moved       = spsolve(
                (system.design.T @ diags_array(used) @ system.design).tocsc(),
                system.design.T @ (used * system.response)
            )
            if abs(moved[:size] - theta[:size]).max(initial=0) < TOLERANCE:
                return moved

            theta  = moved
            robust = (FREEDOM + 1) / (
                FREEDOM + (
                    (system.response - system.design @ theta)[data] / system.sigma[data]
                ) ** 2
            )

        return theta


def resample(*, count: int, rng: Generator) -> ndarray:
    """
    Draws `count` passes with replacement, as how many times each is drawn.
    """
    return bincount(rng.integers(count, size=count), minlength=count)

