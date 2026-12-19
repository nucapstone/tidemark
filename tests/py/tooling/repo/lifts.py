"""
Pins what each manager reads out of its own report and writes
into a checkout, with every command a manager runs answered by
`pytest-subprocess` but the task listing, which mise reads from the
scratch checkout, the lockfile `uv pip compile` writes answered through
the `compiled` fixture, and every audit's advisories posed in memory, as
`tests/py/tooling/repo/registries.py` reads them through the audits' own
commands, beside the rule a lift crosses a major version by, the order a
write runs its steps in, and the attempts a trial makes in a scratch clone,
whose environment `tests/py/tooling/repo/clones.py` pins.
"""

from common.tasks import Compiler, TreeWriter
from datetime     import UTC, datetime, timedelta
from json         import dumps, loads
from pathlib      import Path
from pytest            import (
    CaptureFixture, FixtureRequest, MonkeyPatch, fixture, mark, param, raises
)
from pytest_subprocess            import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from rich.console                 import Console
from subprocess   import CalledProcessError
from time_machine import TimeMachineFixture

from tidemark.tooling.repo.clones     import Clone
from tidemark.tooling.repo.lifts      import (
    Actions, Attempt, Lift, Lifts, Packages, Requirements, Site, Tools, Trial, Waiting
)
from tidemark.tooling.repo.registries import Advisory, Vulnerability

pytestmark = mark.reads()
CLONE      = ["git", "clone", "--quiet", "--shared", ".", FakeProcess.any(max=1, min=1)]
DRY        = [
    "uv", "lock", "--color", "never", "--dry-run", "--no-locked", "--upgrade"
]
LISTING  = ["mise", "tasks", "ls", FakeProcess.any()]
AGE      = "--minimum-release-age=259200"
MANIFEST = {
    "catalog"         : {"vite": "8.3.0"},
    "devDependencies" : {"katex": "0.18.2", "vite": "catalog:"},
    "overrides"       : {"katex": "0.18.2"}
}

BUN_OUTDATED = [
    "bun", "outdated", "--filter=tidemark", "--filter=@tidemark/site-tests", AGE
]
UPDATE = ["bun", "update", "--ignore-scripts", "--lockfile-only", AGE]

NOW   = datetime(2026, 10, 6, 12, tzinfo=UTC)
BAR   = "\N{BOX DRAWINGS LIGHT VERTICAL}"
EMPTY = (
    "| Package | Current | Update | Latest |\n"
    "|---------|---------|--------|--------|\n"
)
OUTDATED = ["mise", "outdated", "--bump", "--json"]
PINACT   = ["pinact", "run", "--update", "--min-age", "3"]
PINNED   = "a" * 40
PIPED    = (
    "bun outdated v1.4.4 (38afee6c8)\n"
    "|---------------------------------------------|\n"
    "| Package         | Current | Update | Latest |\n"
    "|-----------------|---------|--------|--------|\n"
    "| vite (dev)      | 8.3.0   | 8.3.0  | 8.3.3  |\n"
    "|---------------------------------------------|\n"
)
TARGET = "b" * 40

COLORED = (
    "\x1b[1mbun outdated\x1b[0m\n"
    f"{BAR} \x1b[34mPackage\x1b[0m {BAR} Current {BAR} Update {BAR} Latest {BAR}\n"
    "├─────────┼─────────┤\n"
    f"{BAR} vite\x1b[2m (dev)\x1b[0m {BAR} 8.3.0 {BAR} 8.3.0 "
    f"{BAR} 8.3.\x1b[32m3\x1b[0m {BAR}\n"
)


def lift(
    name     : str        = "cyclopts",
    *,
    current  : str | None      = "4.25.2",
    home     : str             = "uv.lock",
    newest   : str | None      = "5.1.1",
    released : datetime | None = None
) -> Lift:
    """
    Poses one lift of a package `uv.lock` pins, unless `home` names another
    file.

    Returns:
        The lift of `name` from `current` to `newest`, published at
        `released` where a case names a time.
    """
    return Lift(
        current  = current,
        home     = home,
        name     = name,
        newest   = newest,
        released = released
    )


def vulnerability(
    *fixes   : str,
    identity : str = "GHSA-1",
    name     : str = "cyclopts",
    version  : str = "4.25.2"
) -> Vulnerability:
    """
    Poses one advisory `uv audit` reports against the package `name` at
    `version`, which default to the package and the version the `lift`
    helper poses a lift from.

    Returns:
        The advisory `identity`, which each of `fixes` fixes.
    """
    return Vulnerability.model_validate(
        {
            "id"           : identity,
            "aliases"      : [],
            "dependency"   : {"name": name, "version": version},
            "fix_versions" : list(fixes)
        }
    )


@fixture
def scratch() -> Path:
    """
    Reads the directory scratch clones sit under, which the autouse
    `environment` fixture points at an empty directory the test owns.

    Returns:
        That directory.
    """
    return Clone.scratch()


@fixture
def windowed(fp: FakeProcess, tree: TreeWriter) -> Path:
    """
    Writes the three-day window `.mise/config.toml` sets, which `pinact`
    reads as its `--min-age`, and answers the token `gh` holds.

    Returns:
        The root of the checkout holding that config.
    """
    fp.register(["gh", "auth", "token"], occurrences=2, stdout="secret\n")
    return tree(
        ".mise/config.toml",
        '[settings]\nminimum_release_age = "3d"\n'
    ).parents[1]


@fixture
def stepped(fp: FakeProcess, request: FixtureRequest) -> list[FakePopen]:
    """
    Answers through `fp` the steps an attempt runs inside its clone, meaning
    the clone's write whatever it holds back, the rebuild of `.venv`, and
    `mise verify`, each printing its name and exiting on its status in the
    indirect parameter a case names, or on 0 where it names none.

    Returns:
        The list each step's process joins as it runs.
    """
    ran   = []
    steps = {
        "write"  : ["mise", "run", "lock:lift", "--", "--write", fp.any()],
        "venv"   : ["mise", "x", "--", "uv", "venv", "--clear", "--quiet"],
        "verify" : ["mise", "run", "repo:verify"]
    }
    for (step, argv), returncode in zip(
        steps.items(),
        getattr(request, "param", (0, 0, 0)),
        strict = True
    ):
        fp.register(
            argv,
            callback   = ran.append,
            returncode = returncode,
            stdout     = f"{step} ran\n"
        )
    return ran


@mark.parametrize(
    "current, newest, major",
    [
        param("4.25.2", "5.1.1", True, id="a major release"),
        param("0.33.1", "0.34.0", True, id="a minor release below 1.0"),
        param("0.0.4", "0.0.5", True, id="a patch release below 0.1"),
        param("26.9.0", "26.10.0", False, id="a minor release"),
        param("2026.7.0", "2026.9.0", False, id="a calendar release"),
        param("v5.0.1", "v5.1.1", False, id="a tag opening on v"),
        param(None, "1.45.0", False, id="an added package"),
        param("1.2.3", None, False, id="a dropped package"),
        param(PINNED, "v5.1.1", False, id="a commit no tag names")
    ]
)
def test_a_lift_crosses_a_major_version_where_its_left_most_non_zero_part_moves(
    current : str | None,
    major   : bool,
    newest  : str | None
):
    """
    Asserts that a lift crosses a major version where the left-most non-zero
    part of the version changes, as a caret range in npm's semver reads it,
    and that a lift naming no version on either side crosses none.
    """
    assert lift(current=current, newest=newest).major is major


@mark.parametrize(
    "posed, advisory, cleared",
    [
        param(lift(), vulnerability("5.0.0"), True, id="a fix between the versions"),
        param(lift(), vulnerability("5.1.1"), True, id="a fix at the newest version"),
        param(
            lift(),
            vulnerability("5.2.0"),
            False,
            id = "a fix past the newest version"
        ),
        param(
            lift(),
            vulnerability("4.25.2"),
            False,
            id = "a fix at the current version"
        ),
        param(lift(), vulnerability(), False, id="no fix at all"),
        param(
            lift(),
            vulnerability("5.0.0", version="4.25.1"),
            False,
            id = "another version of the package"
        ),
        param(
            lift(current=None),
            vulnerability("5.0.0"),
            False,
            id = "an added package"
        ),
        param(
            lift(newest=None),
            vulnerability("5.0.0"),
            False,
            id = "a dropped package"
        )
    ]
)
def test_a_lift_clears_an_advisory_whose_fix_it_reaches(
    advisory : Vulnerability,
    cleared  : bool,
    posed    : Lift
):
    """
    Asserts that a lift clears an advisory against its package at its
    current version where one fixed version sits above the current version
    and at or below the newest one.
    """
    assert posed.cleared(advisory) is cleared


@mark.parametrize(
    "posed, cells",
    [
        param(
            lift().model_copy(
                update = {
                    "clears"   : ("GHSA-1", "GHSA-2"),
                    "released" : NOW - timedelta(days=5, hours=3)
                }
            ),
            ("cyclopts", "uv.lock", "4.25.2", "5.1.1", "yes", "5", "GHSA-1, GHSA-2"),
            id = "a dated major lift clearing two advisories"
        ),
        param(
            lift(current=None, name="opentelemetry-api", newest="1.45.0"),
            ("opentelemetry-api", "uv.lock", "none", "1.45.0", "", "", ""),
            id = "an undated added package"
        )
    ]
)
def test_a_lift_writes_its_row(
    cells        : tuple[str, ...],
    posed        : Lift,
    time_machine : TimeMachineFixture
):
    """
    Asserts the row a lift takes in the table, naming its age in whole days
    since its newest release, and leaving a cell empty where the lift has
    nothing to name in it.
    """
    time_machine.move_to(NOW, tick=False)

    assert posed.cells == cells


@mark.parametrize(
    "posed, rebuilds",
    [
        param(
            lift(home=".mise/config.toml", name="python"),
            True,
            id = "the python tool"
        ),
        param(lift(name="python"), False, id="a package named python"),
        param(lift(), False, id="another package")
    ]
)
def test_the_lift_rebuilds_the_environment_where_it_moves_the_interpreter(
    posed    : Lift,
    rebuilds : bool
):
    """
    Asserts that the lift reads as rebuilding `.venv` only where it moves
    the `python` tool `.mise/config.toml` pins, the interpreter `.venv` is
    built on.
    """
    assert Lifts(found=(Tools(lifts=(posed,)),)).rebuilds is rebuilds


def test_a_lockfile_the_dry_run_moves_nothing_in_reports_no_lift(
    compiled    : Compiler,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a lockfile uv's dry run moves nothing in reports no lift,
    the lockfile `uv pip compile` writes for no requirement pinning nothing.
    """
    fp.register(DRY, stderr="Resolved 106 packages in 1ms\n")
    compiled(flags=("--no-deps",))
    monkeypatch.setattr(Vulnerability, "audited", classmethod(lambda cls, *scope: []))

    assert Packages.reported("uv.lock") == []


def test_a_site_release_inside_the_window_makes_no_lift_and_the_newest_older_one_does(
    fp           : FakeProcess,
    monkeypatch  : MonkeyPatch,
    time_machine : TimeMachineFixture
):
    """
    Asserts that Bun's star leaves the older lift in place and the report
    lists each newer stable release through the true latest once, even when
    both workspaces share the pin. A release Bun dates nowhere can still
    appear where only the zero-age report names it.
    """
    time_machine.move_to(NOW, tick=False)
    aged   = NOW - timedelta(days=4)
    inside = NOW - timedelta(days=1)
    fp.register(
        BUN_OUTDATED,
        stdout = f"{EMPTY}| vite (dev) | 8.2.9 | 8.2.9 | 8.3.1 * |\n"
        "| vite | 8.2.9 | 8.2.9 | 8.3.1 * |\n"
    )
    fp.register(
        [*BUN_OUTDATED[:-1], "--minimum-release-age=0"],
        stdout = f"{EMPTY}| katex | 0.18.2 | 0.18.2 | 0.19.0 |\n"
        "| vite | 8.2.9 | 8.2.9 | 8.3.3 |\n"
    )
    fp.register(
        ["bun", "info", "vite", "time", "--json"],
        stdout = dumps(
            {
                "8.2.10"       : inside.isoformat(),
                "8.3.1"        : aged.isoformat(),
                "8.3.2"        : inside.isoformat(),
                "8.3.2-next.1" : inside.isoformat(),
                "8.3.2-rc.1"   : inside.isoformat(),
                "8.3.3"        : NOW.isoformat(),
                "9.0.0"        : NOW.isoformat(),
                "created"      : aged.isoformat(),
                "modified"     : NOW.isoformat()
            }
        )
    )
    fp.register(
        ["bun", "info", "katex", "time", "--json"],
        stdout = dumps({"0.18.1": aged.isoformat()})
    )
    monkeypatch.setattr(Advisory, "audited", classmethod(lambda cls, folder: {}))

    report = Site.read()
    assert report.lifts == (
        lift(
            current  = "8.2.9",
            home     = "docs/package.json",
            name     = "vite",
            newest   = "8.3.1",
            released = aged
        ),
    )
    assert [(row.pin.name, row.pin.newest, row.eligible) for row in report.waiting] == [
        ("vite", "8.3.2", NOW + timedelta(days=2)),
        ("vite", "8.3.3", NOW + timedelta(days=3)),
        ("katex", "0.19.0", None)
    ]


def test_a_tag_github_dates_by_neither_release_nor_commit_has_no_time(fp: FakeProcess):
    """
    Asserts that a tag with no release and no readable commit date stays
    undated.
    """
    for route, field in (
        ("releases/tags", ".published_at"),
        ("commits", ".commit.committer.date")
    ):
        fp.register(
            ["gh", "api", f"repos/actions/cache/{route}/v6.1.0", "--jq", field],
            returncode = 1,
            stdout     = '{"message":"Not Found","status":"404"}'
        )

    assert Actions.published("actions/cache", "v6.1.0") is None


def test_a_wait_ends_at_the_instant_the_release_reaches_the_window(
    time_machine: TimeMachineFixture
):
    """
    Asserts that the earliest eligible instant is in UTC, that the wait ends
    exactly there and that an undated release stays undated.
    """
    window = timedelta(days=3)
    pin    = lift(released=datetime.fromisoformat("2026-10-03T08:00:00-04:00"))
    time_machine.move_to(NOW - timedelta(microseconds=1), tick=False)

    assert Waiting.for_pin(pin, window) == Waiting(eligible=NOW, pin=pin)
    assert Waiting.for_pin(lift(), window) == Waiting(eligible=None, pin=lift())

    time_machine.move_to(NOW, tick=False)
    assert Waiting.for_pin(pin, window) is None


@mark.parametrize(
    "spelled, days",
    [param("3d", 3, id="one digit"), param("30d", 30, id="two digits")]
)
def test_the_tool_window_reads_the_days_the_minimum_release_age_holds_back(
    days    : int,
    spelled : str,
    tree    : TreeWriter
):
    """
    Asserts that the window reads the whole number of days out of the
    `minimum_release_age` `.mise/config.toml` sets.
    """
    tree(".mise/config.toml", f'[settings]\nminimum_release_age = "{spelled}"\n')

    assert Tools.window() == days


@mark.usefixtures("windowed")
def test_the_action_report_names_each_repository_pinact_would_move(
    fp           : FakeProcess,
    time_machine : TimeMachineFixture
):
    """
    Asserts that the report reads each pin out of the diff `pinact run
    --update --diff` prints under the window `.mise/config.toml` sets,
    naming a repository once whatever its actions' paths and how many steps
    pin it. A newer tag in the zero-day diff waits beside the eligible one.
    """
    diff = (
        ".github/workflows/ci.yml:62\n"
        f"-         uses : actions/cache/restore@{PINNED} # v6.0.0\n"
        f"+         uses : actions/cache/restore@{TARGET} # v6.1.0\n"
        ".github/workflows/ci.yml:70\n"
        f"-         uses : actions/cache@{PINNED} # v6.0.0\n"
        f"+         uses : actions/cache@{TARGET} # v6.1.0\n"
        ".github/actions/provision/action.yml:33\n"
        f"-       uses : jdx/mise-action@{PINNED} # v5.0.1\n"
        f"+       uses : jdx/mise-action@{TARGET} # v5.1.1\n"
    )
    fp.register([*PINACT, "--diff"], returncode=1, stderr=diff)
    fp.register(
        [*PINACT[:-1], "0", "--diff"],
        returncode = 1,
        stderr     = diff.replace("v6.1.0", "v6.2.0")
        + f"-  uses: actions/checkout@{PINNED} # v5.0.0\n"
        + f"+  uses: actions/checkout@{TARGET} # v5.0.0\n"
    )
    time_machine.move_to(NOW, tick=False)
    recent = NOW - timedelta(days=1)
    fp.register(
        [
            "gh", "api", "repos/actions/cache/releases/tags/v6.2.0",
            "--jq", ".published_at"
        ],
        stdout = f"{recent.isoformat()}\n"
    )

    report = Actions.read()

    assert report.lifts == (
        lift(
            current = "v6.0.0",
            home    = ".github",
            name    = "actions/cache",
            newest  = "v6.1.0"
        ),
        lift(
            current = "v5.0.1",
            home    = ".github",
            name    = "jdx/mise-action",
            newest  = "v5.1.1"
        )
    )
    assert report.waiting == (Waiting(
        eligible = NOW + timedelta(days=2),
        pin      = lift(
            current  = "v6.0.0",
            home     = ".github",
            name     = "actions/cache",
            newest   = "v6.2.0",
            released = recent
        )
    ),)


def test_an_attempt_junks_a_clone_whose_setup_fails(
    fp       : FakeProcess,
    scratch  : Path,
    tmp_path : Path
):
    """
    Asserts that an attempt whose uncommitted changes fail to apply over
    the clone raises the failure and still renames the scratch to end in
    `.junk`.
    """
    fp.register(CLONE)
    fp.register(["git", "diff", "--binary", "HEAD"], stdout=b"diff --git a/x b/x\n")
    fp.register(["git", "-C", fp.any(max=1, min=1), "apply"], returncode=1)

    with raises(CalledProcessError):
        Lifts(found=()).attempt(None, tmp_path / "logs")
    assert [path.suffix for path in scratch.glob("tidemark-lift.*")] == [".junk"]


@mark.usefixtures("windowed")
def test_the_action_report_names_no_lift_where_pinact_prints_no_diff(fp: FakeProcess):
    """
    Asserts that an empty diff yields no lift.
    """
    fp.register([*PINACT, "--diff"])
    fp.register([*PINACT[:-1], "0", "--diff"])

    assert Actions.read() == Actions(lifts=())


@mark.parametrize("days", [param(7, id="one week"), param(0, id="no window")])
def test_the_action_report_holds_pinact_to_the_window_the_mise_config_sets(
    days : int,
    fp   : FakeProcess,
    tree : TreeWriter
):
    """
    Asserts that `pinact` takes its `--min-age` from the days
    `minimum_release_age` in `.mise/config.toml` sets, running only once
    when the window is already zero.
    """
    fp.register(["gh", "auth", "token"], occurrences=2, stdout="secret\n")
    tree(".mise/config.toml", f'[settings]\nminimum_release_age = "{days}d"\n')
    fp.register([*PINACT[:-1], str(days), "--diff"])
    if days:
        fp.register([*PINACT[:-1], "0", "--diff"])

    assert Actions.read().lifts == ()


@mark.usefixtures("windowed")
def test_the_action_report_raises_where_pinact_fails_printing_no_diff(fp: FakeProcess):
    """
    Asserts that a `pinact` exit of 1 beside no change in its diff raises.
    """
    fp.register([*PINACT, "--diff"], returncode=1, stderr="ERRO bad token\n")

    with raises(CalledProcessError):
        Actions.read()


@mark.parametrize(
    "spelled",
    [
        param("", id="never"),
        param('"hatchling==1.32.0", "hatchling==1.32.0"', id="twice")
    ]
)
def test_the_requirements_write_refuses_a_pin_its_file_spells_other_than_once(
    spelled : str,
    tree    : TreeWriter
):
    """
    Asserts that the write raises, writing nothing, where the file spells
    the exact requirement out other than once, since the replacement would
    otherwise move none or several.
    """
    path = tree("pyproject.toml", f"requires = [{spelled}]\n")

    with raises(ValueError, match="other than once"):
        Requirements(
            lifts = (lift(
                current = "1.32.0",
                home    = "pyproject.toml",
                name    = "hatchling",
                newest  = "1.32.4"
            ),)
        ).write(
            path.parent
        )
    assert path.read_text(encoding="utf-8") == f"requires = [{spelled}]\n"


def test_holding_a_pin_leaves_its_lift_out_of_every_manager():
    """
    Asserts that holding a pin back by its name leaves its lift out of the
    manager naming it, with the lift of every other pin in place, and adds
    the name to the pins held before it.
    """
    lifts = Lifts(
        found = (
            Packages(lifts=(lift(), lift(name="pandera"))),
            Requirements(lifts=(lift(name="hatchling"),))
        )
    )

    held = lifts.holding({"cyclopts"})

    assert [kept.name for kept in held.lifts] == ["pandera", "hatchling"]
    assert held.holding({"pandera"}).holds == {"cyclopts", "pandera"}


def test_the_action_report_lists_a_skipped_tag_until_pinact_admits_it(
    fp           : FakeProcess,
    time_machine : TimeMachineFixture,
    windowed     : Path
):
    """
    Asserts that a tag pinact skips during cooldown appears only among the
    waiting tags, dated by its commit where it has no release, and moves to
    the lifts when the configured diff admits it.
    """
    time_machine.move_to(NOW, tick=False)
    diff = (
        f"-  uses: actions/cache@{PINNED} # v6.0.0\n"
        f"+  uses: actions/cache@{TARGET} # v6.1.0\n"
    )
    committed = NOW - timedelta(days=1)
    pin       = lift(
        current  = "v6.0.0",
        home     = ".github",
        name     = "actions/cache",
        newest   = "v6.1.0",
        released = committed
    )
    fp.register([*PINACT, "--diff"], stderr="Skipping actions/cache during cooldown\n")
    fp.register([*PINACT[:-1], "0", "--diff"], occurrences=2, returncode=1, stderr=diff)
    fp.register(
        [
            "gh", "api", "repos/actions/cache/releases/tags/v6.1.0",
            "--jq", ".published_at"
        ],
        returncode = 1,
        stdout     = '{"message":"Not Found","status":"404"}'
    )
    fp.register(
        [
            "gh", "api", "repos/actions/cache/commits/v6.1.0",
            "--jq", ".commit.committer.date"
        ],
        stdout = f"{committed.isoformat()}\n"
    )

    report = Actions.read()

    assert report.lifts == ()
    assert report.waiting == (Waiting(eligible=NOW + timedelta(days=2), pin=pin),)
    report.write(windowed)

    time_machine.move_to(NOW + timedelta(days=2), tick=False)
    fp.register(["gh", "auth", "token"], occurrences=2, stdout="secret\n")
    fp.register([*PINACT, "--diff"], returncode=1, stderr=diff)

    assert Actions.read() == Actions(lifts=(pin.model_copy(update={"released": None}),))


def test_the_action_write_has_pinact_move_only_the_repositories_it_names(
    fp       : FakeProcess,
    windowed : Path
):
    """
    Asserts that the write runs `pinact run --update` in the checkout
    it writes, including only the repositories the lifts name, so a held
    repository stays, and runs nothing where no lift remains.
    """
    fp.register([*PINACT, "--include", "^(?:actions/cache|jdx/mise\\-action)(?:/|$)"])
    pins = [
        lift(
            current = "v6.0.0",
            home    = ".github",
            name    = name,
            newest  = "v6.1.0"
        )
        for name in ("actions/cache", "jdx/mise-action")
    ]
    Actions(lifts=()).write(windowed)
    Actions(lifts=tuple(pins)).write(windowed)

    assert list(fp.calls) == [
        ["gh", "auth", "token"],
        [*PINACT, "--include", "^(?:actions/cache|jdx/mise\\-action)(?:/|$)"]
    ]


def test_the_lifts_read_every_manager_in_the_managers_order(monkeypatch: MonkeyPatch):
    """
    Asserts that the lifts read each manager's own report, listing each
    manager's lifts in the order the managers write.
    """
    for kind in Lifts.managers:
        monkeypatch.setattr(
            kind,
            "read",
            classmethod(lambda cls: cls(lifts=(lift(cls.__name__),)))
        )

    assert [found.name for found in Lifts.read().lifts] == [
        kind.__name__ for kind in Lifts.managers
    ]


def test_the_package_report_keeps_the_eligible_lift_beside_the_waiting_release(
    compiled     : Compiler,
    fp           : FakeProcess,
    monkeypatch  : MonkeyPatch,
    time_machine : TimeMachineFixture,
    tree         : TreeWriter
):
    """
    Asserts that uv's ordinary dry run keeps the upgrade and its advisory
    beside the newer release. Another dependency moving at the cutoff has
    already aged enough, and one moving backwards is no upgrade.
    """
    time_machine.move_to(NOW, tick=False)
    tree("pyproject.toml", '[tool.uv]\nexclude-newer = "P3D"\n')
    fp.register(LISTING, stdout="[]")
    cutoff = NOW - timedelta(days=3)
    recent = NOW - timedelta(days=1)
    flags  = ("--exclude-newer", NOW.isoformat())
    fp.register(DRY, stderr="Update cyclopts v4.25.2 -> v5.1.1\n")
    fp.register(
        [*DRY, *flags],
        stderr = "Update cyclopts v4.25.2 -> v5.1.2\n"
        "Update idna v3.10 -> v3.20\n"
        "Update packaging v26.3 -> v26.1\n"
    )
    compiled(("cyclopts", "5.1.1", cutoff), flags=("--no-deps",))
    compiled(
        ("cyclopts", "5.1.2", NOW, recent),
        ("idna", "3.20", cutoff),
        ("packaging", "26.1", recent),
        flags = ("--no-deps", *flags)
    )
    monkeypatch.setattr(
        Vulnerability,
        "audited",
        classmethod(lambda cls, *scope: [vulnerability("5.1.1")])
    )

    report = Packages.read()

    assert report.lifts == (
        lift(released=cutoff).model_copy(update={"clears": ("GHSA-1",)}),
    )
    assert report.waiting == (
        Waiting(
            eligible = NOW + timedelta(days=2),
            pin      = lift(newest="5.1.2", released=recent)
        ),
    )


@mark.parametrize(
    "setting",
    [param("P0D", id="a zero window"), param("2026-10-01T00:00:00Z", id="a timestamp")]
)
def test_the_package_report_reads_once_where_exclude_newer_sets_no_day_window(
    compiled    : Compiler,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    setting     : str,
    tree        : TreeWriter
):
    """
    Asserts that an `exclude-newer` setting holding no whole number of days
    reads uv once and lists no waiting release.
    """
    tree("pyproject.toml", f'[tool.uv]\nexclude-newer = "{setting}"\n')
    fp.register(LISTING, stdout="[]")
    fp.register(DRY, stderr="Update cyclopts v4.25.2 -> v5.1.1\n")
    compiled(("cyclopts", "5.1.1", NOW), flags=("--no-deps",))
    monkeypatch.setattr(Vulnerability, "audited", classmethod(lambda cls, *scope: []))

    report = Packages.read()

    assert [pin.newest for pin in report.lifts] == ["5.1.1"]
    assert report.waiting == ()


def test_the_package_report_reads_each_package_the_dry_run_moves(
    compiled    : Compiler,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the report reads an update, an addition, a removal, and
    an update of a package resolved at one version per fork out of uv's dry
    run, the last at its highest version on each side, dates the release
    each update and addition reaches by its earliest upload, leaving the
    removal undated, and names against an update each advisory the audit
    reports whose fix its newest version reaches.
    """
    fp.register(
        DRY,
        stderr = "Resolved 5 packages in 1ms\n"
        "Update cyclopts v4.25.2 -> v5.1.1\n"
        "Add opentelemetry-api v1.45.0\n"
        "Remove packaging v26.3\n"
        "Update idna v3.7, v3.10 -> v3.7, v3.20\n"
    )
    compiled(
        ("cyclopts", "5.1.1", NOW + timedelta(minutes=2), NOW),
        ("opentelemetry-api", "1.45.0", NOW),
        ("idna", "3.20", NOW),
        flags = ("--no-deps",)
    )
    monkeypatch.setattr(
        Vulnerability,
        "audited",
        classmethod(
            lambda cls, *scope: [
                vulnerability("5.0.0", identity="GHSA-1"),
                vulnerability("5.2.0", identity="GHSA-2")
            ]
        )
    )

    assert Packages.reported("uv.lock") == [
        lift(released=NOW).model_copy(update={"clears": ("GHSA-1",)}),
        lift(
            current  = None,
            name     = "opentelemetry-api",
            newest   = "1.45.0",
            released = NOW
        ),
        lift("packaging", current="26.3", newest=None),
        lift(
            current  = "3.10",
            name     = "idna",
            newest   = "3.20",
            released = NOW
        )
    ]


def test_the_package_report_reads_each_scripts_lockfile_through_its_script(
    compiled    : Compiler,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tree        : TreeWriter
):
    """
    Asserts that the report reads `uv.lock` and the lockfile beside each
    task script declaring its own dependencies, pointing uv at the script
    for the second, and dates each release a package moves to.
    """
    tree("pyproject.toml", "[tool.uv]\n")
    tree(
        ".mise/tasks/gha/summarize.py",
        '# /// script\n# dependencies = ["minijinja==2.24.0"]\n# ///\n'
    ).chmod(0o755)
    fp.pass_command(LISTING)
    script = ["--script", ".mise/tasks/gha/summarize.py"]
    fp.register(DRY, stderr="Update coverage v7.16.1 -> v7.16.2\n")
    fp.register([*DRY, *script], stderr="Update minijinja v2.24.0 -> v2.25.0\n")
    monkeypatch.setattr(Vulnerability, "audited", classmethod(lambda cls, *scope: []))
    compiled(
        ("coverage", "7.16.2", NOW),
        ("minijinja", "2.25.0", NOW),
        flags       = ("--no-deps",),
        occurrences = 2
    )

    assert [(
        read.home, read.name, read.released
    ) for read in Packages.read().lifts] == [
        ("uv.lock", "coverage", NOW),
        (".mise/tasks/gha/summarize.py.lock", "minijinja", NOW)
    ]


def test_the_package_write_upgrades_each_moved_package_in_its_own_lockfile(
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that the write upgrades only the packages a lift moves from one
    release to another, each in the lockfile naming it, leaving a package
    the lift adds or drops to uv's resolution and running nothing on a
    lockfile whose lifts only add or drop one.
    """
    fp.register(["uv", fp.any()], occurrences=2)
    Packages(
        lifts = (
            lift("coverage", current="7.16.1", newest="7.16.2"),
            lift("opentelemetry-api", current=None, newest="1.45.0"),
            lift("urllib3", current="2.7.0", newest="2.8.0"),
            lift(
                current = "2.24.0",
                home    = ".mise/tasks/gha/summarize.py.lock",
                name    = "minijinja",
                newest  = "2.25.0"
            ),
            lift(
                current = None,
                home    = ".mise/tasks/gha/other.py.lock",
                name    = "tzdata",
                newest  = "2026.5"
            )
        )
    ).write(tmp_path)

    assert list(fp.calls) == [
        [
            "uv", "lock", "--no-locked", "--script",
            ".mise/tasks/gha/summarize.py", "--upgrade-package", "minijinja"
        ],
        [
            "uv", "lock", "--no-locked", "--upgrade-package",
            "coverage", "--upgrade-package", "urllib3"
        ]
    ]


def test_the_requirements_name_each_exact_pin_the_resolution_moves_past(
    compiled : Compiler,
    fp       : FakeProcess,
    tree     : TreeWriter
):
    """
    Asserts that the requirements resolve the build requirement's newest
    release beside its dependencies, naming a lift dated by that release's
    upload for each exact pin that trails the resolution, and none for a pin
    that names no one version or a package the resolution leaves out.
    """
    tree(
        "pyproject.toml",
        '[build-system]\nrequires = ["hatchling==1.32.0"]\n\n[tool.uv]\n'
        'build-constraint-dependencies = ["Trove-Classifiers==2026.6.1.19", '
        '"packaging==26.3", "pluggy>=1", "tomlkit==0.15.1"]\n'
    )
    tree(".mise/tasks/plain.py", "print()\n").chmod(0o755)
    fp.pass_command(LISTING)
    compiled(
        ("hatchling", "1.32.4", NOW),
        ("packaging", "26.3", NOW),
        ("pluggy", "1.6.0", NOW),
        ("trove-classifiers", "2026.9.21.13", NOW)
    )

    assert Requirements.read().lifts == (
        lift(
            current  = "1.32.0",
            home     = "pyproject.toml",
            name     = "hatchling",
            newest   = "1.32.4",
            released = NOW
        ),
        lift(
            current  = "2026.6.1.19",
            home     = "pyproject.toml",
            name     = "Trove-Classifiers",
            newest   = "2026.9.21.13",
            released = NOW
        )
    )


def test_the_requirements_report_names_only_waiting_versions_past_the_resolution(
    compiled     : Compiler,
    fp           : FakeProcess,
    time_machine : TimeMachineFixture,
    tree         : TreeWriter
):
    """
    Asserts that a newer exact pin with no upload time waits until an
    unknown instant. A pin present at the same version in both reports
    appears only as an eligible upgrade.
    """
    time_machine.move_to(NOW, tick=False)
    tree(
        "pyproject.toml",
        '[build-system]\nrequires = ["hatchling==1.32.0"]\n\n[tool.uv]\n'
        'exclude-newer = "P7D"\n'
        'build-constraint-dependencies = ["Trove-Classifiers==2026.6.1.19"]\n'
    )
    fp.register(LISTING, stdout="[]")
    compiled(
        ("hatchling", "1.32.4"),
        ("trove-classifiers", "2026.6.1.19")
    )
    compiled(
        ("hatchling", "1.32.4"),
        ("trove-classifiers", "2026.9.21.13"),
        flags = ("--exclude-newer", NOW.isoformat())
    )

    report = Requirements.read()

    assert report.lifts == (
        lift(
            current = "1.32.0",
            home    = "pyproject.toml",
            name    = "hatchling",
            newest  = "1.32.4"
        ),
    )
    assert report.waiting == (
        Waiting(
            eligible = None,
            pin      = lift(
                current = "2026.6.1.19",
                home    = "pyproject.toml",
                name    = "Trove-Classifiers",
                newest  = "2026.9.21.13"
            )
        ),
    )


def test_the_requirements_write_moves_each_pin_in_the_file_spelling_it(
    tree: TreeWriter
):
    """
    Asserts that the write replaces each exact requirement with its newest
    release in the file the lift names, leaving every other line as it was.
    """
    manifest = tree(
        "pyproject.toml",
        'requires = ["hatchling==1.32.0"]\nconstraints = ["pluggy==1.6.0"]\n'
    )
    script = tree("task.py", '# dependencies    = ["minijinja==2.24.0"]\n')
    Requirements(
        lifts = (
            lift(
                current = "1.32.0",
                home    = "pyproject.toml",
                name    = "hatchling",
                newest  = "1.32.4"
            ),
            lift(
                current = "2.24.0",
                home    = "task.py",
                name    = "minijinja",
                newest  = "2.25.0"
            )
        )
    ).write(manifest.parent)

    assert (
        manifest.read_text(encoding="utf-8"),
        script.read_text(encoding="utf-8")
    ) == (
        'requires = ["hatchling==1.32.4"]\nconstraints = ["pluggy==1.6.0"]\n',
        '# dependencies    = ["minijinja==2.25.0"]\n'
    )


@mark.parametrize(
    "drawn",
    [param(PIPED, id="ascii"), param(COLORED, id="box-drawing")]
)
def test_the_site_report_reads_each_row_bun_outdated_draws(
    drawn        : str,
    fp           : FakeProcess,
    monkeypatch  : MonkeyPatch,
    time_machine : TimeMachineFixture
):
    """
    Asserts that the report reads each package out of the table `bun
    outdated` draws, in the ASCII form a pipe receives and the box-drawing
    form a terminal receives, dates its latest release through `bun info`,
    and names each advisory the audit reports whose range leaves the latest
    release out.
    """
    time_machine.move_to(NOW + timedelta(days=4), tick=False)
    fp.register(BUN_OUTDATED, stdout=drawn)
    monkeypatch.setattr(
        Advisory,
        "audited",
        classmethod(
            lambda cls, folder: {
                "vite": [
                    Advisory(
                        url                 = f"https://example.test/{name}",
                        vulnerable_versions = affected
                    )
                    for name, affected in (("GHSA-1", "<8.3.3"), ("GHSA-2", "<9.0.0"))
                ]
            }
        )
    )
    monkeypatch.setattr(
        Advisory,
        "affects",
        lambda self, version: self.range == "<9.0.0"
    )
    fp.register(
        ["bun", "info", "vite", "time", "--json"],
        stdout = dumps({"8.3.3": NOW.isoformat()})
    )

    assert Site.read().lifts == (
        Lift(
            clears   = ("GHSA-1",),
            current  = "8.3.0",
            home     = "docs/package.json",
            name     = "vite",
            newest   = "8.3.3",
            released = NOW
        ),
    )


def test_the_site_report_holds_no_lift_where_bun_outdated_draws_no_table(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that output holding only the version line yields no lift and
    no error.
    """
    fp.register(BUN_OUTDATED, stdout="bun outdated v1.4.4\n")
    monkeypatch.setattr(Advisory, "audited", classmethod(lambda cls, folder: {}))

    assert Site.read().lifts == ()


@mark.parametrize(
    "drawn",
    [
        param(EMPTY, id="empty"),
        param("bun outdated v1.4.4\n┃ Package ┃ Latest ┃\n", id="unread-form")
    ]
)
def test_the_site_report_raises_where_the_table_holds_no_row(
    drawn       : str,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a table drawing no row raises an error naming `bun
    outdated`.
    """
    fp.register(BUN_OUTDATED, stdout=drawn)
    monkeypatch.setattr(Advisory, "audited", classmethod(lambda cls, folder: {}))

    with raises(ValueError, match="`bun outdated`"):
        Site.read()


@mark.parametrize(
    "lifts, pinned, updates",
    [
        param(
            (
                lift(
                    current = "0.18.2",
                    home    = "package.json",
                    name    = "katex",
                    newest  = "0.19.0"
                ),
                lift(
                    current = "8.3.0",
                    home    = "package.json",
                    name    = "vite",
                    newest  = "8.3.3"
                )
            ),
            {
                "catalog"         : {"vite": "8.3.3"},
                "devDependencies" : {"katex": "0.19.0", "vite": "catalog:"},
                "overrides"       : {"katex": "0.19.0"}
            },
            1,
            id = "a site pin lifting"
        ),
        param((), MANIFEST, 0, id="no site pin lifting")
    ]
)
def test_the_site_write_pins_each_release_and_refreshes_the_lockfile_where_one_lifts(
    fp      : FakeProcess,
    lifts   : tuple[Lift, ...],
    pinned  : dict,
    tree    : TreeWriter,
    updates : int
):
    """
    Asserts that the write pins each latest release exactly in
    `docs/package.json`, in its `catalog` where one holds the package, moves
    the `overrides` entry holding the same package with it, and refreshes
    the lockfile through `bun update`, and that a lift holding no site pin
    leaves the manifest as it stands and runs no `bun update`, which would
    move the packages beneath the pins.
    """
    manifest = tree("docs/package.json", dumps(MANIFEST))
    tree(".mise/config.toml", '[env]\nBUN_RELEASE_AGE = "259200"\n')
    fp.register(UPDATE)
    Site(lifts=lifts).write(manifest.parents[1])

    assert loads(manifest.read_text(encoding="utf-8")) == pinned
    assert fp.call_count(UPDATE) == updates


def test_the_site_report_lists_no_wait_where_the_latest_is_no_version(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a zero-age latest PEP 440 cannot read leaves the lift at
    the age-limited release and lists nothing waiting.
    """
    fp.register(BUN_OUTDATED, stdout=f"{EMPTY}| vite | 8.2.9 | 8.2.9 | 8.3.1 * |\n")
    fp.register(
        [*BUN_OUTDATED[:-1], "--minimum-release-age=0"],
        stdout = f"{EMPTY}| vite | 8.2.9 | 8.2.9 | next |\n"
    )
    fp.register(
        ["bun", "info", "vite", "time", "--json"],
        stdout = dumps({"8.3.1": (NOW - timedelta(days=4)).isoformat()})
    )
    monkeypatch.setattr(Advisory, "audited", classmethod(lambda cls, folder: {}))

    report = Site.read()

    assert [pin.newest for pin in report.lifts] == ["8.3.1"]
    assert report.waiting == ()


def test_the_site_report_moves_a_waiting_release_to_the_lift_at_the_cutoff(
    fp           : FakeProcess,
    monkeypatch  : MonkeyPatch,
    time_machine : TimeMachineFixture
):
    """
    Asserts that the only newer release waits until the exact second the
    window closes, even where Bun prints the latest without a star.
    """
    pin = lift(
        current  = "8.3.0",
        home     = "docs/package.json",
        name     = "vite",
        newest   = "8.3.3",
        released = NOW - timedelta(days=3)
    )
    fp.register(BUN_OUTDATED, occurrences=2, stdout=PIPED)
    fp.register(
        ["bun", "info", "vite", "time", "--json"],
        occurrences = 2,
        stdout      = dumps({"8.3.3": pin.released.isoformat()})
    )
    monkeypatch.setattr(Advisory, "audited", classmethod(lambda cls, folder: {}))

    time_machine.move_to(NOW - timedelta(seconds=1), tick=False)
    assert Site.read() == Site(lifts=(), waiting=(Waiting(eligible=NOW, pin=pin),))
    time_machine.shift(timedelta(seconds=1))
    assert Site.read() == Site(lifts=(pin,))


def test_the_site_write_raises_where_a_lift_names_a_package_the_manifest_does_not_pin(
    tree: TreeWriter
):
    """
    Asserts that the write raises where a lift names a package
    `docs/package.json` pins in neither its `catalog` nor its
    `devDependencies`, as one the suite's own manifest pins would.
    """
    manifest = tree("docs/package.json", dumps(MANIFEST))
    tree(".mise/config.toml", '[env]\nBUN_RELEASE_AGE = "259200"\n')

    with raises(ValueError, match="holds no pin of is-even"):
        Site(lifts=(lift(name="is-even", newest="1.0.0"),)).write(
            manifest.parents[1]
        )


@mark.parametrize(
    "stepped, passed",
    [
        param((0, 0, 0), True, id="every step passes"),
        param((0, 0, 1), False, id="the verify fails")
    ],
    indirect = ["stepped"]
)
@mark.parametrize(
    "posed, held, holds, log",
    [
        param(
            Lifts(found=()),
            lift(),
            ("cyclopts",),
            "without-cyclopts.log",
            id = "a lift held back alone"
        ),
        param(
            Lifts(found=()).holding({"polars"}),
            lift(),
            ("cyclopts", "polars"),
            "without-cyclopts.log",
            id = "a lift held back beside a pin the task holds"
        ),
        param(
            Lifts(found=()).holding({"polars"}),
            None,
            ("polars",),
            "whole.log",
            id = "the whole lift beside a pin the task holds"
        )
    ]
)
def test_an_attempt_runs_the_lift_in_a_clone_it_junks(
    fp       : FakeProcess,
    held     : Lift | None,
    holds    : tuple[str, ...],
    log      : str,
    passed   : bool,
    posed    : Lifts,
    scratch  : Path,
    stepped  : list[FakePopen],
    tmp_path : Path,
    tree     : TreeWriter
):
    """
    Asserts that an attempt clones the checkout, lays its uncommitted
    changes and its untracked files over the clone, runs the clone's own
    write holding back the lift it tries without, if any, and each pin the
    task holds, builds `.venv` again, and runs `mise verify` there, each
    step inside the clone and trusting the clone's config, recording what
    each step printed in the log and renaming the clone's scratch to end
    in `.junk`.
    """
    tree("notes.txt", "untracked\n")
    fp.register(CLONE)
    fp.register(["git", "diff", "--binary", "HEAD"], stdout=b"diff --git a/x b/x\n")
    fp.register(["git", "-C", fp.any(max=1, min=1), "apply"])
    fp.register(
        ["git", "ls-files", "--exclude-standard", "--others", "-z"],
        stdout = "notes.txt\0"
    )

    attempt = posed.attempt(held, tmp_path / "logs")

    junked, = scratch.glob("tidemark-lift.*.junk")
    clone   = Path(str(junked).removesuffix(".junk")) / "repo"
    assert attempt == Attempt(
        held   = held,
        log    = tmp_path / "logs" / log,
        passed = passed
    )
    assert (junked / "repo/notes.txt").read_text(encoding="utf-8") == "untracked\n"
    assert attempt.log.read_text(encoding="utf-8").splitlines() == [
        "write ran", "venv ran", "verify ran"
    ]
    assert [step.args for step in stepped] == [
        [
            "mise", "run", "lock:lift", "--", "--write",
            *(*("--hold", name) for name in holds)
        ],
        ["mise", "x", "--", "uv", "venv", "--clear", "--quiet"],
        ["mise", "run", "repo:verify"]
    ]
    assert [(
        step.kwargs["cwd"],
        step.kwargs["env"]["MISE_TRUSTED_CONFIG_PATHS"]
    ) for step in stepped] == [(clone, str(clone))] * 3


@mark.parametrize(
    "outcomes, sentences",
    [
        param(
            {None: True},
            ["The whole lift passes mise verify, as logs/whole.log records."],
            id = "the whole lift passes"
        ),
        param(
            {"cyclopts": True, "katex": False, None: False},
            [
                "The whole lift fails mise verify, as logs/whole.log records.",
                "The lift holding cyclopts at 4.25.2 passes mise verify, as "
                "logs/without-cyclopts.log records.",
                "The lift holding katex at 0.18.2 fails mise verify, as "
                "logs/without-katex.log records."
            ],
            id = "a major lift breaks the tree"
        )
    ]
)
def test_a_trial_holds_back_each_major_lift_in_turn_once_the_whole_lift_fails(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    outcomes    : dict[str | None, bool],
    sentences   : list[str]
):
    """
    Asserts that a trial tries the whole lift first and stops there where
    it passes, and otherwise tries the lift holding back each major lift in
    turn, printing each attempt's sentence as it ends.
    """
    monkeypatch.setattr(
        Lifts,
        "attempt",
        lambda self, held, logs: Attempt(
            held = held,
            log  = logs / ("whole.log" if held is None else f"without-{held.name}.log"),
            passed = outcomes[held and held.name]
        )
    )
    lifts = Lifts(
        found = (
            Packages(
                lifts = (lift(), lift("coverage", current="7.16.1", newest="7.16.2"))
            ),
            Site(
                lifts = (lift(
                    current = "0.18.2",
                    home    = "package.json",
                    name    = "katex",
                    newest  = "0.19.0"
                ),)
            )
        )
    )

    assert len(lifts.tried(Path("logs")).attempts) == len(outcomes)
    assert capsys.readouterr().out.splitlines() == sentences


@mark.parametrize(
    "passes, verdict, status",
    [
        param((True,), "Every pin lifts with mise verify passing.", 0, id="whole"),
        param(
            (False, True, False),
            "The lift that breaks the tree is cyclopts 5.1.1.",
            1,
            id = "one breaking lift"
        ),
        param(
            (False, True, True),
            "The lift that breaks the tree is cyclopts 5.1.1 and katex 0.19.0.",
            1,
            id = "two breaking lifts"
        ),
        param(
            (False, False, False),
            "No major lift held back alone lets mise verify pass.",
            1,
            id = "no breaking lift"
        )
    ]
)
def test_a_trial_names_the_lift_that_breaks_the_tree(
    passes  : tuple[bool, ...],
    status  : int,
    verdict : str
):
    """
    Asserts the verdict a trial ends on, naming each major lift whose
    holding back alone lets `mise verify` pass, and the status it exits
    with, nonzero wherever the whole lift fails.
    """
    held  = [None, lift(), lift("katex", current="0.18.2", newest="0.19.0")]
    trial = Trial(
        attempts = tuple(
            Attempt(held=lifted, log=Path("log"), passed=passed)
            for lifted, passed in zip(held, passes, strict=False)
        )
    )

    assert (trial.verdict, trial.status) == (verdict, status)


@mark.parametrize(
    "bump, floor",
    [
        param(
            "2026.10.3",
            (lift(
                current = "2026.10.0",
                home    = ".mise/config.toml",
                name    = "aqua:jdx/mise",
                newest  = "2026.10.3"
            ),),
            id = "a newer mise"
        ),
        param(None, (), id="a floor at mise's newest release")
    ]
)
def test_the_tool_report_dates_each_tool_and_the_floor_mise_names_behind(
    bump  : str | None,
    floor : tuple[Lift, ...],
    fp    : FakeProcess,
    tree  : TreeWriter
):
    """
    Asserts that the report reads each tool mise's report names behind
    its newest release, and the floor `.mise/config.toml` sets where mise
    names a newer release of itself than the floor, dated by the time `mise
    ls-remote` lists that release under, and undated where mise lists none
    for it.
    """
    tree(".mise/config.toml", 'min_version = "2026.10.0"\n')
    fp.register(
        [*OUTDATED, "--no-global"],
        stdout = dumps(
            {
                "gh" : {"bump": "2.102.0", "requested": "2.101.0"},
                "uv" : {"bump": "0.12.23", "requested": "0.12.13"}
            }
        )
    )
    fp.register(
        [*OUTDATED, "aqua:jdx/mise@2026.10.0"],
        stdout = dumps({"aqua:jdx/mise": {"bump": bump, "requested": "2026.10.0"}})
    )
    for tool, listed in {
        "aqua:jdx/mise" : {"version": "2026.10.3"},
        "gh"            : {"version": "2.102.0"},
        "uv"            : {"created_at": NOW.isoformat(), "version": "0.12.23"}
    }.items():
        fp.register(
            ["mise", "ls-remote", "--json", tool, listed["version"]],
            stdout = dumps([listed])
        )

    assert Tools.read().lifts == (
        *floor,
        lift(
            current = "2.101.0",
            home    = ".mise/config.toml",
            name    = "gh",
            newest  = "2.102.0"
        ),
        lift(
            current  = "0.12.13",
            home     = ".mise/config.toml",
            name     = "uv",
            newest   = "0.12.23",
            released = NOW
        )
    )


def test_the_table_draws_one_markdown_row_per_lift_in_the_managers_order():
    """
    Asserts that the table draws a header, the rule Markdown puts beneath
    it, and one row per lift in the managers' order.
    """
    lifts   = Lifts(found=(Packages(lifts=(lift(),)), Tools(lifts=(lift(name="uv"),))))
    console = Console(width=200)

    with console.capture() as captured:
        console.print(lifts.table)

    first = [row.split("|")[0].strip() for row in captured.get().splitlines()]
    assert (first[0], set(first[1]), first[2:]) == ("Pin", {"-"}, ["cyclopts", "uv"])


@mark.parametrize(
    "clock, ready",
    [
        param(NOW - timedelta(seconds=1), False, id="just before the cutoff"),
        param(NOW, True, id="at the cutoff")
    ]
)
def test_the_tool_report_keeps_the_eligible_bump_and_lists_each_waiting_bump_once(
    clock        : datetime,
    fp           : FakeProcess,
    ready        : bool,
    time_machine : TimeMachineFixture,
    tree         : TreeWriter
):
    """
    Asserts that the zero-day reports reveal a tool missing from the regular
    report, an undated bump of the floor and a release past the eligible
    one. At the cutoff the first tool moves to the lifts alone.
    """
    time_machine.move_to(clock, tick=False)
    tree(
        ".mise/config.toml",
        'min_version = "2026.10.0"\n[settings]\nminimum_release_age = "3d"\n'
    )
    ran = []
    gh  = {"gh": {"bump": "2.102.0", "requested": "2.101.0"}}
    for scope, aged, latest in [
        (
            "--no-global",
            {"uv": {"bump": "0.12.23", "requested": "0.12.13"}} | (gh if ready else {}),
            {"uv": {"bump": "0.12.24", "requested": "0.12.13"}} | gh
        ),
        (
            "aqua:jdx/mise@2026.10.0",
            {"aqua:jdx/mise": {"bump": None, "requested": "2026.10.0"}},
            {"aqua:jdx/mise": {"bump": "2026.10.3", "requested": "2026.10.0"}}
        )
    ]:
        fp.register([*OUTDATED, scope], callback=ran.append, stdout=dumps(aged))
        fp.register([*OUTDATED, scope], callback=ran.append, stdout=dumps(latest))

    for tool, version, released in [
        ("aqua:jdx/mise", "2026.10.3", None),
        ("gh", "2.102.0", NOW - timedelta(days=3)),
        ("uv", "0.12.23", NOW - timedelta(days=4)),
        ("uv", "0.12.24", NOW - timedelta(days=1))
    ]:
        fp.register(
            ["mise", "ls-remote", "--json", tool, version],
            stdout = dumps(
                [{
                    "created_at" : released.isoformat() if released else None,
                    "version"    : version
                }]
            )
        )

    found = Tools.read()

    assert [
        (step.kwargs.get("env") or {}).get("MISE_MINIMUM_RELEASE_AGE")
        for step in ran
    ] == [None, None, "0d", "0d"]
    assert [(pin.name, pin.newest, pin.age) for pin in found.lifts] == [
        *([("gh", "2.102.0", 3)] if ready else []),
        ("uv", "0.12.23", 4 if ready else 3)
    ]
    assert [
        (item.pin.name, item.pin.current, item.pin.newest, item.eligible)
        for item in found.waiting
    ] == [
        ("aqua:jdx/mise", "2026.10.0", "2026.10.3", None),
        *([] if ready else [("gh", "2.101.0", "2.102.0", NOW)]),
        ("uv", "0.12.13", "0.12.24", NOW + timedelta(days=2))
    ]


@mark.parametrize(
    "config, lifted, written, required, locked",
    [
        param(
            'min_version = "2026.10.0"\n\n[tools]\ngh = "2.101.0"\n'
            'node            = "26.9.0"\nuv              = "0.12.13"\n',
            {
                "aqua:jdx/mise" : ("2026.10.0", "2026.10.3"),
                "node"          : ("26.9.0", "26.10.0"),
                "uv"            : ("0.12.13", "0.12.23")
            },
            'min_version = "2026.10.3"\n\n[tools]\ngh = "2.101.0"\n'
            'node            = "26.9.0"\nuv              = "0.12.13"\n',
            "==0.12.23",
            ["mise", "lock", "node@26.10.0", "uv@0.12.23"],
            id = "the floor and uv beside another tool"
        ),
        param(
            '[tools]\nnode = "26.9.0"\n',
            {"node": ("26.9.0", "26.10.0")},
            '[tools]\nnode = "26.9.0"\n',
            "==0.12.13",
            ["mise", "lock", "node@26.10.0"],
            id = "no uv lift"
        ),
        param(
            'min_version = "2026.10.0"\n',
            {"aqua:jdx/mise": ("2026.10.0", "2026.10.3")},
            'min_version = "2026.10.3"\n',
            "==0.12.13",
            None,
            id = "the floor alone"
        )
    ]
)
def test_the_tool_write_locks_each_tool_at_its_release_and_moves_the_floor_and_uv(
    config   : str,
    fp       : FakeProcess,
    lifted   : dict[str, tuple[str, str]],
    locked   : list[str] | None,
    required : str,
    tree     : TreeWriter,
    written  : str
):
    """
    Asserts that the write has `mise lock` move each tool pin with its
    lockfile entry, and writes the floor, keeping every key's padding, and
    moves `required-version` in `pyproject.toml` with the `uv` pin alone,
    running no `mise lock` where the floor is the only lift.
    """
    mise     = tree(".mise/config.toml", config)
    manifest = tree(
        "pyproject.toml",
        '[tool.uv]\npython-downloads = "never"\nrequired-version = "==0.12.13"\n'
    )
    fp.register(["mise", "lock", fp.any()], occurrences=1)
    Tools(
        lifts = tuple(
            lift(
                current = current,
                home    = ".mise/config.toml",
                name    = name,
                newest  = newest
            )
            for name, (current, newest) in lifted.items()
        )
    ).write(mise.parents[1])

    assert (mise.read_text(encoding="utf-8"), manifest.read_text(encoding="utf-8")) == (
        written,
        f'[tool.uv]\npython-downloads = "never"\nrequired-version = "{required}"\n'
    )
    assert list(fp.calls) == ([locked] if locked else [])


def test_the_tool_report_reads_once_and_lists_nothing_waiting_under_a_zero_window(
    fp   : FakeProcess,
    tree : TreeWriter
):
    """
    Asserts that a `minimum_release_age` of zero days reads each report
    once, since no release can wait, and lists no waiting bump.
    """
    tree(
        ".mise/config.toml",
        'min_version = "2026.10.0"\n[settings]\nminimum_release_age = "0d"\n'
    )
    fp.register(
        [*OUTDATED, "--no-global"],
        stdout = dumps({"gh": {"bump": "2.102.0", "requested": "2.101.0"}})
    )
    fp.register(
        [*OUTDATED, "aqua:jdx/mise@2026.10.0"],
        stdout = dumps({"aqua:jdx/mise": {"bump": None, "requested": "2026.10.0"}})
    )
    fp.register(
        ["mise", "ls-remote", "--json", "gh", "2.102.0"],
        stdout = dumps([{"version": "2.102.0"}])
    )

    found = Tools.read()

    assert [pin.name for pin in found.lifts] == ["gh"]
    assert found.waiting == ()


def test_the_write_runs_each_manager_then_installs_relocks_and_renders(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the write runs each manager's own write in the managers'
    order, and then, in the checkout it writes, installs the tools,
    re-resolves every lockfile, and renders the files `docs:render` lays
    out.
    """
    written = []
    for kind in Lifts.managers:
        monkeypatch.setattr(
            kind,
            "write",
            lambda self, root: written.append((type(self), root))
        )
    fp.register(["mise", fp.any()], occurrences=3)
    Lifts(found=tuple(kind(lifts=()) for kind in Lifts.managers)).write(tmp_path)

    assert written == [(kind, tmp_path) for kind in Lifts.managers]
    assert list(fp.calls) == [
        ["mise", "install"],
        ["mise", "run", "lock:sync"],
        ["mise", "run", "docs:render"]
    ]
