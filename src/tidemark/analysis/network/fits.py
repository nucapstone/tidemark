"""
Holds `Network`, the fit of every gauge and every pass together, which sets
each gauge's fitted elevation, each pass's offset, and each pass's tilt from
the SWOT heights beside the gauges' levels, with the anchors holding the
zero point, and the fit of the network with each gauge held out in turn.
"""

from collections.abc      import Collection, Mapping
from functools            import cached_property
from numpy                import arange, array, bincount, concatenate, diag, flatnonzero, full, isfinite, isin, nan
from numpy                import ndarray, ones, quantile, repeat, split, unique, where, zeros
from numpy.linalg         import norm
from numpy.random         import Generator, default_rng
from polars               import DataFrame, Int64, col, lit
from pydantic             import BaseModel, Field, InstanceOf
from scipy.linalg         import cho_factor, cho_solve
from scipy.sparse         import coo_array, csr_array, diags_array, vstack
from scipy.sparse.csgraph import connected_components
from typing               import NamedTuple

from tidemark.analysis.matchup.changes import Changes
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
    prior, over a column for each gauge era's elevation, each pass's offset,
    and each pass's tilt.
    """

    count    : int
    cross    : ndarray
    design   : csr_array
    eras     : list[tuple[str, int]]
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
    deviation in meters of the row's error, beside `time` where sensor
    changes split a gauge into eras.
    """

    changes: Changes = Field(default_factory=Changes.shipped)
    """
    The sensor changes whose end days split a gauge's observations into
    separate elevation eras.
    """

    @cached_property
    def latest(self) -> ndarray:
        """
        Gives the column index in `system.eras` of each gauge's latest era,
        in the order `system.stations` names them.
        """
        by_station = {
            station: index for index, (station, _) in enumerate(self.system.eras)
        }

        return array([by_station[one] for one in self.system.stations], dtype=int)

    @cached_property
    def placed(self) -> ndarray:
        """
        Marks each gauge, in the order `system` names them, whose latest
        era's passes reach an anchor through passes shared with other
        gauges, since only those elevations the anchors fix.
        """
        return self.reached()[self.latest]

    @cached_property
    def system(self) -> System:
        """
        Lays the observations, the priors, and the weak priors out as one
        sparse design over `[elevations, offsets, tilts]`, giving each
        `(station, era)` pair a sensor change separates its own elevation
        column.
        """
        stations = sorted(self.rows[KEY].unique())
        rows     = self.rows.with_columns(
            era = self.changes.era if "time" in self.rows.columns else lit(0, Int64),
            pass_index = col("cycle_number") * 10_000 + col("pass_number")
        ).with_columns(pass_index=col("pass_index").rank("dense") - 1)
        eras = sorted(
            (
                rows.select(KEY, "era")
                    .unique()
                    .iter_rows()
            )
        )
        priors = self.priors.filter(col(KEY).is_in(stations))
        count  = rows["pass_index"].max() + 1
        size   = len(eras)
        groups = {one: index for index, one in enumerate(eras)}
        s      = array(
            [groups[one] for one in rows.select(KEY, "era").iter_rows()],
            dtype = int
        )
        p    = rows["pass_index"].to_numpy().astype(int)
        x    = rows["cross_track"].to_numpy()
        n    = len(rows)
        data = coo_array(
            (
                concatenate([ones(n), ones(n), x]),
                (
                    concatenate([arange(n)] * 3),
                    concatenate([s, size + p, size + count + p])
                )
            ),
            shape = (n, size + 2 * count)
        )
        by_station: dict[str, list[int]] = {one: [] for one in stations}

        for index, (station, _) in enumerate(eras):
            by_station[station].append(index)

        owned_rows = [
            (index, elevation, sigma)
            for station, elevation, sigma in priors.select(
                KEY,
                "elevation",
                "sigma"
            ).iter_rows()
            for index in by_station[station]
        ]
        owned = array([index for index, _, _ in owned_rows], dtype=int)
        known = coo_array(
            (ones(len(owned)), (arange(len(owned)), owned)),
            shape = (len(owned), size + 2 * count)
        )
        weak  = diags_array(ones(size + 2 * count), format="coo")
        sigma = concatenate(
            [
                rows["scale"].to_numpy(),
                array([sigma for _, _, sigma in owned_rows], dtype=float),
                repeat(
                    [RIDGE_ELEVATION, RIDGE_OFFSET, RIDGE_TILT],
                    [size, count, count]
                )
            ]
        )

        return System(
            count  = count,
            cross  = concatenate([x, zeros(len(owned) + size + 2 * count)]),
            design = vstack([data, known, weak], format="csr"),
            eras   = eras,
            kind   = concatenate(
                [
                    zeros(n, dtype=int),
                    ones(len(owned), dtype=int),
                    full(size + 2 * count, 2)
                ]
            ),
            owner    = concatenate([s, owned, full(size + 2 * count, -1)]),
            passes   = concatenate([p, full(len(owned) + size + 2 * count, -1)]),
            response = concatenate(
                [
                    rows["level"].to_numpy(),
                    array([elevation for _, elevation, _ in owned_rows], dtype=float),
                    zeros(size + 2 * count)
                ]
            ),
            sigma    = sigma,
            stations = stations
        )

    def away(self, *, places: Mapping[str, str] | None, station: str) -> list[str]:
        """
        Names each gauge held out with `station`, itself and every other
        gauge `places` puts at its place.
        """
        places = places or {}
        place  = places.get(station)

        return [
            one
            for one in self.system.stations
            if one == station or place is not None and places.get(one) == place
        ]

    def fit(self, resamples: int, seed: int) -> DataFrame:
        """
        Fits the network, with an interval on each elevation from fitting it
        again over `resamples` draws of the passes with replacement.

        Returns:
            One row per gauge holding `elevation`, empty where no anchor
            reaches the gauge's latest era through shared passes, its `low`
            and `high` ends, its `passes`, whether it is an `anchor`, and
            whether it is `placed`.
        """
        system = self.system
        latest = self.latest
        rng    = default_rng(seed)
        draws  = array(
            [
                self.solve(resample(count=system.count, rng=rng))[latest]
                for _ in range(resamples)
            ]
        )
        low, high = quantile(draws, TAILS, axis=0)

        return self.shown(elevation=self.solve()[latest], high=high, low=low)

    def held(
        self,
        *,
        counts : ndarray | None,
        skip   : Collection[str],
        used   : ndarray
    ) -> float:
        """
        Reads one held-out gauge's elevation under the passes `counts`
        draws, the weighted median over the passes `used` marks of the level
        less the offset and tilt the fit without the gauges `skip` names
        gives, empty where no drawn pass is left.
        """
        system = self.system
        size   = len(system.eras)
        theta  = self.solve(counts, skip=skip)
        passed = system.passes[used]
        weight = self.weight(counts, used)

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

    def held_out(
        self,
        references : DataFrame,
        resamples  : int,
        seed       : int,
        places     : Mapping[str, str] | None = None
    ) -> DataFrame:
        """
        Fits the network with each gauge held out in turn, along with
        every gauge `places` puts at its place, and reads the held gauge's
        elevation from its own passes beside the offsets and tilts the
        rest give those passes, as the weighted median of their level less
        that offset and tilt, with an interval from drawing the passes
        `resamples` times.

        Args:
            references: One row per gauge holding `station` and the
                        `elevation` in meters to hold its held-out one
                        against.
            resamples: The draws of the passes.
            seed: The seed of the draws.
            places: The place of each gauge, so the sensors at one place are
                    held out together, each gauge standing alone where it
                    names none.

        Returns:
            One row per gauge in `references` whose passes beside other
            gauges reach an anchor without it, holding `station`,
            `elevation`, `low`, `high`, `reference`, `passes`, and `covered`,
            whether the reference falls inside the interval.
        """
        system = self.system
        rows   = []
        known  = dict(references.select(KEY, "elevation").iter_rows())

        for station in system.stations:
            if station not in known:
                continue

            used = self.used(station, places)

            if not used.any():
                continue

            skip  = self.away(places=places, station=station)
            rng   = default_rng([seed, *station.encode()])
            draws = array(
                [
                    self.held(
                        skip   = skip,
                        used   = used,
                        counts = resample(count=system.count, rng=rng)
                    )
                    for _ in range(resamples)
                ]
            )
            low, high = quantile(draws[isfinite(draws)], TAILS)
            rows.append(
                {
                    "reference" : known[station],
                    "covered"   : bool(low <= known[station] <= high),
                    "elevation" : self.held(counts=None, skip=skip, used=used),
                    "high"      : float(high),
                    "low"       : float(low),
                    KEY         : station,
                    "passes"    : int(used.sum())
                }
            )

        return DataFrame(rows)

    def indices(self, stations: Collection[str]) -> list[int]:
        """
        Lists every column index in `system.eras` belonging to any gauge in
        `stations`, so every era of a skipped gauge leaves the fit together.
        """
        names = set(stations)

        return [
            index
            for index, (station, _) in enumerate(self.system.eras)
            if station in names
        ]

    def reached(self, skip: Collection[int] = ()) -> ndarray:
        """
        Marks each gauge era, then each pass, in the order `system` names
        them, that reaches an anchor through passes shared with other
        gauges, the eras at the indices `skip` names and their observations
        left out.
        """
        system = self.system
        size   = len(system.eras)
        kept   = (system.kind == 0) & ~isin(system.owner, list(skip))
        graph  = coo_array(
            (
                ones(kept.sum()),
                (system.owner[kept], size + system.passes[kept])
            ),
            shape = (size + system.count,) * 2
        )
        _, labels = connected_components(graph, directed=False)
        anchors   = set(self.priors.filter(col("anchor"))[KEY])
        tied      = {
            labels[index]
            for index, (station, _) in enumerate(system.eras)
            if station in anchors and index not in skip
        }

        return array([one in tied for one in labels])

    def shown(self, *, elevation: ndarray, high: ndarray, low: ndarray) -> DataFrame:
        """
        Sets out each gauge's latest-era elevation and interval beside its
        passes and whether it is an anchor and placed.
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
                    minlength = len(system.eras)
                )[self.latest],
                KEY         : system.stations
            }
        )

    def solve(
        self,
        counts : ndarray | None  = None,
        skip   : Collection[str] = ()
    ) -> ndarray:
        """
        Fits the network by Student's t reweighted least squares, each pass
        counting `counts` times and the observations and priors of every era
        of the gauges `skip` names left out.

        Returns:
            The per-era elevations, offsets, and tilts in the order `system`
            sets.
        """
        system       = self.system
        size         = len(system.eras)
        data         = system.kind == 0
        prior        = system.kind == 1
        gone         = isin(arange(size), self.indices(skip))
        base         = where(gone[system.owner[data]], 0, self.weight(counts, data))
        live         = base > 0
        kept         = flatnonzero(data)[live]
        owner        = system.owner[kept]
        sigma        = system.sigma[kept]
        cross        = system.cross[kept]
        level        = system.response[kept]
        base         = base[live]
        seen, passes = unique(system.passes[kept], return_inverse=True)
        count        = len(seen)
        cell         = owner * count + passes
        known        = system.owner[prior]
        anchor       = where(gone[known], 0, 1 / system.sigma[prior] ** 2)
        pinned       = bincount(known, anchor, minlength=size) + RIDGE_ELEVATION ** -2
        pulled       = bincount(known, anchor * system.response[prior], minlength=size)

        def fit(robust: ndarray) -> ndarray:
            """
            Solves the normal equations with each row's weight scaled by
            `robust`, eliminating each pass's offset and tilt in closed form
            before solving for the elevations.
            """
            weight = base * robust
            lean   = weight * cross
            a      = bincount(passes, weight, minlength=count) + RIDGE_OFFSET ** -2
            b      = bincount(passes, lean, minlength=count)
            c      = bincount(passes, lean * cross, minlength=count) + RIDGE_TILT ** -2
            det    = a * c - b * b
            e0     = bincount(cell, weight, minlength=size * count).reshape(size, count)
            e1     = bincount(cell, lean, minlength=size * count).reshape(size, count)
            r0     = bincount(passes, weight * level, minlength=count)
            r1     = bincount(passes, lean * level, minlength=count)
            f0     = (c * e0 - b * e1) / det
            f1     = (a * e1 - b * e0) / det
            moved  = cho_solve(
                cho_factor(
                    diag(bincount(owner, weight, minlength=size) + pinned)
                    - f0 @ e0.T
                    - f1 @ e1.T
                ),
                bincount(
                    owner,
                    weight * level,
                    minlength = size
                ) + pulled - f0 @ r0 - f1 @ r1
            )
            g0 = r0 - e0.T @ moved
            g1 = r1 - e1.T @ moved

            return concatenate(
                [moved, (c * g0 - b * g1) / det, (a * g1 - b * g0) / det]
            )

        def step(theta: ndarray) -> ndarray:
            """
            Reweighs each row by the Student's t weight of its residual
            under `theta` and fits again.
            """
            moved, offset, tilt = split(theta, [size, size + count])

            return fit(
                (FREEDOM + 1) / (
                    FREEDOM + (
                        (level - moved[owner] - offset[passes] - tilt[passes] * cross)
                        / sigma
                    ) ** 2
                )
            )

        def settled(new: ndarray, old: ndarray) -> bool:
            """
            Tells whether every elevation moved less than `TOLERANCE`
            between `old` and `new`.
            """
            return abs(new[:size] - old[:size]).max(initial=0) < TOLERANCE

        theta = fit(ones(len(base)))

        for _ in range(ITERATIONS // 3):
            first = step(theta)

            if settled(first, theta):
                theta = first
                break

            second = step(first)

            if settled(second, first):
                theta = second
                break

            move  = first - theta
            bend  = second - 2 * first + theta
            alpha = max(1, norm(move) / norm(bend)) if bend.any() else 1
            theta = step(theta + 2 * alpha * move + alpha ** 2 * bend)

        out = zeros(size + 2 * system.count)
        out[concatenate(
            [arange(size), size + seen, size + system.count + seen]
        )] = theta

        return out

    def used(self, station: str, places: Mapping[str, str] | None = None) -> ndarray:
        """
        Marks each row of `system` that reads `station` held out, being its
        latest era's observations on a pass some gauge not held out with
        it also observes, that still reach an anchor once every era of the
        gauges held out with it is left out.
        """
        system = self.system
        away   = self.indices(self.away(places=places, station=station))
        data   = system.kind == 0
        own    = data & (system.owner == self.latest[system.stations.index(station)])
        others = data & ~isin(system.owner, away)
        shared = bincount(system.passes[others], minlength=system.count) > 0
        passes = where(system.passes < 0, 0, system.passes)

        return own & shared[passes] & self.reached(skip=away)[len(system.eras) + passes]

    def weight(self, counts: ndarray | None, rows: ndarray) -> ndarray:
        """
        Weighs the rows of `system` that `rows` marks by their inverse
        variance, each counting as often as `counts` draws its pass.
        """
        system = self.system

        return 1 / system.sigma[rows] ** 2 * (
            1 if counts is None else counts[system.passes[rows]]
        )


def resample(*, count: int, rng: Generator) -> ndarray:
    """
    Draws `count` passes with replacement, as how many times each is drawn.
    """
    return bincount(rng.integers(count, size=count), minlength=count)

