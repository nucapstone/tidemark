"""
Holds `Setting`, `VarianceMode`, and `Variance`, the fold-clean Woodbury
restricted maximum likelihood variance-component estimator for the
network fit. `VarianceMode.GLOBAL` fits a global geophysical floor and
residual Level 2 noise that generalizes across regions without retuning,
whereas `VarianceMode.HIERARCHICAL` fits coastal-setting priors and
applies Empirical Bayes partial pooling per training gauge while holding
`RIDGE_OFFSET` and `RIDGE_TILT` unshrunk.
"""

from collections.abc import Collection, Mapping
from enum            import StrEnum, auto
from math            import exp, log, sqrt
from numpy           import arange, array, bincount, clip, diag, flatnonzero, isin, log as array_log, maximum, mean
from numpy           import median, minimum, ndarray, sqrt as array_sqrt, unique, var, zeros
from numpy.linalg    import LinAlgError
from polars          import Series
from pydantic        import BaseModel
from scipy.linalg    import cho_factor, cho_solve
from scipy.optimize  import minimize
from scipy.stats     import median_abs_deviation
from typing          import Self

from tidemark.analysis.network.fits import Network, RIDGE_ELEVATION, RIDGE_OFFSET, RIDGE_TILT

FLOOR_SITE = 0.01
"""
The smallest per-site representation standard deviation in meters kept
after Empirical Bayes pooling, preventing any single site from taking
unbounded weight.
"""

GROSS_MAD = 5.0
"""
The median-absolute-deviation cutoff used to screen gross training
residuals before Gaussian restricted maximum likelihood estimation.
"""

KAPPA_BOUNDS = (3.0, 25.0)
"""
The lower and upper bounds on the Inverse-Gamma partial-pooling strength
estimated per coastal setting.
"""

KAPPA_DEFAULT = 8.0
"""
The fallback partial-pooling strength applied when a coastal setting holds
fewer than three training gauges.
"""


class Setting(StrEnum):
    """
    Names the coastal hydrodynamic setting of a tide gauge, which sets the
    hierarchical prior variance for sub-5 km representation error.
    """

    CONSTRICTED_CHANNEL = auto()
    OPEN_COAST          = auto()
    TIDAL_RIVER         = auto()

    @classmethod
    def of(
        cls,
        station  : str,
        settings : Mapping[str, "Setting"] | None = None
    ) -> "Setting":
        """
        Reads the coastal setting of `station` from `settings`, or from the
        shipped Maine setting table where none is given, defaulting to open
        coast.
        """
        return (SETTINGS if settings is None else settings).get(
            station,
            cls.OPEN_COAST
        )


class VarianceMode(StrEnum):
    """
    Names which variance structure `Variance.estimate` fits: `GLOBAL`
    for a shared geophysical floor beside residual Level 2 noise, and
    `HIERARCHICAL` for coastal-setting priors with per-site Empirical Bayes
    partial pooling.
    """

    GLOBAL       = auto()
    HIERARCHICAL = auto()


INITIAL_TAU = frozendict(
    {
        Setting.CONSTRICTED_CHANNEL : 0.06,
        Setting.OPEN_COAST          : 0.03,
        Setting.TIDAL_RIVER         : 0.12
    }
)
"""
The starting representation standard deviation in meters for each coastal
setting in restricted maximum likelihood optimization.
"""

SETTINGS = frozendict(
    {
        "Greenstream_tide_ME_BKS" : Setting.TIDAL_RIVER,
        "Greenstream_tide_ME_BRB" : Setting.CONSTRICTED_CHANNEL,
        "Greenstream_tide_ME_BWD" : Setting.TIDAL_RIVER,
        "Greenstream_tide_ME_FPP" : Setting.CONSTRICTED_CHANNEL,
        "Hohonu_tide_Bath_ME"     : Setting.TIDAL_RIVER,
        "Hohonu_tide_Cape_Neddick_River_York_ME" : Setting.TIDAL_RIVER,
        "Hohonu_tide_East_Boothbay_ME"           : Setting.TIDAL_RIVER,
        "Hohonu_tide_Fore_River_Portland_ME"     : Setting.TIDAL_RIVER,
        "Hohonu_tide_Jordans_Pier_ME"            : Setting.CONSTRICTED_CHANNEL,
        "Hohonu_tide_Kennebunkport_ME_KBT"       : Setting.TIDAL_RIVER,
        "Hohonu_tide_Machias_radar"              : Setting.TIDAL_RIVER,
        "Hohonu_tide_Machias_ultrasonic"         : Setting.TIDAL_RIVER,
        "Hohonu_tide_Scarborough_ME"             : Setting.TIDAL_RIVER,
        "NWLON_8419870"          : Setting.CONSTRICTED_CHANNEL,
        "USGS_tide_Augusta_ME"   : Setting.TIDAL_RIVER,
        "USGS_tide_Gardiner_ME"  : Setting.TIDAL_RIVER,
        "USGS_tide_Hallowell_ME" : Setting.TIDAL_RIVER,
        "USGS_tide_Saco_ME"      : Setting.TIDAL_RIVER,
        "brown_tide_ME_RLB"      : Setting.TIDAL_RIVER
    }
)
"""
The coastal setting of each constricted-channel and tidal-river gauge in
Maine's network; every other gauge reads as open coast.
"""


class Variance(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The estimated variance components of one network fit, holding the
    setting-level representation standard deviations, the residual Level
    2 standard deviation, the Empirical Bayes pooling strengths, and each
    gauge's assigned representation standard deviation in meters.
    """

    converged: bool
    """
    Whether restricted maximum likelihood optimization converged cleanly.
    """

    dropped: int
    """
    How many gross training observations the 5-MAD screen excluded before
    restricted maximum likelihood estimation.
    """

    group_tau: frozendict[Setting, float]
    """
    The restricted maximum likelihood representation standard deviation in
    meters for each coastal setting.
    """

    kappa: frozendict[Setting, float]
    """
    The Empirical Bayes partial-pooling strength estimated for each coastal
    setting.
    """

    mode: VarianceMode
    """
    Which variance model produced these components.
    """

    nll: float
    """
    The minimized restricted maximum likelihood negative log-likelihood.
    """

    site_tau: frozendict[str, float]
    """
    The representation standard deviation in meters assigned to each gauge,
    with every held-out gauge strictly taking its setting prior.
    """

    tau_l2: float
    """
    The residual Level 2 random standard deviation in meters beyond Level 3.
    """

    @classmethod
    def estimate(
        cls,
        network  : Network,
        mode     : VarianceMode                 = VarianceMode.GLOBAL,
        settings : Mapping[str, Setting] | None = None,
        skip     : Collection[str]              = ()
    ) -> Self:
        """
        Estimates representation variances and residual Level 2 noise
        using only gauges not in `skip`, while holding `RIDGE_OFFSET` and
        `RIDGE_TILT` fixed.

        Args:
            network: The network whose observations supply the residuals.
            mode: `VarianceMode.GLOBAL` for a shared geophysical
                  floor beside residual Level 2 noise, or
                  `VarianceMode.HIERARCHICAL` for coastal-setting priors
                  with per-site Empirical Bayes pooling.
            settings: Optional coastal setting mapping per gauge, defaulting
                      to `SETTINGS`.
            skip: Gauges held out of estimation, each receiving only its
                  prior with zero residual leakage.

        Returns:
            The fitted variance components ready to weight `network`.
        """
        system     = network.system
        size       = len(system.eras)
        degree     = system.pass_basis.shape[1]
        data       = system.kind == 0
        prior      = system.kind == 1
        obs_owner  = system.owner[data]
        obs_passes = system.passes[data]
        obs_level  = system.response[data]
        obs_var    = system.sigma[data] ** 2
        is_l2      = (
            (array(network.rows["product"].to_list()) == "l2").astype(float)
            if "product" in network.rows.columns
            else zeros(len(obs_owner), dtype=float)
        )
        skip_set  = set(skip)
        skip_idx  = set(network.indices(skip))
        keep_rows = ~isin(obs_owner, list(skip_idx))

        residuals = obs_level - _predict(
            globals_mat = system.globals,
            owner       = obs_owner,
            parameters  = network.solve(skip=skip),
            pass_basis  = system.pass_basis,
            pass_count  = system.count,
            passes      = obs_passes,
            size        = size
        )
        clean = keep_rows.copy()

        for station_index in range(size):
            if station_index in skip_idx:
                continue

            mask = (obs_owner == station_index) & keep_rows

            if int(mask.sum()) >= 5:
                station_res = residuals[mask]
                center      = float(median(station_res))
                spread      = float(median_abs_deviation(station_res, scale="normal"))

                if spread > 1e-4:
                    gross = abs(station_res - center) > GROSS_MAD * spread
                    clean[flatnonzero(mask)[gross]] = False

        train_owner_orig = obs_owner[clean]
        present_stations = sorted(set(train_owner_orig.tolist()))
        station_remap    = {old: new for new, old in enumerate(present_stations)}
        train_size       = len(present_stations)
        train_owner      = array(
            [station_remap[one] for one in train_owner_orig],
            dtype = int
        )
        train_passes_orig = obs_passes[clean]
        present_passes    = unique(train_passes_orig)
        pass_remap        = {int(old): new for new, old in enumerate(present_passes)}
        train_passes      = array(
            [pass_remap[int(one)] for one in train_passes_orig],
            dtype = int
        )
        train_pass_count = len(present_passes)
        train_cross      = system.cross[data][clean]
        train_level      = obs_level[clean]
        train_var        = obs_var[clean]
        train_mult       = system.multiplier[clean]
        train_is_l2      = is_l2[clean]
        train_globals    = system.globals[clean]
        setting_order    = list(Setting)
        setting_lookup   = {one: index for index, one in enumerate(setting_order)}
        train_settings   = (
            zeros(len(train_owner_orig), dtype=int)
            if mode is VarianceMode.GLOBAL
            else array(
                [
                    setting_lookup[Setting.of(system.eras[one][0], settings)]
                    for one in train_owner_orig
                ],
                dtype = int
            )
        )

        active_priors = [
            (station_remap[int(owner)], float(elev), float(sig))
            for owner, elev, sig in zip(
                system.owner[prior],
                system.response[prior],
                system.sigma[prior],
                strict = True
            )
            if int(owner) in station_remap
        ]
        train_prior_owner = array([one[0] for one in active_priors], dtype=int)
        train_prior_elev  = array([one[1] for one in active_priors], dtype=float)
        train_prior_sigma = array([one[2] for one in active_priors], dtype=float)

        has_l2 = bool((train_is_l2 > 0).any())

        if mode is VarianceMode.GLOBAL:
            active_groups = [0]
            initial_vec   = [log(0.04)]
            bounds        = [(log(1e-4), log(0.50))]
        else:
            active_groups = sorted(set(train_settings.tolist()))
            initial_vec   = [log(
                INITIAL_TAU[setting_order[index]]
            ) for index in active_groups]
            bounds = [(log(0.005), log(0.50))] * len(active_groups)

        if has_l2:
            initial_vec.append(log(0.04))
            bounds.append((log(1e-4), log(0.50)))

        def unpack(vector: ndarray) -> tuple[ndarray, float]:
            """
            Unpacks log-scale optimization parameters into setting standard
            deviations and the Level 2 excess standard deviation.
            """
            if mode is VarianceMode.GLOBAL:
                tau0 = exp(float(vector[0]))

                return array([tau0] * len(setting_order), dtype=float), (
                    exp(float(vector[-1])) if has_l2 else 0.0
                )

            group_sd = array([INITIAL_TAU[one] for one in setting_order], dtype=float)

            for pos, group_index in enumerate(active_groups):
                group_sd[group_index] = exp(float(vector[pos]))

            return group_sd, exp(float(vector[-1])) if has_l2 else 0.0

        def objective(vector: ndarray) -> float:
            """
            Evaluates the exact Woodbury Gaussian marginal restricted
            maximum likelihood negative log-likelihood with fixed unshrunk
            pass offset and tilt priors.
            """
            group_sd, l2_sd = unpack(vector)

            return _woodbury_reml(
                cross        = train_cross,
                global_prior = system.global_prior,
                globals_mat  = train_globals,
                is_l2        = train_is_l2,
                level        = train_level,
                multiplier   = train_mult,
                owner        = train_owner,
                pass_count   = train_pass_count,
                passes       = train_passes,
                prior_elev   = train_prior_elev,
                prior_owner  = train_prior_owner,
                prior_sigma  = train_prior_sigma,
                setting_idx  = train_settings,
                size         = train_size,
                tau_groups   = group_sd,
                tau_l2       = l2_sd,
                var_within   = train_var
            )

        result = minimize(
            objective,
            x0     = array(initial_vec, dtype=float),
            bounds = bounds,
            method = "L-BFGS-B"
        )
        if not result.success:
            raise RuntimeError(f"Variance fit did not converge: {result.message}")
        fitted_groups, l2_sd = unpack(result.x)
        group_tau            = frozendict(
            {
                setting: float(fitted_groups[index])
                for index, setting in enumerate(setting_order)
            }
        )

        if mode is VarianceMode.GLOBAL:
            tau0 = float(fitted_groups[0])

            return cls(
                converged = bool(result.success),
                dropped   = int(keep_rows.sum() - clean.sum()),
                group_tau = group_tau,
                kappa     = frozendict({setting: KAPPA_DEFAULT for setting in Setting}),
                mode      = mode,
                nll       = float(result.fun),
                site_tau  = frozendict({station: tau0 for station in system.stations}),
                tau_l2    = float(l2_sd)
            )

        group_row = array(
            [group_tau[Setting.of(
                system.eras[one][0],
                settings
            )] for one in obs_owner],
            dtype = float
        )
        stage1_sig = array_sqrt(obs_var + group_row ** 2 + is_l2 * l2_sd ** 2)
        stage1_net = Network(
            calibrate_priors = network.calibrate_priors,
            changes          = network.changes,
            priors           = network.priors,
            rows             = network.rows.with_columns(Series("scale", stage1_sig)),
            sigma_delta      = network.sigma_delta,
            sigma_half       = network.sigma_half,
            sigma_quad       = network.sigma_quad
        )
        stage1_res = obs_level - _predict(
            globals_mat = system.globals,
            owner       = obs_owner,
            parameters  = stage1_net.solve(skip=skip),
            pass_basis  = system.pass_basis,
            pass_count  = system.count,
            passes      = obs_passes,
            size        = size
        )

        pass_counts   = bincount(obs_passes[clean], minlength=system.count)
        raw_variance  = {}
        station_df    = {}
        grouped_pairs = {setting: [] for setting in Setting}

        for station in system.stations:
            setting = Setting.of(station, settings)

            if station in skip_set:
                continue

            mask = isin(obs_owner, network.indices([station])) & clean
            n    = int(mask.sum())

            if n < 3:
                continue

            leverage = minimum(
                float(degree) / maximum(pass_counts[obs_passes[mask]], 1),
                0.75
            )
            dof = max(
                1.0,
                float(n - len(unique(obs_owner[mask])) - leverage.sum())
            )
            mean_sq = float((stage1_res[mask] ** 2).sum()) / dof
            mean_l2 = float((is_l2[mask] * l2_sd ** 2).mean())
            excess  = max(0.0, mean_sq - float(obs_var[mask].mean()) - mean_l2)
            raw_variance[station] = excess
            station_df[station]   = dof
            grouped_pairs[setting].append((excess, dof))

        kappa_by_group = {}

        for setting, entries in grouped_pairs.items():
            mu2 = group_tau[setting] ** 2

            if len(entries) >= 3 and mu2 > 1e-8:
                variances = array([one[0] for one in entries], dtype=float)
                dofs      = array([one[1] for one in entries], dtype=float)
                emp_var   = float(var(variances, ddof=1))
                samp_var  = float(
                    mean(
                        2.0 * mu2 ** 2 / maximum(dofs, 2.0)
                    )
                )
                between                 = max(emp_var - samp_var, 0.05 * mu2 ** 2)
                kappa_by_group[setting] = float(
                    clip(2.0 * mu2 ** 2 / between, *KAPPA_BOUNDS)
                )
            else:
                kappa_by_group[setting] = KAPPA_DEFAULT

        site_tau = {}

        for station in system.stations:
            setting = Setting.of(station, settings)

            if station in skip_set or station not in raw_variance:
                site_tau[station] = group_tau[setting]
            else:
                dof      = station_df[station]
                strength = kappa_by_group[setting]
                pooled   = (
                    dof * raw_variance[station] + strength * group_tau[setting] ** 2
                ) / (dof + strength)
                site_tau[station] = float(max(sqrt(pooled), FLOOR_SITE))

        return cls(
            converged = bool(result.success),
            dropped   = int(keep_rows.sum() - clean.sum()),
            group_tau = group_tau,
            kappa     = frozendict(kappa_by_group),
            mode      = mode,
            nll       = float(result.fun),
            site_tau  = frozendict(site_tau),
            tau_l2    = float(l2_sd)
        )

    def weighted(self, network: Network) -> Network:
        """
        Returns a copy of `network` whose observation scales combine
        within-pass spread, representation variance, and residual Level 2
        variance in quadrature while leaving `RIDGE_OFFSET` unshrunk.
        """
        system   = network.system
        data     = system.kind == 0
        base_var = system.sigma[data] ** 2
        site_row = array(
            [self.site_tau[system.eras[one][0]] for one in system.owner[data]],
            dtype = float
        )
        is_l2 = (
            (array(network.rows["product"].to_list()) == "l2").astype(float)
            if "product" in network.rows.columns
            else zeros(len(site_row), dtype=float)
        )
        updated = array_sqrt(base_var + site_row ** 2 + is_l2 * self.tau_l2 ** 2)

        return Network(
            calibrate_priors = network.calibrate_priors,
            changes          = network.changes,
            priors           = network.priors,
            rows             = network.rows.with_columns(Series("scale", updated)),
            sigma_delta      = network.sigma_delta,
            sigma_half       = network.sigma_half,
            sigma_quad       = network.sigma_quad
        )


def _predict(
    *,
    globals_mat : ndarray,
    owner       : ndarray,
    parameters  : ndarray,
    pass_basis  : ndarray,
    pass_count  : int,
    passes      : ndarray,
    size        : int
) -> ndarray:
    """
    Evaluates the linear predictor on every observation row from the packed
    parameter vector `parameters`.
    """
    degree = pass_basis.shape[1]
    fitted = parameters[owner] + sum(
        parameters[size + d * pass_count + passes] * pass_basis[:, d]
        for d in range(degree)
    )

    if globals_mat.shape[1] > 0:
        fitted = fitted + globals_mat @ parameters[size + degree * pass_count :]

    return fitted


def _woodbury_reml(
    *,
    cross        : ndarray,
    global_prior : ndarray,
    globals_mat  : ndarray,
    is_l2        : ndarray,
    level        : ndarray,
    multiplier   : ndarray,
    owner        : ndarray,
    pass_count   : int,
    passes       : ndarray,
    prior_elev   : ndarray,
    prior_owner  : ndarray,
    prior_sigma  : ndarray,
    setting_idx  : ndarray,
    size         : int,
    tau_groups   : ndarray,
    tau_l2       : float,
    var_within   : ndarray
) -> float:
    """
    Evaluates the exact Gaussian marginal restricted maximum likelihood
    negative log-likelihood by pass-wise Woodbury elimination, keeping
    `RIDGE_OFFSET` and `RIDGE_TILT` fixed.
    """
    r_diag = (
        var_within + tau_groups[setting_idx] ** 2 + is_l2 * tau_l2 ** 2
    ) / multiplier
    inv_r = 1.0 / r_diag
    k     = globals_mat.shape[1]
    dim   = size + k
    cell  = owner * pass_count + passes

    h00 = bincount(passes, inv_r, minlength=pass_count) + RIDGE_OFFSET ** -2
    h01 = bincount(passes, inv_r * cross, minlength=pass_count)
    h11 = bincount(
        passes,
        inv_r * cross * cross,
        minlength = pass_count
    ) + RIDGE_TILT ** -2
    det = h00 * h11 - h01 * h01

    if (det <= 0).any():
        return 1e30

    active   = bincount(passes, minlength=pass_count) > 0
    logdet_v = (
        float(array_log(r_diag).sum())
        + float(active.sum()) * (2.0 * log(RIDGE_OFFSET) + 2.0 * log(RIDGE_TILT))
        + float(array_log(det[active]).sum())
    )
    e0           = zeros((pass_count, dim), dtype=float)
    e1           = zeros((pass_count, dim), dtype=float)
    e0[:, :size] = bincount(cell, inv_r, minlength=size * pass_count).reshape(
        size,
        pass_count
    ).T
    e1[:, :size] = bincount(
        cell,
        inv_r * cross,
        minlength = size * pass_count
    ).reshape(size, pass_count).T

    for index in range(k):
        e0[:, size + index] = bincount(
            passes,
            inv_r * globals_mat[:, index],
            minlength = pass_count
        )
        e1[:, size + index] = bincount(
            passes,
            inv_r * cross * globals_mat[:, index],
            minlength = pass_count
        )

    r0   = bincount(passes, inv_r * level, minlength=pass_count)
    r1   = bincount(passes, inv_r * cross * level, minlength=pass_count)
    f_r0 = (h11 * r0 - h01 * r1) / det
    f_r1 = (h00 * r1 - h01 * r0) / det

    xvx         = zeros((dim, dim), dtype=float)
    station_idx = arange(size)
    xvx[station_idx, station_idx] = bincount(
        owner,
        inv_r,
        minlength = size
    ) + RIDGE_ELEVATION ** -2
    xvy        = zeros(dim, dtype=float)
    xvy[:size] = bincount(owner, inv_r * level, minlength=size)

    for anchor_owner, elev, sig in zip(
        prior_owner,
        prior_elev,
        prior_sigma,
        strict = True
    ):
        weight = sig ** -2
        xvx[anchor_owner, anchor_owner] += weight
        xvy[anchor_owner]               += weight * elev

    for index in range(k):
        wg = inv_r * globals_mat[:, index]
        xvx[station_idx, size + index] = bincount(owner, wg, minlength=size)
        xvx[size + index, station_idx] = xvx[station_idx, size + index]
        xvy[size + index]              = float((wg * level).sum())

        for other in range(index, k):
            entry = float((wg * globals_mat[:, other]).sum())
            if index == other:
                entry += float(global_prior[index])
            xvx[size + index, size + other] = entry
            xvx[size + other, size + index] = entry

    xvx -= (
        e0.T @ ((h11[:, None] * e0 - h01[:, None] * e1) / det[:, None])
        + e1.T @ ((h00[:, None] * e1 - h01[:, None] * e0) / det[:, None])
    )
    xvy -= e0.T @ f_r0 + e1.T @ f_r1
    xvx  = 0.5 * (xvx + xvx.T)

    try:
        factor = cho_factor(xvx)
    except LinAlgError:
        return 1e30

    return 0.5 * (
        logdet_v
        + 2.0 * float(array_log(diag(factor[0])).sum())
        + float((inv_r * level ** 2).sum() - (r0 * f_r0 + r1 * f_r1).sum())
        + float((prior_elev ** 2 / prior_sigma ** 2).sum())
        - float(cho_solve(factor, xvy) @ xvy)
    )
