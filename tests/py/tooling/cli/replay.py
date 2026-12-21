"""
Pins the `tidemark replay` command, covering the steps it runs in turn
under the variables naming the replay, the verdict it prints, and the
sites it serves once every step passes, with every command answered by
`pytest-subprocess` and the clone and the server stood in for, so no test
clones, builds, or serves anything.
"""

from common.cli    import invoke
from common.clones import ambiguous_checkout
from os            import EX_TEMPFAIL
from pathlib       import Path
from pytest                       import (
    CaptureFixture, FixtureRequest, MonkeyPatch, fixture, mark, param, raises
)
from pytest_subprocess            import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from subprocess import CalledProcessError
from threading  import Event

from tidemark.tooling.cli.replay   import replay
from tidemark.tooling.repo.clones  import Clone
from tidemark.tooling.repo.replays import Check, Checked, Replay, ReplayScope

pytestmark = mark.reads("src/tidemark")

SERVED = ["http://127.0.0.1:4173/", "http://127.0.0.1:4174/"]
STEPS  = ("seed", "check", "build", "compare")


@fixture
def asked(
    failed      : list[str],
    monkeypatch : MonkeyPatch,
    request     : FixtureRequest,
    unfed       : int
) -> list[str]:
    """
    Stands in for `Replay.prepare` and `Replay.install`, for `Replay.serve`,
    serving the addresses a case names through an indirect parameter,
    or `SERVED`, and none where a port is taken, for `Replay.vacant`,
    finding every port free where `serve` would serve on some, and for
    `Replay.failed`, which reads the checks `failed` names as failing,
    and for `Replay.unfed`, counting the differing files feeding no visual
    `unfed` names.

    Returns:
        What the stand-ins were asked to do, in order.
    """
    asked = []
    monkeypatch.setattr(
        Replay,
        "install",
        lambda replayed, *, abort=None: asked.append("install")
    )
    monkeypatch.setattr(Replay, "prepare", lambda replayed: asked.append("prepare"))
    monkeypatch.setattr(
        Replay,
        "serve",
        lambda replayed: asked.append("serve") or getattr(request, "param", SERVED)
    )
    monkeypatch.setattr(Replay, "failed", property(lambda replayed: failed))
    monkeypatch.setattr(
        Replay,
        "failed_checks",
        property(
            lambda replayed: {
                name: Check(
                    command = f"mise run {name}",
                    lines   = [f"{name} boom"],
                    passed  = False
                )
                for name in failed
            }
        )
    )
    monkeypatch.setattr(Replay, "unfed", property(lambda replayed: unfed))
    monkeypatch.setattr(
        Replay,
        "vacant",
        lambda replayed: asked.append("vacant") or bool(
            getattr(request, "param", SERVED)
        )
    )

    return asked


@fixture
def failed(request: FixtureRequest) -> list[str]:
    """
    Reads the checks a case names as failing through an indirect parameter,
    or none.
    """
    return getattr(request, "param", [])


@fixture
def unfed(request: FixtureRequest) -> int:
    """
    Reads how many differing files feed no visual through an indirect
    parameter, or none.
    """
    return getattr(request, "param", 0)


def stepping(
    fp      : FakeProcess,
    failing : str | None = None,
    named   : list[tuple[str, str]] | None = None
):
    """
    Answers each step the command runs through `fp`, the step `failing`
    names exiting 1, adding to `named` the directory and the tag each step's
    variables name the replay by.
    """
    for step in STEPS:
        fp.register(
            ["mise", "run", f"site:replay:{step}"],
            callback = lambda process: None if named is None else named.append(
                (
                    process.kwargs["env"]["REPLAYED"],
                    process.kwargs["env"]["REPLAYED_TAG"]
                )
            ),
            returncode = int(step == failing)
        )


@mark.parametrize(
    "tag, failing, asked, ran, status",
    [
        param("1.1.0", None, SERVED, STEPS, 0, id="every step"),
        param("1.1.0", "check", SERVED, STEPS[:2], 1, id="check failing"),
        param("1.1.0", None, [], STEPS, EX_TEMPFAIL, id="port taken"),
        param(None, None, SERVED, STEPS, 0, id="working tree")
    ],
    indirect = ["asked"]
)
def test_the_replay_runs_each_step_in_turn_and_serves_once_every_step_passes(
    asked   : list[str],
    failing : str | None,
    fp      : FakeProcess,
    ran     : tuple[str, ...],
    status  : int,
    tag     : str | None
):
    """
    Asserts that the command prepares the clone, runs the seed while the
    clone installs, then each other step in turn, each under the variables
    naming the replay's directory and tag, stops at the first step that
    fails exiting 1, and serves both sites once every step passes, exiting
    75 where a port taken leaves it serving neither.
    """
    named = []
    stepping(fp, failing, named)

    assert (
        replay(tag),
        [
            call[2].removeprefix("site:replay:")
            for call in fp.calls if call[:2] == ["mise", "run"]
        ]
    ) == (status, list(ran))
    assert asked == ["prepare", "install", *(["serve"] if failing is None else [])]
    assert set(named) == {(str(Replay(tag=tag).directory), tag or "")}


@mark.usefixtures("asked")
def test_the_replay_installs_while_the_seed_runs(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the command installs the clone's toolchain and packages
    while the seed still runs, rather than once it ends.
    """
    installed = Event()
    seeded    = []
    fp.register(
        ["mise", "run", "site:replay:seed"],
        callback = lambda process: seeded.append(installed.wait(timeout=10))
    )
    stepping(fp)

    def install(replayed: Replay, *, abort: Event | None = None):
        """
        Stands in for the install, marking it done only once the seed has
        started.
        """
        if fp.call_count(["mise", "run", "site:replay:seed"]):
            installed.set()

    def exited(process: FakePopen, *raised: object):
        """
        Waits for the stand-in seed as its `with` block ends, as `Popen`
        waits for its process there.
        """
        process.wait()

    monkeypatch.setattr(FakePopen, "__exit__", exited)
    monkeypatch.setattr(Replay, "install", install)

    assert replay("1.1.0") == 0
    assert seeded == [True]


@mark.usefixtures("asked")
def test_the_replay_stops_at_a_failed_seed_exiting_1(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the command runs no step after a seed that exits 1.
    """
    stepping(fp, "seed")

    def exited(process: FakePopen, *raised: object):
        """
        Waits for the stand-in seed as its `with` block ends, as `Popen`
        waits for its process there.
        """
        process.wait()

    monkeypatch.setattr(FakePopen, "__exit__", exited)

    assert replay("1.1.0") == 1
    assert fp.call_count(["mise", "run", "site:replay:check"]) == 0


@mark.parametrize(
    "failed, unfed, tag, status, verdict",
    [
        param([], 0, "1.1.0", 0, "Replay of 1.1.0 passed every check", id="passing"),
        param(
            ["render", "snapshots"],
            0,
            "1.1.0",
            1,
            "Replay of 1.1.0 failed: render, snapshots",
            id = "failing"
        ),
        param(
            [],
            0,
            None,
            0,
            "Replay of the working tree passed every check",
            id = "working tree"
        ),
        param(
            [],
            1204,
            "1.1.0",
            0,
            "Replay of 1.1.0 passed every check, and 1,204 files that differ feed no "
            "visual",
            id = "files feeding no visual"
        )
    ],
    indirect = ["failed", "unfed"]
)
def test_the_replay_prints_its_verdict_before_serving_and_exits_1_on_a_failed_check(
    asked   : list[str],
    capsys  : CaptureFixture[str],
    failed  : list[str],
    fp      : FakeProcess,
    status  : int,
    tag     : str | None,
    verdict : str
):
    """
    Asserts that once every step passes, the command prints whether every
    check passed, naming each that failed and counting the differing files
    that feed no visual, serves both sites whatever the checks found, and
    exits 1 where a check failed.
    """
    stepping(fp)

    assert replay(tag) == status
    assert capsys.readouterr().out.splitlines() == [verdict]
    assert asked == ["prepare", "install", "serve"]


@mark.parametrize(
    "verdicts, said",
    [
        param(("exact", "numerical"), "within numerical limits", id="within limits"),
        param(
            ("numerical", "erratum"),
            "with the audited correction",
            id = "correction"
        )
    ]
)
@mark.usefixtures("asked")
def test_the_replay_names_how_its_tables_passed(
    capsys      : CaptureFixture[str],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    said        : str,
    verdicts    : tuple[str, str]
):
    """
    Asserts that a replay whose tables pass short of an exact match
    says whether they passed within numerical limits or with the audited
    correction, naming the correction where both apply.
    """
    checks = {
        name: {"verdict": verdict}
        for name, verdict in zip(
            (Checked.COMPARE, Checked.MEASURE),
            verdicts,
            strict = True
        )
    }
    monkeypatch.setattr(
        Replay,
        "verification",
        property(lambda replayed: {"checks": checks})
    )
    stepping(fp)

    assert replay("1.1.0") == 0
    assert capsys.readouterr().out.splitlines() == [f"Replay of 1.1.0 passed {said}"]


@mark.parametrize(
    "asked, status",
    [param(SERVED, 0, id="ports free"), param([], EX_TEMPFAIL, id="port taken")],
    indirect = ["asked"]
)
def test_the_replay_stops_at_its_verdict_under_check(
    asked  : list[str],
    fp     : FakeProcess,
    status : int
):
    """
    Asserts that under `--check` the command checks the ports it would serve
    on once it prints its verdict and exits, serving nothing and exiting 75
    where another process holds a port.
    """
    stepping(fp)

    assert invoke("replay", "1.1.0", "--check").code == status
    assert asked == ["prepare", "install", "vacant"]


def test_from_oci_rejects_a_site_only_replay(asked: list[str], fp: FakeProcess):
    """
    Asserts that --only site cannot skip a requested OCI seed.
    """
    assert invoke("replay", "1.2.0", "--from-oci", "--only", "site").code == 1
    assert not asked
    assert not fp.calls


@mark.usefixtures("data")
def test_the_replay_reports_ambiguous_manifests_before_seeding(
    capsys      : CaptureFixture[str],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a staged catalog replay reports both manifests on stderr
    and exits 1 before starting any replay step.
    """
    monkeypatch.setattr(Clone, "checkout", staticmethod(ambiguous_checkout))

    result = invoke(
        "replay",
        "--from",
        str(tmp_path),
        "--from-oci",
        "--only",
        "catalog"
    )
    assert result.code == 1
    captured = capsys.readouterr()
    assert captured.err.strip() == "both SWOT package layouts contain parts.json"
    assert not captured.out
    assert not fp.calls


@mark.parametrize("failed", [[Checked.CATALOG]], indirect=True)
def test_the_replay_prints_failing_check_lines_directly(
    asked  : list[str],
    capsys : CaptureFixture[str],
    fp     : FakeProcess
):
    """
    Asserts that when any check fails, `tidemark replay` prints its command
    and `Check.lines` directly to stderr.
    """
    stepping(fp)

    assert replay("2.0.0", check=True, only=ReplayScope.CATALOG) == 1
    captured = capsys.readouterr()
    assert "Replay of 2.0.0 failed: catalog" in captured.out
    assert "catalog boom" in captured.err


def test_from_oci_without_a_tag_or_staging_exits_1_starting_nothing(
    asked  : list[str],
    capsys : CaptureFixture[str],
    fp     : FakeProcess
):
    """
    Asserts that `--from-oci` naming neither a tag nor `--from` exits 1
    naming why, preparing no clone and running no step, since a replay of
    the working tree reads the local store.
    """
    assert (replay(oci=True), asked) == (1, [])
    assert not fp.calls
    assert "--from-oci replays a tag or a --from staging directory" in (
        capsys.readouterr().err
    )


@mark.parametrize(
    "oci, flagged",
    [param(True, "1", id="from-oci"), param(False, "", id="default")]
)
def test_the_replay_forwards_from_oci_in_environment(
    asked   : list[str],
    flagged : str,
    fp      : FakeProcess,
    oci     : bool
):
    """
    Asserts that `--from-oci` passes `REPLAYED_OCI` to each replay step, and
    leaves it empty otherwise.
    """
    seen: list[str] = []
    for step in STEPS:
        fp.register(
            ["mise", "run", f"site:replay:{step}"],
            callback = lambda process: seen.append(
                process.kwargs["env"]["REPLAYED_OCI"]
            )
        )

    assert replay("1.2.0", check=True, oci=oci) == 0
    assert set(seen) == {flagged}


def test_the_replay_fails_fast_when_install_raises(
    capsys      : CaptureFixture[str],
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that an install failure terminates the concurrent seed process
    and exits 1 cleanly.
    """
    monkeypatch.setattr(Replay, "prepare", lambda replayed: None)

    def _boom(replayed: Replay, *, abort: Event | None = None):
        raise CalledProcessError(1, ["mise", "install"])

    monkeypatch.setattr(Replay, "install", _boom)
    stepping(fp)

    assert replay("2.0.0", check=True) == 1
    assert "Replay install failed" in capsys.readouterr().err


def test_the_replay_forwards_from_staging_in_environment(
    asked    : list[str],
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that `--from <staging>` passes `REPLAYED_FROM` to replay steps.
    """
    seen: list[str] = []
    for step in STEPS:
        fp.register(
            ["mise", "run", f"site:replay:{step}"],
            callback = lambda process: seen.append(
                process.kwargs["env"]["REPLAYED_FROM"]
            )
        )

    assert replay(check=True, source=tmp_path) == 0
    assert set(seen) == {str(tmp_path)}


def test_the_replay_only_data_skips_build_compare_and_serve(
    asked : list[str],
    fp    : FakeProcess
):
    """
    Asserts that `--only catalog`, `--only schedule`, and `--only data` run
    `seed` and `check` alone, skipping `build`, `compare`, and `serve`.
    """
    stepping(fp)

    assert replay("2.0.0", only=ReplayScope.CATALOG) == 0
    assert [
        call[2].removeprefix("site:replay:")
        for call in fp.calls
        if call[:2] == ["mise", "run"]
    ] == ["seed", "check"]
    assert asked == ["prepare", "install"]


def test_the_replay_terminates_slow_seed_and_propagates_unexpected_install_error(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that when `install` raises while `site:replay:seed` is still
    running, `replay` terminates the seeding subprocess, and re-raises
    non-`CalledProcessError` exceptions.
    """
    from time import sleep

    monkeypatch.setattr(Replay, "prepare", lambda replayed: None)

    def _slow_seed(process: object):
        sleep(0.2)

    def _boom_runtime(replayed: Replay, *, abort: Event | None = None):
        sleep(0.06)
        raise RuntimeError("unexpected boom")

    monkeypatch.setattr(Replay, "install", _boom_runtime)
    fp.register(["mise", "run", "site:replay:seed"], callback=_slow_seed)

    with raises(RuntimeError, match="unexpected boom"):
        replay("2.0.0", check=True)
