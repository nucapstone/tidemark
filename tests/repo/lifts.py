"""
Pins what each manager reads out of its own report and writes into a
checkout, with every command a manager runs answered by `pytest-subprocess`,
every PyPI read answered through the `answering` fixture, and every audit's
advisories posed in memory, as `tests/repo/registries.py` reads them through
the audits' own commands, beside the rule a lift crosses a major version
by, the order a write runs its steps in, and the attempts a trial makes in a
scratch clone.
"""

from collections.abc   import Callable
from common.services   import Answered, Answering
from datetime          import UTC, datetime, timedelta
from json              import dumps, loads
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, fixture, mark, param, raises
from pytest_subprocess import FakeProcess
from rich.console      import Console
from subprocess        import CalledProcessError
from time_machine      import TimeMachineFixture

from tidemark.repo.lifts      import (
    ActionLift, Actions, Attempt, Floor, Lift, Lifts, Packages, Requirements, Site,
    Tools, Trial, cloned, dated
)
from tidemark.repo.registries import Advisory, Upload, Vulnerability

type Writer = Callable[[str, str], Path]
DRY         = [
    "uv", "lock", "--color", "never", "--dry-run", "--no-locked", "--upgrade"
]
NOW    = datetime(2026, 10, 6, 12, tzinfo=UTC)
PINNED = "a" * 40
TARGET = "b" * 40
UPLOAD = Answered(body={"urls": [{"upload_time_iso_8601": NOW.isoformat()}]})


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


def test_a_clone_of_a_checkout_holding_no_change_applies_nothing(
    fp       : FakeProcess,
    tmp_path : Path
):
    """
    Asserts that cloning a checkout holding no uncommitted change and no
    untracked file runs no `git apply` over the clone.
    """
    fp.register(["git", "clone", "--quiet", "--shared", ".", fp.any(max=1, min=1)])
    fp.register(["git", "diff", "--binary", "HEAD"], stdout=b"")
    fp.register(["git", "ls-files", "--exclude-standard", "--others", "-z"])

    cloned(tmp_path / "clone")

    assert [call[1] for call in fp.calls] == ["clone", "diff", "ls-files"]


@fixture
def tree(monkeypatch: MonkeyPatch, tmp_path: Path) -> Writer:
    """
    Enters `tmp_path`, where a case writes the files a manager reads.

    Returns:
        A writer putting the text it is given at the path it is given under
        `tmp_path`, making its folders, and returning that path.
    """
    monkeypatch.chdir(tmp_path)

    def write(path: str, text: str) -> Path:
        """
        Writes `text` at `path` under `tmp_path`.
        """
        written = tmp_path / path
        written.parent.mkdir(exist_ok=True, parents=True)
        written.write_text(text, encoding="utf-8")
        return written

    return write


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


def test_a_dropped_package_keeps_its_lift_undated(answering: Answering):
    """
    Asserts that dating the lift of a package the lift drops returns it as
    it stands, without reading PyPI, which the stand-in session holding no
    answer fails any read on.
    """
    answering(Upload)
    dropped = lift(newest=None)

    assert dated(dropped) == dropped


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


def test_an_attempt_junks_a_clone_whose_setup_fails(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tree        : Writer
):
    """
    Asserts that an attempt whose uncommitted changes fail to apply over
    the clone raises the failure and still renames the scratch to end in
    `.junk`.
    """
    scratch = tree("scratch/.keep", "").parent
    monkeypatch.setattr(Lifts, "scratch", scratch)
    fp.register(["git", "clone", "--quiet", "--shared", ".", fp.any(max=1, min=1)])
    fp.register(["git", "diff", "--binary", "HEAD"], stdout=b"diff --git a/x b/x\n")
    fp.register(["git", "-C", fp.any(max=1, min=1), "apply"], returncode=1)

    with raises(CalledProcessError):
        Lifts(found=()).attempt(None, scratch.parent / "logs")
    assert [path.suffix for path in scratch.glob("tidemark-lift.*")] == [".junk"]


def test_holding_a_pin_leaves_its_lift_out_of_every_manager():
    """
    Asserts that holding a pin back by its name leaves its lift out of the
    manager naming it, with the lift of every other pin in place.
    """
    lifts = Lifts(
        found = (
            Packages(lifts=(lift(), lift(name="pandera"))),
            Requirements(lifts=(lift(name="hatchling"),))
        )
    )

    assert [kept.name for kept in lifts.holding({"cyclopts"}).lifts] == [
        "pandera", "hatchling"
    ]


def test_the_action_report_names_each_repository_whose_latest_release_moves_its_pin(
    fp   : FakeProcess,
    tree : Writer
):
    """
    Asserts that the report reads each repository's pin out of every
    workflow step, the composite action's included, names the pinned commit
    by the longest tag carrying it, and names no lift for a repository
    already pinned to its latest release.
    """
    tree(
        ".github/workflows/ci.yml",
        f"jobs:\n  check:\n    steps:\n      - uses: actions/checkout@{TARGET}\n"
        "      - uses: $/.github/actions/provision\n"
    )
    tree(
        ".github/actions/provision/action.yml",
        f"runs:\n  steps:\n    - uses: jdx/mise-action@{PINNED}\n"
    )
    for repository, tags in {
        "actions/checkout" : [("v7.0.1", TARGET)],
        "jdx/mise-action"  : [("v5", PINNED), ("v5.0.1", PINNED), ("v5.1.1", TARGET)]
    }.items():
        fp.register(
            ["gh", "api", f"repos/{repository}/releases/latest"],
            stdout = dumps({"published_at": NOW.isoformat(), "tag_name": tags[-1][0]})
        )
        fp.register(
            ["gh", "api", f"repos/{repository}/tags", "--paginate", "--slurp"],
            stdout = dumps(
                [[{"name": name, "commit": {"sha": sha}} for name, sha in tags]]
            )
        )

    assert Actions.read().lifts == (
        ActionLift(
            current  = "v5.0.1",
            home     = ".github",
            name     = "jdx/mise-action",
            newest   = "v5.1.1",
            pinned   = PINNED,
            released = NOW,
            target   = TARGET
        ),
    )


def test_the_action_write_moves_every_step_pinning_a_lifted_commit(tree: Writer):
    """
    Asserts that the write replaces the pinned commit with its target in
    each workflow and composite action manifest naming it, leaving the file
    naming no lifted commit as it was.
    """
    workflow = tree(
        ".github/workflows/ci.yml",
        f"jobs:\n  check:\n    steps:\n      - uses: actions/cache@{PINNED}\n"
        f"      - uses: actions/cache/restore@{PINNED}\n"
    )
    manifest = tree(
        ".github/actions/provision/action.yml",
        f"runs:\n  steps:\n    - uses: actions/checkout@{TARGET}\n"
    )
    Actions(
        lifts = (
            ActionLift(
                current = "v6.0.0",
                home    = ".github",
                name    = "actions/cache",
                newest  = "v6.1.0",
                pinned  = PINNED,
                target  = TARGET
            ),
        )
    ).write(workflow.parents[2])

    assert workflow.read_text(encoding="utf-8").count(f"@{TARGET}") == 2
    assert manifest.read_text(encoding="utf-8") == (
        f"runs:\n  steps:\n    - uses: actions/checkout@{TARGET}\n"
    )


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


@mark.parametrize(
    "spelled",
    [
        param("", id="never"),
        param('"hatchling==1.32.0", "hatchling==1.32.0"', id="twice")
    ]
)
def test_the_requirements_write_refuses_a_pin_its_file_spells_other_than_once(
    spelled : str,
    tree    : Writer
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


def test_the_package_report_reads_each_package_the_dry_run_moves(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the report reads an update, an addition, and a removal out
    of uv's dry run, and names against an update each advisory the audit
    reports whose fix its newest version reaches.
    """
    fp.register(
        DRY,
        stderr = "Resolved 4 packages in 1ms\n"
        "Update cyclopts v4.25.2 -> v5.1.1\n"
        "Add opentelemetry-api v1.45.0\n"
        "Remove packaging v26.3\n"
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

    assert list(Packages.reported("uv.lock")) == [
        lift().model_copy(update={"clears": ("GHSA-1",)}),
        lift("opentelemetry-api", current=None, newest="1.45.0"),
        lift("packaging", current="26.3", newest=None)
    ]


def test_the_package_report_reads_each_scripts_lockfile_through_its_script(
    answering   : Answering,
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tree        : Writer
):
    """
    Asserts that the report reads `uv.lock` and the lockfile beside each
    task script declaring its own dependencies, pointing uv at the script
    for the second, and dates each release a package moves to through PyPI.
    """
    tree(
        ".mise/tasks/gha/summarize.py",
        '# /// script\n# dependencies = ["minijinja==2.24.0"]\n# ///\n'
    )
    script = ["--script", ".mise/tasks/gha/summarize.py"]
    fp.register(DRY, stderr="Update coverage v7.16.1 -> v7.16.2\n")
    fp.register([*DRY, *script], stderr="Update minijinja v2.24.0 -> v2.25.0\n")
    monkeypatch.setattr(Vulnerability, "audited", classmethod(lambda cls, *scope: []))
    answering(Upload, UPLOAD, UPLOAD)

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
    answering : Answering,
    fp        : FakeProcess,
    tree      : Writer
):
    """
    Asserts that the requirements resolve the build requirement's newest
    release beside its dependencies, naming a lift for each exact pin that
    trails the resolution, and none for a pin that names no one version.
    """
    tree(
        "pyproject.toml",
        '[build-system]\nrequires = ["hatchling==1.32.0"]\n\n[tool.uv]\n'
        'build-constraint-dependencies = ["Trove-Classifiers==2026.6.1.19", '
        '"packaging==26.3", "pluggy>=1"]\n'
    )
    tree(".mise/tasks/plain.py", "print()\n")
    fp.register(
        ["uv", "pip", "compile", "--no-annotate", "--no-header", "--quiet", "-"],
        stdout = "hatchling==1.32.4\npackaging==26.3\npluggy==1.6.0\n"
        "trove-classifiers==2026.9.21.13\n"
    )
    answering(Upload, UPLOAD, UPLOAD)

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


def test_the_requirements_write_moves_each_pin_in_the_file_spelling_it(tree: Writer):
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


def test_the_site_report_reads_each_row_bun_outdated_draws(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the report reads each package out of the table `bun
    outdated` draws in color, dates its latest release through `bun info`,
    and names each advisory the audit reports whose range leaves the latest
    release out.
    """
    bar = "\N{BOX DRAWINGS LIGHT VERTICAL}"
    fp.register(
        ["bun", "outdated"],
        stdout = "\x1b[1mbun outdated\x1b[0m\n"
        f"{bar} \x1b[34mPackage\x1b[0m {bar} Current {bar} Update {bar} Latest {bar}\n"
        f"{bar} vite\x1b[2m (dev)\x1b[0m {bar} 8.3.0 {bar} 8.3.0 "
        f"{bar} 8.3.\x1b[32m3\x1b[0m {bar}\n"
    )
    monkeypatch.setattr(
        Advisory,
        "audited",
        classmethod(
            lambda cls, folder: {
                "vite": [
                    Advisory(
                        url                 = f"https://example.test/{name}",
                        vulnerable_versions = range
                    )
                    for name, range in (("GHSA-1", "<8.3.3"), ("GHSA-2", "<9.0.0"))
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


def test_the_site_write_pins_each_release_with_its_override_and_refreshes_the_lockfile(
    fp   : FakeProcess,
    tree : Writer
):
    """
    Asserts that the write pins each latest release exactly in
    `docs/package.json`, moves the `overrides` entry holding the same
    package with it, and refreshes the lockfile through `bun update`.
    """
    manifest = tree(
        "docs/package.json",
        dumps(
            {
                "devDependencies" : {"katex": "0.18.2", "vite": "8.3.0"},
                "overrides"       : {"katex": "0.18.2"}
            }
        )
    )
    fp.register(["bun", "update", "--ignore-scripts", "--lockfile-only"])
    Site(
        lifts = (
            lift(
                current = "0.18.2",
                home    = "docs/package.json",
                name    = "katex",
                newest  = "0.19.0"
            ),
            lift(
                current = "8.3.0",
                home    = "docs/package.json",
                name    = "vite",
                newest  = "8.3.3"
            )
        )
    ).write(manifest.parents[1])

    assert loads(manifest.read_text(encoding="utf-8")) == {
        "devDependencies" : {"katex": "0.19.0", "vite": "8.3.3"},
        "overrides"       : {"katex": "0.19.0"}
    }
    assert fp.call_count(["bun", "update", "--ignore-scripts", "--lockfile-only"]) == 1


@mark.parametrize(
    "tag, lifted",
    [
        param("v2026.10.3", True, id="a newer release"),
        param("v2026.10.0", False, id="the floor itself")
    ]
)
def test_the_floor_names_a_lift_where_mises_latest_release_is_newer(
    fp     : FakeProcess,
    lifted : bool,
    tag    : str,
    tree   : Writer
):
    """
    Asserts that the floor names a lift to mise's latest release only where
    that release is newer than the floor `.mise/config.toml` sets.
    """
    tree(".mise/config.toml", 'min_version = "2026.10.0"\n')
    fp.register(
        ["gh", "api", "repos/jdx/mise/releases/latest"],
        stdout = dumps({"published_at": NOW.isoformat(), "tag_name": tag})
    )

    assert Floor.read().lifts == ((
        lift(
            current  = "2026.10.0",
            home     = ".mise/config.toml",
            name     = "mise",
            newest   = "2026.10.3",
            released = NOW
        ),
    ) if lifted else ())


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
    "returncodes, passed",
    [
        param((0, 0, 0), True, id="every step passes"),
        param((0, 0, 1), False, id="the verify fails")
    ]
)
def test_an_attempt_runs_the_lift_in_a_clone_it_junks(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    passed      : bool,
    returncodes : tuple[int, ...],
    tree        : Writer
):
    """
    Asserts that an attempt clones the checkout, lays its uncommitted
    changes and its untracked files over the clone, runs the clone's own
    write holding the lift back, builds `.venv` again, and runs `mise
    verify` there, recording what each step printed in the log and renaming
    the clone's scratch to end in `.junk`.
    """
    scratch = tree("scratch/.keep", "").parent
    tree("notes.txt", "untracked\n")
    monkeypatch.setattr(Lifts, "scratch", scratch)
    held = lift()
    fp.register(["git", "clone", "--quiet", "--shared", ".", fp.any(max=1, min=1)])
    fp.register(["git", "diff", "--binary", "HEAD"], stdout=b"diff --git a/x b/x\n")
    fp.register(["git", "-C", fp.any(max=1, min=1), "apply"])
    fp.register(
        ["git", "ls-files", "--exclude-standard", "--others", "-z"],
        stdout = "notes.txt\0"
    )
    for argv, returncode in zip(
        (
            ["mise", "run", "lock:lift", "--", "--write", "--hold", "cyclopts"],
            ["mise", "x", "--", "uv", "venv", "--clear", "--quiet"],
            ["mise", "run", "repo:verify"]
        ),
        returncodes,
        strict = True
    ):
        fp.register(argv, returncode=returncode, stdout=f"{argv[-1]} ran\n")

    attempt = Lifts(found=()).attempt(held, scratch.parent / "logs")

    junked, = scratch.glob("tidemark-lift.*.junk")
    assert attempt == Attempt(
        held   = held,
        log    = scratch.parent / "logs/without-cyclopts.log",
        passed = passed
    )
    assert (junked / "repo/notes.txt").read_text(encoding="utf-8") == "untracked\n"
    assert attempt.log.read_text(encoding="utf-8").splitlines() == [
        "cyclopts ran", "--quiet ran", "repo:verify ran"
    ]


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
                    home    = "docs/package.json",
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


def test_the_tool_report_dates_each_newest_release_mise_lists(fp: FakeProcess):
    """
    Asserts that the report reads each tool mise's report names behind its
    newest release, dated by the time `mise ls-remote` lists that release
    under, and undated where mise lists none for it.
    """
    fp.register(
        ["mise", "outdated", "--bump", "--json", "--local"],
        stdout = dumps(
            {
                "gh" : {"bump": "2.102.0", "requested": "2.101.0"},
                "uv" : {"bump": "0.12.23", "requested": "0.12.13"}
            }
        )
    )
    fp.register(
        ["mise", "ls-remote", "--json", "gh", "2.102.0"],
        stdout = dumps([{"version": "2.102.0"}])
    )
    fp.register(
        ["mise", "ls-remote", "--json", "uv", "0.12.23"],
        stdout = dumps([{"created_at": NOW.isoformat(), "version": "0.12.23"}])
    )

    assert Tools.read().lifts == (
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


def test_the_tool_write_keeps_the_aligned_layout_and_moves_the_uv_requirement(
    tree: Writer
):
    """
    Asserts that the write moves each tool pin and the floor while every key
    keeps the padding that aligns it, and moves `required-version` with the
    `uv` pin.
    """
    config = tree(
        ".mise/config.toml",
        'min_version = "2026.10.0"\n\n[tools]\ngh = "2.101.0"\n'
        'node            = "26.9.0"\nuv              = "0.12.13"\n'
    )
    manifest = tree(
        "pyproject.toml",
        '[tool.uv]\npython-downloads = "never"\nrequired-version = "==0.12.13"\n'
    )
    Tools(
        lifts = (
            lift(
                current = "26.9.0",
                home    = ".mise/config.toml",
                name    = "node",
                newest  = "26.10.0"
            ),
            lift(
                current = "0.12.13",
                home    = ".mise/config.toml",
                name    = "uv",
                newest  = "0.12.23"
            )
        )
    ).write(config.parents[1])
    Floor(
        lifts = (lift(
            current = "2026.10.0",
            home    = ".mise/config.toml",
            name    = "mise",
            newest  = "2026.10.3"
        ),)
    ).write(
        config.parents[1]
    )

    assert (
        config.read_text(encoding="utf-8"),
        manifest.read_text(encoding="utf-8")
    ) == (
        'min_version = "2026.10.3"\n\n[tools]\ngh = "2.101.0"\n'
        'node            = "26.10.0"\nuv              = "0.12.23"\n',
        '[tool.uv]\npython-downloads = "never"\nrequired-version = "==0.12.23"\n'
    )


def test_the_tool_write_leaves_the_uv_requirement_where_no_uv_lift_moves_it(
    tree: Writer
):
    """
    Asserts that a write lifting no `uv` pin leaves `required-version` in
    `pyproject.toml` as it stood.
    """
    config   = tree(".mise/config.toml", '[tools]\nnode = "26.9.0"\n')
    manifest = tree("pyproject.toml", '[tool.uv]\nrequired-version = "==0.12.13"\n')
    Tools(
        lifts = (lift(
            current = "26.9.0",
            home    = ".mise/config.toml",
            name    = "node",
            newest  = "26.10.0"
        ),)
    ).write(config.parents[1])

    assert (
        config.read_text(encoding="utf-8"),
        manifest.read_text(encoding="utf-8")
    ) == ('[tools]\nnode = "26.10.0"\n', '[tool.uv]\nrequired-version = "==0.12.13"\n')


def test_the_write_runs_each_manager_then_locks_installs_relocks_and_renders(
    fp          : FakeProcess,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the write runs each manager's own write in the managers'
    order, and then, in the checkout it writes, locks the tools, installs
    them, re-resolves every lockfile, and renders the files `docs:render`
    lays out.
    """
    written = []
    for kind in Lifts.managers:
        monkeypatch.setattr(
            kind,
            "write",
            lambda self, root: written.append((type(self), root))
        )
    fp.register(["mise", fp.any()], occurrences=4)
    Lifts(found=tuple(kind(lifts=()) for kind in Lifts.managers)).write(tmp_path)

    assert written == [(kind, tmp_path) for kind in Lifts.managers]
    assert list(fp.calls) == [
        ["mise", "lock"],
        ["mise", "install"],
        ["mise", "run", "lock:sync"],
        ["mise", "run", "docs:render"]
    ]
