"""
Holds `Network`, the fit of every gauge and every pass together, which sets
each gauge's fitted elevation, each pass's offset, tilt, and optional KaRIn
half-swath error terms, and optional stream-specific Level 3 minus Level 2
offsets from the SWOT heights beside the gauges' levels, with the anchors
holding the zero point, and the fit of the network with each gauge held out
in turn.
"""

from collections.abc import Collection, Mapping
from functools       import cached_property, partial
from numpy           import arange, array, bincount, column_stack, concatenate, einsum, empty, flatnonzero, full
from numpy           import isfinite, isin, log1p, nan, ndarray, ones, quantile, repeat, trace, where, zeros
from numpy.linalg    import LinAlgError, solve as linear_solve
from numpy.random    import Generator, default_rng
from os              import cpu_count
from polars          import DataFrame, Int64, col, concat, lit, when
from pydantic        import BaseModel, Field, InstanceOf
from scipy.linalg    import cho_factor, cho_solve
from scipy.sparse    import coo_array, csr_array, diags_array, vstack
from scipy.sparse.csgraph import connected_components
from typing               import NamedTuple

from tidemark.analysis.matchup.changes import Changes
from tidemark.analysis.network.medians import TAILS, weighted_median
from tidemark.site.identity.logs       import pool
from tidemark.sources.gauges.frames    import KEY

ANDERSON_DEPTH = 5
"""
The history window of Type-II Anderson acceleration on Student's t
reweighting steps.
"""

FREEDOM = 4
"""
The degrees of freedom of the Student's t distribution the fit's errors
follow, which sets how far a bad pass's weight falls.
"""

ITERATIONS = 1_000
"""
The most reweightings the fit takes before stopping.
"""

PARALLEL = 64
"""
The fewest resamples at which `Network.fit` and `Network.held_out` dispatch
chunks across a process pool rather than solving inline.
"""

RIDGE_DELTA = 0.20
"""
The standard deviation in meters of the weak Gaussian prior on each
stream-specific Level 3 minus Level 2 product offset.
"""

RIDGE_ELEVATION = 1_000.0
"""
The standard deviation in meters of the weak prior on each gauge's
elevation, which leaves a gauge held out no empty column.
"""

RIDGE_HALF = 0.10
"""
The standard deviation in meters of the prior on each pass's KaRIn
left-versus-right half-swath offset jump.
"""

RIDGE_OFFSET = 10.0
"""
The standard deviation in meters of the weak prior holding each pass's
offset unshrunk near zero, which leaves a pass crossing one gauge a
solution without pulling pass mean offsets toward zero.
"""

RIDGE_QUADRATIC = 1e-5
"""
The standard deviation in meters per square kilometer of the prior on each
pass's symmetric quadratic baseline dilation term.
"""

RIDGE_TILT = 0.0004
"""
The standard deviation in meters per kilometer of the prior holding each
pass's tilt near zero, 2 cm across 50 km, which keeps a pass crossing one
fixed gauge from taking its tilt from gauges no anchor reaches.
"""

STREAMS = ("reproc", "forward")
"""
The Level 3 processing streams carrying inter-product offsets relative to
Level 2.
"""

TOLERANCE = 1e-6
"""
The change in meters of every fitted parameter under which the fit stops
reweighting.
"""


class Prepared(NamedTuple):
    """
    The observation and prior arrays of one solve with a fixed set of
    skipped gauges, ready to solve across many pass resamples.
    """

    anchor         : ndarray
    count          : int
    global_prior   : ndarray
    globals        : ndarray
    known          : ndarray
    level          : ndarray
    multiplier     : ndarray
    owner          : ndarray
    pass_basis     : ndarray
    pass_prior     : ndarray
    passes         : ndarray
    pinned         : ndarray
    prior_response : ndarray
    sigma          : ndarray
    size           : int


class Solved(NamedTuple):
    """
    The parameter vector of one network solve beside its convergence flag,
    iteration count, and final full-vector parameter step.
    """

    converged  : bool
    iterations : int
    max_delta  : float
    parameters : ndarray

    def checked(self, *, draw: bool = False) -> ndarray:
        """
        Stop publication when the solver hit its iteration limit.
        """
        if not self.converged:
            kind = "bootstrap draw" if draw else "network fit"
            raise RuntimeError(
                f"{kind} did not converge after {self.iterations} iterations "
                f"(maximum step {self.max_delta:g})"
            )
        return self.parameters


class System(NamedTuple):
    """
    The design of the fit, one row per observation, per prior, and per weak
    prior, over columns for each gauge era's elevation, each pass's basis
    terms, and each global inter-product stream offset.
    """

    count        : int
    cross        : ndarray
    design       : csr_array
    eras         : list[tuple[str, int]]
    global_prior : ndarray
    globals      : ndarray
    kind         : ndarray
    multiplier   : ndarray
    original     : ndarray
    owner        : ndarray
    pass_basis   : ndarray
    pass_prior   : ndarray
    passes       : ndarray
    response     : ndarray
    sigma        : ndarray
    stations     : list[str]


class Held(NamedTuple):
    """
    One held-out gauge's prepared solve beside its own observation arrays.
    """

    globals    : ndarray
    inv_var    : ndarray
    pass_basis : ndarray
    passes     : ndarray
    prepared   : Prepared
    response   : ndarray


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
    changes split a gauge into eras. Optional `product`, `stream`,
    `weight`, and `augmented` columns enable inter-product offsets and
    half-weighted paired anchor observations.
    """

    calibrate_priors: bool = False
    """
    Whether each bootstrap draw perturbs active anchor prior targets by
    their survey uncertainties beside resampling whole passes.
    """

    changes: Changes = Field(default_factory=Changes.shipped)
    """
    The sensor changes whose end days split a gauge's observations into
    separate elevation eras.
    """

    sigma_delta: float | None = None
    """
    The prior standard deviation in meters on the stream-specific Level 3
    minus Level 2 offsets, activated only when dual-level paired anchor
    passes exist in `rows`, or none to leave inter-product offsets out.
    """

    sigma_half: float | None = None
    """
    The prior standard deviation in meters on each pass's KaRIn
    left-versus-right half-swath offset jump, or none to leave it out.
    """

    sigma_quad: float | None = None
    """
    The prior standard deviation in meters per square kilometer on each
    pass's opt-in symmetric quadratic baseline dilation term, or none to
    leave it out.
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
        sparse design over `[elevations, pass_basis..., globals]`, giving
        each `(station, era)` pair a sensor change separates its own
        elevation column.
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
        priors  = self.priors.filter(col(KEY).is_in(stations))
        anchors = set(priors.filter(col("anchor"))[KEY].to_list())
        count   = int(rows["pass_index"].max()) + 1
        size    = len(eras)
        groups  = {one: index for index, one in enumerate(eras)}
        s       = array(
            [groups[one] for one in rows.select(KEY, "era").iter_rows()],
            dtype = int
        )
        p = rows["pass_index"].to_numpy().astype(int)
        x = rows["cross_track"].to_numpy().astype(float)
        n = len(rows)

        basis_cols = [ones(n, dtype=float), x]
        pass_sigma = [RIDGE_OFFSET, RIDGE_TILT]

        if self.sigma_half is not None:
            basis_cols.append((x > 0.0).astype(float))
            pass_sigma.append(self.sigma_half)

        if self.sigma_quad is not None:
            basis_cols.append(x ** 2)
            pass_sigma.append(self.sigma_quad)

        pass_basis = column_stack(basis_cols)
        degree     = pass_basis.shape[1]

        has_paired_anchors = (
            self.sigma_delta is not None
            and "product"        in rows.columns
            and "stream"         in rows.columns
            and not (
                rows.filter(col(KEY).is_in(anchors), col("product").is_in(["l2", "l3"]))
                    .group_by(KEY, "cycle_number", "pass_number")
                    .agg(products=col("product").n_unique())
                    .filter(col("products") >= 2)
                    .is_empty()
            )
        )

        if has_paired_anchors:
            products    = array(rows["product"].to_list())
            streams     = array(rows["stream"].to_list())
            globals_mat = column_stack(
                [
                    ((products == "l3") & (streams == stream)).astype(float)
                    for stream in STREAMS
                ]
            )
            global_sigma = [self.sigma_delta] * len(STREAMS)
            global_prior = full(len(STREAMS), self.sigma_delta ** -2, dtype=float)
        else:
            globals_mat  = zeros((n, 0), dtype=float)
            global_sigma = []
            global_prior = zeros(0, dtype=float)

        global_count = globals_mat.shape[1]
        columns      = size + degree * count + global_count

        values  = [ones(n, dtype=float), *(pass_basis[:, d] for d in range(degree))]
        row_idx = [arange(n)] * (1 + degree)
        col_idx = [s, *(size + d * count + p for d in range(degree))]

        for k in range(global_count):
            values.append(globals_mat[:, k])
            row_idx.append(arange(n))
            col_idx.append(full(n, size + degree * count + k, dtype=int))

        data = coo_array(
            (concatenate(values), (concatenate(row_idx), concatenate(col_idx))),
            shape = (n, columns)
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
            shape = (len(owned), columns)
        )
        weak  = diags_array(ones(columns), format="coo")
        sigma = concatenate(
            [
                rows["scale"].to_numpy().astype(float),
                array([sigma for _, _, sigma in owned_rows], dtype=float),
                repeat(
                    [RIDGE_ELEVATION, *pass_sigma, *global_sigma],
                    [size, *[count] * degree, *[1] * global_count]
                )
            ]
        )
        multiplier = (
            rows["weight"].to_numpy().astype(float)
            if "weight" in rows.columns
            else ones(n, dtype=float)
        )
        original = (
            ~rows["augmented"].to_numpy().astype(bool)
            if "augmented" in rows.columns
            else ones(n, dtype=bool)
        )

        return System(
            count        = count,
            cross        = concatenate([x, zeros(len(owned) + columns)]),
            design       = vstack([data, known, weak], format="csr"),
            eras         = eras,
            global_prior = global_prior,
            globals      = globals_mat,
            kind         = concatenate(
                [zeros(n, dtype=int), ones(len(owned), dtype=int), full(columns, 2)]
            ),
            multiplier = multiplier,
            original   = original,
            owner      = concatenate([s, owned, full(columns, -1)]),
            pass_basis = pass_basis,
            pass_prior = array([one ** -2 for one in pass_sigma], dtype=float),
            passes     = concatenate([p, full(len(owned) + columns, -1)]),
            response   = concatenate(
                [
                    rows["level"].to_numpy().astype(float),
                    array([elevation for _, elevation, _ in owned_rows], dtype=float),
                    zeros(columns)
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

    def deltas(self, parameters: ndarray | None = None) -> frozendict[str, float]:
        """
        Reads the fitted Level 3 minus Level 2 stream offsets in meters from
        `parameters`, or from a fresh point solve where none is given.
        """
        system = self.system
        count  = system.globals.shape[1]

        if not count:
            return frozendict()

        solved = self.solve() if parameters is None else parameters
        start  = len(system.eras) + system.pass_basis.shape[1] * system.count

        return frozendict(
            {
                stream: float(solved[start + index])
                for index, stream in enumerate(STREAMS[:count])
            }
        )

    def fit(self, resamples: int, seed: int) -> DataFrame:
        """
        Fits the network, with an interval on each elevation from fitting
        it again over `resamples` draws of the passes with replacement, and
        parametric anchor prior draws where `calibrate_priors` is set.

        Returns:
            One row per gauge holding `elevation`, empty where no anchor
            reaches the gauge's latest era through shared passes, its `low`
            and `high` ends, its `passes`, whether it is an `anchor`, and
            whether it is `placed`.
        """
        system      = self.system
        latest      = self.latest
        prior_sigma = system.sigma[system.kind == 1]
        rng         = default_rng(seed)
        batches     = [
            (
                resample(count=system.count, rng=rng),
                rng.normal(0.0, prior_sigma) if self.calibrate_priors else None
            )
            for _ in range(resamples)
        ]
        prepared = self.prepared()

        if resamples >= PARALLEL and (workers := cpu_count() or 1) > 1:
            with pool() as cores:
                draws = concatenate(
                    list(
                        cores.map(
                            partial(fit_draws, prepared=prepared),
                            chunked(batches, workers)
                        )
                    ),
                    axis = 0
                )
        else:
            draws = fit_draws(batches, prepared)

        low, high = quantile(draws[:, latest], TAILS, axis=0)

        return self.shown(
            elevation = solved(prepared).checked()[latest],
            high      = high,
            low       = low
        )

    def held(
        self,
        *,
        counts      : ndarray | None,
        skip        : Collection[str],
        used        : ndarray,
        prior_shift : ndarray | None = None
    ) -> float:
        """
        Reads one held-out gauge's elevation under the passes `counts`
        draws, the weighted median over the passes `used` marks of the level
        less the pass error terms and product offset the fit without the
        gauges `skip` names gives, empty where no drawn pass is left.
        """
        system = self.system
        size   = len(system.eras)
        degree = system.pass_basis.shape[1]
        theta  = self.solve(counts, prior_shift=prior_shift, skip=skip)
        weight = self.weight(counts, used)

        if not weight.any():
            return nan

        obs    = flatnonzero(used)
        passed = system.passes[obs]
        terms  = sum(
            theta[size + d * system.count + passed] * system.pass_basis[obs, d]
            for d in range(degree)
        )

        if system.globals.shape[1] > 0:
            terms = terms + system.globals[obs] @ theta[size + degree * system.count :]

        return float(weighted_median(system.response[obs] - terms, weight))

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
        elevation from its own passes beside the pass terms and product
        offsets the rest give those passes, with an interval from drawing
        the passes `resamples` times.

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
        system      = self.system
        prior_sigma = system.sigma[system.kind == 1]
        known       = dict(references.select(KEY, "elevation").iter_rows())
        jobs        = []

        for station in system.stations:
            if station not in known:
                continue

            used = self.used(station, places)

            if not used.any():
                continue

            obs  = flatnonzero(used)
            held = Held(
                globals    = system.globals[obs],
                inv_var    = 1 / system.sigma[obs] ** 2,
                pass_basis = system.pass_basis[obs],
                passes     = system.passes[obs],
                prepared   = self.prepared(self.away(places=places, station=station)),
                response   = system.response[obs]
            )
            rng     = default_rng([seed, *station.encode()])
            batches = [
                (
                    resample(count=system.count, rng=rng),
                    rng.normal(0.0, prior_sigma) if self.calibrate_priors else None
                )
                for _ in range(resamples)
            ]
            jobs.append((station, used, held, batches))

        if not jobs:
            return DataFrame([])

        total = sum(len(batches) for *_, batches in jobs)

        if total >= PARALLEL and (workers := cpu_count() or 1) > 1:
            slices  = max(1, (workers * 2 + len(jobs) - 1) // len(jobs))
            grouped = [chunked(batches, slices) for *_, batches in jobs]
            tasks   = [
                (held, part)
                for (_, _, held, _), parts in zip(jobs, grouped, strict=True)
                for part in parts
            ]

            with pool() as cores:
                solved_parts = list(cores.map(held_draws, tasks))

            offset    = 0
            all_draws = []

            for parts in grouped:
                all_draws.append(
                    concatenate(solved_parts[offset : offset + len(parts)])
                )
                offset += len(parts)
        else:
            all_draws = [held_draws((held, batches)) for _, _, held, batches in jobs]

        rows = []

        for (station, used, held, _), draws in zip(jobs, all_draws, strict=True):
            low, high = quantile(draws[isfinite(draws)], TAILS)
            rows.append(
                {
                    "covered"   : bool(low <= known[station] <= high),
                    "elevation" : held_elevation(held, solved(held.prepared).checked()),
                    "high"      : float(high),
                    "low"       : float(low),
                    "passes"    : int(used.sum()),
                    "reference" : known[station],
                    KEY         : station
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

    @classmethod
    def paired(
        cls,
        *,
        anchors   : Collection[str],
        primary   : DataFrame,
        secondary : DataFrame
    ) -> DataFrame:
        """
        Pairs each anchor's Level 3 pass in `primary` with its matching
        Level 2 pass in `secondary`, weighting each row of a paired pass
        by half so total anchor weight stays unchanged while marking added
        Level 2 rows as `augmented` and leaving all target rows untouched.
        """
        keys  = [KEY, "cycle_number", "pass_number"]
        carry = (
            [*keys, "time"]
            if "time" in primary.columns and "time" not in secondary.columns
            else keys
        )
        matched = (
            primary.filter(col(KEY).is_in(set(anchors)), col("product") == "l3")
                   .select(*carry)
                   .join(
                       secondary.filter(col("product") == "l2"),
                       on = keys
                   )
        )

        if matched.is_empty():
            return primary.with_columns(
                augmented = lit(False),
                weight    = lit(1.0)
            )

        original = (
            primary.join(
                matched.select(*keys, _paired=lit(True)),
                how = "left",
                on  = keys
            )
                   .with_columns(
                       augmented = lit(False),
                       weight    = (
                           when(col("_paired").fill_null(False))
                           .then(lit(0.5))
                           .otherwise(lit(1.0))
                       )
                   )
                   .drop("_paired")
        )
        added = (
            matched.select(primary.columns)
                   .with_columns(augmented=lit(True), weight=lit(0.5))
        )

        return concat([original, added], how="vertical").sort(
            *keys,
            "product"
        )

    def prepared(self, skip: Collection[str] = ()) -> Prepared:
        """
        Extracts the observation and prior arrays for a fixed set of skipped
        gauges once so repeated resamples reuse them.
        """
        system        = self.system
        size          = len(system.eras)
        k             = system.globals.shape[1]
        data          = system.kind == 0
        prior         = system.kind == 1
        gone          = isin(arange(size), self.indices(skip))
        owner         = system.owner[data]
        known         = system.owner[prior]
        anchor        = where(gone[known], 0.0, 1.0 / system.sigma[prior] ** 2)
        pinned        = zeros(size + k, dtype=float)
        pinned[:size] = bincount(known, anchor, minlength=size) + RIDGE_ELEVATION ** -2

        if k > 0:
            pinned[size:] = system.global_prior

        return Prepared(
            anchor         = anchor,
            count          = system.count,
            global_prior   = system.global_prior,
            globals        = system.globals,
            known          = known,
            level          = system.response[data],
            multiplier     = where(gone[owner], 0.0, system.multiplier),
            owner          = owner,
            pass_basis     = system.pass_basis,
            pass_prior     = system.pass_prior,
            passes         = system.passes[data],
            pinned         = pinned,
            prior_response = system.response[prior],
            sigma          = system.sigma[data],
            size           = size
        )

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
            (ones(kept.sum()), (system.owner[kept], size + system.passes[kept])),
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
                "anchor"    : [one in anchors for one in system.stations],
                "elevation" : where(self.placed, elevation, nan),
                "high"      : where(self.placed, high, nan),
                "low"       : where(self.placed, low, nan),
                "passes"    : bincount(
                    system.owner[system.kind == 0][system.original],
                    minlength = len(system.eras)
                )[self.latest],
                "placed"    : self.placed,
                KEY         : system.stations
            }
        )

    def solve(
        self,
        counts      : ndarray | None  = None,
        skip        : Collection[str] = (),
        *,
        prior_shift : ndarray | None  = None
    ) -> ndarray:
        """
        Fits the network by safeguarded Type-II Anderson-accelerated
        Student's t reweighted least squares, each pass counting `counts`
        times and the observations and priors of every era of the gauges
        `skip` names left out.

        Returns:
            The per-era elevations, pass basis parameters, and optional
            global offsets in the order `system` sets.
        """
        return self.solved(
            counts,
            prior_shift = prior_shift,
            skip        = skip
        ).checked(draw=counts is not None)

    def solved(
        self,
        counts      : ndarray | None  = None,
        skip        : Collection[str] = (),
        *,
        prior_shift : ndarray | None  = None
    ) -> Solved:
        """
        Fits the network by safeguarded Type-II Anderson-accelerated
        Student's t reweighted least squares, safeguarding exact negative
        log-posterior decrease and checking full-vector convergence across
        per-era elevations, global offsets, and active pass parameters.

        Returns:
            The converged parameters beside their convergence status,
            iteration count, and final full-vector step size.
        """
        return solved(self.prepared(skip), counts, prior_shift=prior_shift)

    def used(self, station: str, places: Mapping[str, str] | None = None) -> ndarray:
        """
        Marks each primary row of `system` that reads `station` held out,
        being its latest era's non-augmented observations on a pass some
        gauge not held out with it also observes, that still reach an anchor
        once every era of the gauges held out with it is left out.
        """
        system        = self.system
        away          = self.indices(self.away(places=places, station=station))
        data          = system.kind == 0
        primary       = zeros(len(system.kind), dtype=bool)
        primary[data] = system.original
        own           = primary & (
            system.owner == self.latest[system.stations.index(station)]
        )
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


def chunked[T](items: list[T], parts: int) -> list[list[T]]:
    """
    Splits `items` into at most `parts` non-empty contiguous slices.
    """
    count        = max(1, min(parts, len(items)))
    width, extra = divmod(len(items), count)
    chunks       = []
    start        = 0

    for index in range(count):
        stop = start + width + (index < extra)
        chunks.append(items[start:stop])
        start = stop

    return chunks


def resample(*, count: int, rng: Generator) -> ndarray:
    """
    Draws `count` passes with replacement, as how many times each is drawn.
    """
    return bincount(rng.integers(count, size=count), minlength=count)


def fit_draws(
    batches  : list[tuple[ndarray, ndarray | None]],
    prepared : Prepared
) -> ndarray:
    """
    Solves `prepared` for each pass-count and prior-shift draw in `batches`
    and returns the fitted elevations, one row per draw.
    """
    return array(
        [
            solved(prepared, counts, prior_shift=prior_shift).checked(
                draw = True
            )[:prepared.size]
            for counts, prior_shift in batches
        ]
    )


def solved(
    prepared    : Prepared,
    counts      : ndarray | None = None,
    *,
    prior_shift : ndarray | None = None
) -> Solved:
    """
    Fits `prepared` by safeguarded Type-II Anderson-accelerated Student's
    t reweighted least squares, safeguarding exact negative log-posterior
    decrease and checking full-vector convergence across per-era elevations,
    global offsets, and active pass parameters.
    """
    size     = prepared.size
    degree   = prepared.pass_basis.shape[1]
    k        = prepared.globals.shape[1]
    dim      = size + k
    row_mult = (
        prepared.multiplier
        if counts is None
        else prepared.multiplier * counts[prepared.passes]
    )
    base_all = row_mult / prepared.sigma ** 2
    live     = base_all > 0
    owner    = prepared.owner[live]
    sigma    = prepared.sigma[live]
    basis    = prepared.pass_basis[live]
    glob     = prepared.globals[live]
    level    = prepared.level[live]
    mult     = row_mult[live]
    base     = base_all[live]
    p_kept   = prepared.passes[live]
    active   = zeros(prepared.count, dtype=bool)

    active[p_kept] = True

    seen        = flatnonzero(active)
    count       = len(seen)
    remap       = empty(prepared.count, dtype=int)
    remap[seen] = arange(count)
    passes      = remap[p_kept]
    cell        = owner * count + passes
    known       = prepared.known
    anchor      = prepared.anchor
    pinned      = prepared.pinned
    target      = (
        prepared.prior_response
        if prior_shift is None
        else prepared.prior_response + prior_shift
    )
    pulled        = zeros(dim, dtype=float)
    pulled[:size] = bincount(known, anchor * target, minlength=size)
    station_idx   = arange(size)

    def fit(robust: ndarray) -> tuple[ndarray, ndarray]:
        """
        Solves the normal equations with each row's weight scaled by
        `robust`, eliminating each active pass's basis in closed form before
        solving the reduced Schur complement.
        """
        weight = base * robust
        matrix = zeros((dim, dim), dtype=float)
        matrix[station_idx, station_idx] = (
            bincount(owner, weight, minlength=size) + pinned[:size]
        )
        rhs        = zeros(dim, dtype=float)
        rhs[:size] = bincount(owner, weight * level, minlength=size) + pulled[:size]

        for index in range(k):
            weighted = weight * glob[:, index]
            matrix[station_idx, size + index] = bincount(
                owner,
                weighted,
                minlength = size
            )
            matrix[size + index, station_idx] = matrix[station_idx, size + index]
            rhs[size + index]                 = float((weighted * level).sum())

            for other in range(index, k):
                entry = float((weighted * glob[:, other]).sum())
                if index == other:
                    entry += pinned[size + index]
                matrix[size + index, size + other] = entry
                matrix[size + other, size + index] = entry

        if count == 0:
            return cho_solve(cho_factor(matrix), rhs), empty((0, degree))

        gram = zeros((count, degree, degree), dtype=float)

        for first in range(degree):
            gram[:, first, first] = (
                bincount(
                    passes,
                    weight * basis[:, first] * basis[:, first],
                    minlength = count
                )
                + prepared.pass_prior[first]
            )
            for second in range(first + 1, degree):
                cross = bincount(
                    passes,
                    weight * basis[:, first] * basis[:, second],
                    minlength = count
                )
                gram[:, first, second] = cross
                gram[:, second, first] = cross

        coupling = zeros((count, degree, dim), dtype=float)
        pass_rhs = zeros((count, degree), dtype=float)

        for first in range(degree):
            weighted           = weight * basis[:, first]
            pass_rhs[:, first] = bincount(passes, weighted * level, minlength=count)
            coupling[:, first, :size] = (
                bincount(cell, weighted, minlength=size * count)
                .reshape(size, count)
                .T
            )
            for index in range(k):
                coupling[:, first, size + index] = bincount(
                    passes,
                    weighted * glob[:, index],
                    minlength = count
                )

        reduced = linear_solve(
            gram,
            concatenate([coupling, pass_rhs[:, :, None]], axis=2)
        )
        factor     = reduced[:, :, :dim]
        pass_solve = reduced[:, :, dim]
        schur      = matrix - einsum("pdm,pdn->mn", coupling, factor)
        schur      = 0.5 * (schur + schur.T)
        moved      = cho_solve(
            cho_factor(schur),
            rhs - einsum("pdm,pd->m", coupling, pass_solve)
        )

        return moved, pass_solve - einsum("pdm,m->pd", factor, moved)

    def scaled_sq(eta: ndarray, theta: ndarray) -> ndarray:
        """
        Computes the squared standardized residuals under `theta` and `eta`.
        """
        fitted = theta[owner] + einsum("ij,ij->i", basis, eta[passes])

        if k > 0:
            fitted = fitted + glob @ theta[size:]

        return ((level - fitted) / sigma) ** 2

    def objective(eta: ndarray, sq: ndarray, theta: ndarray) -> float:
        """
        Evaluates the exact Student's t negative log-posterior.
        """
        data_term = 0.5 * (FREEDOM + 1.0) * float(
            (mult * log1p(sq / FREEDOM)).sum()
        )
        elev_term = 0.5 * RIDGE_ELEVATION ** -2 * float((theta[:size] ** 2).sum())
        glob_term = (
            0.5 * float((prepared.global_prior * theta[size:] ** 2).sum())
            if k > 0
            else 0.0
        )
        anchor_term = 0.5 * float((anchor * (theta[known] - target) ** 2).sum())
        pass_term   = 0.5 * float((eta ** 2 * prepared.pass_prior[None, :]).sum())

        return data_term + elev_term + glob_term + anchor_term + pass_term

    robust     = ones(len(base), dtype=float)
    theta      = zeros(dim, dtype=float)
    eta        = zeros((count, degree), dtype=float)
    hist_x     = []
    hist_f     = []
    iterations = 0
    max_delta  = float("inf")
    converged  = False

    for iteration in range(1, ITERATIONS + 1):
        iterations         = iteration
        new_theta, new_eta = fit(robust)
        max_delta          = max(
            float(abs(new_theta - theta).max(initial=0.0)),
            float(abs(new_eta - eta).max(initial=0.0))
        )

        if max_delta < TOLERANCE:
            theta, eta = new_theta, new_eta
            converged  = True
            break

        accepted = False

        if iteration >= 2:
            x_cur  = concatenate([theta, eta.ravel()])
            x_irls = concatenate([new_theta, new_eta.ravel()])
            f_cur  = x_irls - x_cur
            hist_x.append(x_cur)
            hist_f.append(f_cur)

            if len(hist_x) > ANDERSON_DEPTH + 1:
                hist_x.pop(0)
                hist_f.pop(0)

            if len(hist_x) >= 2:
                width  = len(hist_x) - 1
                diff_f = column_stack(
                    [hist_f[index + 1] - hist_f[index] for index in range(width)]
                )
                diff_x = column_stack(
                    [hist_x[index + 1] - hist_x[index] for index in range(width)]
                )
                gram = diff_f.T @ diff_f
                reg  = 1e-10 * (float(trace(gram)) / width + 1e-12)
                gram[arange(width), arange(width)] += reg

                try:
                    gamma    = linear_solve(gram, diff_f.T @ f_cur)
                    x_aa     = x_irls - (diff_x + diff_f) @ gamma
                    aa_theta = x_aa[:dim]
                    aa_eta   = x_aa[dim:].reshape(count, degree)
                    sq_irls  = scaled_sq(new_eta, new_theta)
                    sq_aa    = scaled_sq(aa_eta, aa_theta)
                    obj_irls = objective(new_eta, sq_irls, new_theta)
                    obj_aa   = objective(aa_eta, sq_aa, aa_theta)

                    if isfinite(obj_aa) and obj_aa <= obj_irls + 1e-12:
                        theta, eta = aa_theta, aa_eta
                        robust     = (FREEDOM + 1.0) / (FREEDOM + sq_aa)
                        accepted   = True
                except LinAlgError:
                    accepted = False

        if not accepted:
            theta, eta = new_theta, new_eta
            robust     = (FREEDOM + 1.0) / (FREEDOM + scaled_sq(eta, theta))

            if len(hist_x) >= 2:
                hist_x.clear()
                hist_f.clear()

    out        = zeros(size + degree * prepared.count + k, dtype=float)
    out[:size] = theta[:size]

    for first in range(degree):
        out[size + first * prepared.count + seen] = eta[:, first]

    if k > 0:
        out[size + degree * prepared.count :] = theta[size:]

    return Solved(
        converged  = converged,
        iterations = iterations,
        max_delta  = max_delta,
        parameters = out
    )


def held_draws(task: tuple[Held, list[tuple[ndarray, ndarray | None]]]) -> ndarray:
    """
    Reads one held-out gauge's elevation across each draw in `task`.
    """
    held, batches = task
    prepared      = held.prepared
    out           = empty(len(batches))

    for index, (counts, prior_shift) in enumerate(batches):
        if not (held.inv_var * counts[held.passes]).any():
            out[index] = nan
            continue

        theta = solved(prepared, counts, prior_shift=prior_shift).checked(draw=True)
        out[index] = held_elevation(held, theta, counts)

    return out


def held_elevation(
    held   : Held,
    theta  : ndarray,
    counts : ndarray | None = None
) -> float:
    """
    Reads one held-out gauge's elevation from `theta` over the passes
    `counts` draws, empty where no drawn pass is left.
    """
    weight = (
        held.inv_var
        if counts is None
        else held.inv_var * counts[held.passes]
    )

    if not weight.any():
        return nan

    prepared = held.prepared
    size     = prepared.size
    count    = prepared.count
    degree   = held.pass_basis.shape[1]
    terms    = sum(
        theta[size + d * count + held.passes] * held.pass_basis[:, d]
        for d in range(degree)
    )

    if held.globals.shape[1] > 0:
        terms = terms + held.globals @ theta[size + degree * count :]

    return float(weighted_median(held.response - terms, weight))
