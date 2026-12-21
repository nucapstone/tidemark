"""
Exercise the evidence boundary with real frames and a simulated process
status. Results survive only a complete return through the original check.
"""

from json    import dumps
from pathlib import Path
from polars  import DataFrame, Int64, Series, col, lit, read_parquet
from pytest  import MonkeyPatch, mark, param, raises

from tidemark.tooling.repo.verification import (
    Completion, Correction, Rules, selection, verify
)


def captured(folder: Path, status: int = 1):
    """
    One table differs only in a continuous result. The other two are
    identical, with a nonempty key that also appears in the returned record,
    which holds `status` as the exit of the check.
    """
    keys = {}
    for table in ("departures", "jumps", "spreads"):
        keys[table] = ["bin"]
        for side in ("shipped", "live"):
            delta = 0.0000001 if table == "spreads" and side == "live" else 0.0
            DataFrame(
                {
                    "bin"     : ["low", "high"],
                    "mad"     : [0.1 + delta, 0.2],
                    "samples" : [3, 2]
                }
            ).write_parquet(folder / f"Findings.{table}.{side}.parquet")
    (folder / "completed.json").write_text(
        dumps({"returned": status, "calls": {"Findings": keys}}),
        encoding = "utf-8"
    )


def omitted(folder: Path, kept: list[bool]):
    """
    Writes a comparison over four passes that each shipped two observations,
    `kept` flagging the observations the live reduction holds.
    """
    keys         = ["station", "cycle_number", "pass_number", "product"]
    observations = DataFrame(
        {"station": ["a", "a", "b", "b", "c", "c", "d", "d"], "time": range(8)}
    ).with_columns(
        cycle_number = lit(1),
        kept         = Series(kept),
        pass_number  = lit(2),
        product      = lit("l2")
    )
    (folder / "points").mkdir(exist_ok=True)
    observations.write_parquet(folder / "points" / "passes.parquet")
    live = observations.group_by(keys, maintain_order=True).agg(
        samples = col("kept").sum().cast(Int64)
    )
    live.write_parquet(folder / "Comparison.traces.live.parquet")
    live.with_columns(samples=lit(2, Int64)).write_parquet(
        folder / "Comparison.traces.shipped.parquet"
    )
    schemas = {"traces": keys}
    for table in ("residuals", "hourly", "screens"):
        schemas[table] = ["station"]
        for side in ("shipped", "live"):
            live.select("station").write_parquet(
                folder / f"Comparison.{table}.{side}.parquet"
            )
    (folder / "completed.json").write_text(
        dumps({"returned": 1, "calls": {"Comparison": schemas}}),
        encoding = "utf-8"
    )


@mark.parametrize("field, value", [("bin", "renamed"), ("samples", 4), ("mad", 0.101)])
def test_a_different_decision_or_outlier_fails(
    field    : str,
    tmp_path : Path,
    value    : float | str
):
    """
    Asserts that a bin label, a count, and a large change cannot use the
    float limit.
    """
    captured(tmp_path)
    data           = {"bin": ["low", "high"], "mad": [0.1, 0.2], "samples": [3, 2]}
    data[field][0] = value
    DataFrame(data).write_parquet(tmp_path / "Findings.spreads.live.parquet")
    result = verify(
        "measure",
        tmp_path,
        Rules.read(),
        commit = "",
        digest = None,
        status = 1,
        tag    = "2.0.0"
    )
    assert result.verdict == "failed"


@mark.parametrize(
    ("live", "status", "verdict"),
    [
        param(
            DataFrame(
                {"bin": ["high", "low"], "mad": [0.2, 0.1], "samples": [2, 3]}
            ),
            0,
            "exact",
            id = "reordered-rows"
        ),
        param(
            DataFrame(
                {"bin": ["low", "high"], "mad": [0.10000099, 0.2], "samples": [3, 2]}
            ),
            1,
            "numerical",
            id = "just-within-the-limit"
        ),
        param(
            DataFrame(
                {"bin": ["low", "high"], "mad": [0.10000101, 0.2], "samples": [3, 2]}
            ),
            1,
            "failed",
            id = "just-past-the-limit"
        ),
        param(
            DataFrame(
                {"bin": ["low", "high"], "mad": [0.1, 0.2], "samples": [3, 3]}
            ),
            1,
            "failed",
            id = "a-changed-count"
        ),
        param(
            DataFrame(
                {
                    "bin"     : ["low", "high", "new"],
                    "mad"     : [0.1, 0.2, 0.3],
                    "samples" : [3, 2, 1]
                }
            ),
            1,
            "failed",
            id = "an-extra-row"
        ),
        param(
            DataFrame(
                {"bin": ["low"], "mad": [0.1], "samples": [3]}
            ).clear(),
            1,
            "failed",
            id = "an-empty-result"
        )
    ]
)
def test_a_measurement_passes_only_within_its_limits(
    live     : DataFrame,
    status   : int,
    tmp_path : Path,
    verdict  : str
):
    """
    Asserts that reordered rows are accepted on purpose, since each row
    pairs on its key, and that a value past its limit, a changed count, an
    extra row, and an empty table each fail.
    """
    captured(tmp_path, status)
    live.write_parquet(tmp_path / "Findings.spreads.live.parquet")
    result = verify(
        "measure",
        tmp_path,
        Rules.read(),
        commit = "",
        digest = None,
        status = status,
        tag    = "2.0.0"
    )
    assert result.verdict == verdict


@mark.parametrize(
    "absent",
    [
        param("Findings.spreads.live.parquet", id="a-missing-table"),
        param("completed.json", id="a-calculation-that-never-returned")
    ]
)
def test_a_missing_result_is_refused(absent: str, tmp_path: Path):
    """
    Asserts that a check without one of its tables, or without its
    completion record, reaches no verdict.
    """
    captured(tmp_path)
    (tmp_path / absent).rename(tmp_path / "elsewhere")
    with raises(FileNotFoundError):
        verify(
            "measure",
            tmp_path,
            Rules.read(),
            commit = "",
            digest = None,
            status = 1,
            tag    = "2.0.0"
        )


def test_a_record_naming_fewer_tables_is_refused(tmp_path: Path):
    """
    Asserts that a completion record leaving out a table reaches no verdict,
    though every table it names matches.
    """
    captured(tmp_path)
    calls = {"Findings": {"departures": ["bin"], "jumps": ["bin"]}}
    (tmp_path / "completed.json").write_text(
        dumps({"calls": calls, "returned": 0}),
        encoding = "utf-8"
    )
    with raises(ValueError, match="Incomplete Findings tables"):
        verify(
            "measure",
            tmp_path,
            Rules.read(),
            commit = "",
            digest = None,
            status = 0,
            tag    = "2.0.0"
        )


def test_drift_without_completion_is_not_evidence(tmp_path: Path):
    """
    Asserts that frames a crash leaves behind authorize no exception.
    """
    DataFrame({"value": [1]}).write_parquet(tmp_path / "Comparison.traces.live.parquet")
    with raises(FileNotFoundError):
        verify(
            "compare",
            tmp_path,
            Rules.read(),
            commit = "",
            digest = None,
            status = 1,
            tag    = "1.3.0"
        )
    first = Completion(calls={"Comparison": {}}, returned=1)
    with raises(ValueError, match="Incomplete"):
        first.validate_run("compare", 1, "1.4.0")
    with raises(ValueError, match="Incomplete"):
        first.validate_run("compare", 1, "1.3.0")


@mark.parametrize("invalid", [-0.1, float("nan"), float("inf")])
def test_invalid_limits_are_rejected(invalid: float):
    """
    Asserts that a negative, infinite, or undefined limit is rejected.
    """
    policy = Rules.read().model_dump()
    policy["limits"]["height"]["absolute"] = invalid
    with raises(ValueError):
        Rules.model_validate(policy)


def test_measurement_evidence_covers_only_the_observed_selection(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the correction covers only the observed selection, since a
    gauge can gain one observation as another loses one, which neither the
    total count nor a match on one gauge identifies.
    """
    monkeypatch.setattr("tidemark.tooling.repo.verification.platform", "linux")
    captured(tmp_path)
    points = tmp_path / "points"
    points.mkdir()
    point = DataFrame({"cross_track": [12.0, 15.0], "time": [1, 2]})
    point.write_parquet(points / "a.parquet")
    other = points / "b.parquet"
    point.write_parquet(other)
    for side in ("shipped", "live"):
        DataFrame(
            {
                "beyond"  : [0.0, 1.0] if side == "shipped" else [0.0, 0.5],
                "samples" : [3, 1] if side == "shipped" else [2, 2],
                "bin"     : ["a", "b"]
            }
        ).write_parquet(tmp_path / f"Findings.departures.{side}.parquet")
    rules = Rules.read().model_dump()
    rules["erratum"].update(
        selections = {"measure": selection(points)},
        reference  = {"departures": {"beyond": {1: 0.5}, "samples": {0: 2, 1: 2}}}
    )
    policy = Rules.model_validate(rules)

    def verdict() -> str:
        """
        Verify the original nonzero measurement exit against the same rule.
        """
        return verify(
            "measure",
            tmp_path,
            policy,
            commit = policy.erratum.commit,
            digest = policy.erratum.data_digest,
            status = 1,
            tag    = "1.3.0"
        ).verdict

    assert verdict() == "erratum"
    point.with_columns(time=Series([1, 3])).write_parquet(other)
    with raises(ValueError, match="selection"):
        verdict()
    point[[0, 0]].write_parquet(other)
    with raises(ValueError, match="Repeated observation"):
        verdict()
    point.write_parquet(other)
    DataFrame(
        {"beyond": [0.0, 0.5000001], "bin": ["a", "b"], "samples": [2, 2]}
    ).write_parquet(tmp_path / "Findings.departures.live.parquet")
    assert verdict() == "failed"
    monkeypatch.setattr("tidemark.tooling.repo.verification.platform", "darwin")
    with raises(ValueError, match="source"):
        verdict()


@mark.parametrize("name", ["samples", "mad", "unknown"])
def test_only_known_nonkey_measurements_can_be_listed_once(name: str):
    """
    Asserts that the rules reject a count column, a repeated column, and a
    misspelled column.
    """
    policy            = Rules.read().model_dump()
    height            = policy["limits"]["height"]
    height["columns"] = height["columns"] | {
        "traces": (*height["columns"]["traces"], name)
    }
    with raises(ValueError):
        Rules.model_validate(policy)


def test_selection_is_independent_of_row_order_but_not_of_membership(tmp_path: Path):
    """
    Pins that row order leaves the selection digest unchanged, whereas a
    swap of observations, which keeps the count, changes it.
    """
    path  = tmp_path / "passes.parquet"
    frame = DataFrame({"kept": [True, False], "latitude": [43.0, 44.0], "time": [1, 2]})
    frame.write_parquet(path)
    digest = selection(tmp_path)
    frame.reverse().write_parquet(path)
    assert selection(tmp_path) == digest
    frame.with_columns(frame["kept"].reverse()).write_parquet(path)
    assert selection(tmp_path) != digest
    frame.with_columns(frame["latitude"].reverse()).write_parquet(path)
    assert selection(tmp_path) != digest


def test_the_correction_binds_the_source_and_the_actual_points(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the correction binds the commit, the data digest, and the
    selected points, so a matching count does not rescue the wrong point, an
    extra omission, or another snapshot, and a fourth pass stays outside it.
    """
    monkeypatch.setattr("tidemark.tooling.repo.verification.platform", "linux")
    frame = DataFrame(
        {
            "cycle_number" : [1, 1, 1, 1],
            "pass_number"  : [2, 2, 2, 2],
            "product"      : ["l2", "l2", "l2", "l2"],
            "station"      : ["a", "b", "c", "d"]
        }
    )
    points = tmp_path / "points"
    points.mkdir()
    samples = frame.with_columns(kept=True, time=frame["pass_number"])
    samples.write_parquet(points / "passes.parquet")
    traces = tmp_path / "Comparison.traces.live.parquet"
    frame.with_columns(samples=Series([1, 1, 1, 1])).write_parquet(traces)
    before = frame.with_columns(samples=Series([2, 2, 2, 1]))
    before.write_parquet(tmp_path / "Comparison.traces.shipped.parquet")
    schemas = {"traces": ["station", "cycle_number", "pass_number", "product"]}
    for table in ("residuals", "hourly", "screens"):
        schemas[table] = ["station"]
        for side in ("shipped", "live"):
            frame.write_parquet(tmp_path / f"Comparison.{table}.{side}.parquet")
    (tmp_path / "completed.json").write_text(
        dumps({"returned": 1, "calls": {"Comparison": schemas}}),
        encoding = "utf-8"
    )
    commit = "a" * 40
    digest = "sha256:" + "b" * 64
    rule   = Correction(
        commit      = commit,
        data_digest = digest,
        original    = {},
        reference   = {"traces": {"samples": {0: 1, 1: 1, 2: 1}}},
        selections  = {"compare": selection(points, traces=traces)},
        tag         = "1.3.0"
    )
    policy = Rules.read().model_copy(update={"erratum": rule})

    def verdict(snapshot: str, source: str) -> str:
        """
        Return the verdict for these inputs.
        """
        return verify(
            "compare",
            tmp_path,
            policy,
            commit = source,
            digest = snapshot,
            status = 1,
            tag    = "1.3.0"
        ).verdict

    assert verdict(digest, commit) == "erratum"
    with raises(ValueError, match="source"):
        verdict(digest, "c" * 40)
    with raises(ValueError, match="source"):
        verdict("sha256:" + "d" * 64, commit)
    samples.with_columns(time=3).write_parquet(points / "passes.parquet")
    with raises(ValueError, match="selection"):
        verdict(digest, commit)
    samples.write_parquet(points / "passes.parquet")
    (
        frame.with_columns(samples=Series([2, 2, 2, 2]))
             .write_parquet(tmp_path / "Comparison.traces.shipped.parquet")
    )
    assert verdict(digest, commit) == "failed"


@mark.parametrize(
    "kept",
    [
        param(
            [False, True, True, False, True, False, True, True],
            id = "a-different-missing-observation"
        ),
        param(
            [True, False, True, False, True, False, True, False],
            id = "a-fourth-pass-losing-one"
        ),
        param(
            [True, False, True, False, True, True, True, False],
            id = "the-right-count-from-another-pass"
        )
    ]
)
def test_the_correction_covers_only_its_own_observations(
    kept        : list[bool],
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that reordered rows are accepted on purpose, since each row
    pairs on its key, whereas another missing observation, a fourth pass
    losing one, and the same count taken from another pass are each refused.
    """
    monkeypatch.setattr("tidemark.tooling.repo.verification.platform", "linux")
    omitted(tmp_path, [True, False, True, False, True, False, True, True])
    points = tmp_path / "points"
    traces = tmp_path / "Comparison.traces.live.parquet"
    rule   = Correction(
        commit      = "a" * 40,
        data_digest = "sha256:" + "b" * 64,
        original    = {},
        reference   = {"traces": {"samples": {0: 1, 1: 1, 2: 1}}},
        selections  = {"compare": selection(points, traces=traces)},
        tag         = "1.3.0"
    )
    policy = Rules.read().model_copy(update={"erratum": rule})

    def verdict() -> str:
        """
        Verify the capture against the audited rows.
        """
        return verify(
            "compare",
            tmp_path,
            policy,
            commit = rule.commit,
            digest = rule.data_digest,
            status = 1,
            tag    = "1.3.0"
        ).verdict

    for path in (
        points / "passes.parquet",
        traces,
        tmp_path / "Comparison.traces.shipped.parquet"
    ):
        read_parquet(path).reverse().write_parquet(path)
    assert verdict() == "erratum"
    omitted(tmp_path, kept)
    with raises(ValueError, match="selection"):
        verdict()


def test_the_tag_exit_is_distinct_from_a_verified_numeric_result(tmp_path: Path):
    """
    Pins that a numerical verdict keeps the check's nonzero exit beside it,
    and that a run without its correction or its completion is refused.
    """
    captured(tmp_path)
    rules  = Rules.read()
    result = verify(
        "measure",
        tmp_path,
        rules,
        commit = "",
        digest = None,
        status = 1,
        tag    = "2.0.0"
    )
    assert result.verdict == "numerical"
    assert result.exact_exit == 1
    assert 0 < result.max_deltas["spreads.mad"] < 1e-6
    with raises(ValueError, match="No audited correction"):
        verify(
            "measure",
            tmp_path,
            rules.model_copy(update={"erratum": None}),
            commit = "",
            digest = None,
            status = 1,
            tag    = "1.3.0"
        )
    with raises(ValueError, match="Incomplete"):
        verify(
            "measure",
            tmp_path,
            rules,
            commit = "",
            digest = None,
            status = 137,
            tag    = "2.0.0"
        )
