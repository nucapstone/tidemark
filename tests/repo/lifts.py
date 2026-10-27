"""
Pins what each manager reads out of its own report and writes
into a checkout, with every command a manager runs answered by
`pytest-subprocess`, the lockfile `uv pip compile` writes answered through
the `compiled` fixture, and every audit's advisories posed in memory, as
`tests/repo/registries.py` reads them through the audits' own commands,
beside the rule a lift crosses a major version by, the order a write
runs its steps in, the attempts a trial makes in a scratch clone, and the
environment each step there runs under.
"""

from common.tasks import Compiler, TreeWriter
from datetime     import UTC, datetime, timedelta
from json         import dumps, loads
from os           import pathsep
from pathlib      import Path
from pytest            import (
    CaptureFixture, FixtureRequest, MonkeyPatch, fixture, mark, param, raises
)
from pytest_subprocess            import FakeProcess
from pytest_subprocess.fake_popen import FakePopen
from rich.console                 import Console
from subprocess   import CalledProcessError
from sysconfig    import get_path
from time_machine import TimeMachineFixture

from hooks.sweep import Sweep
from tidemark.repo.lifts      import (
    ActionLift, Actions, Attempt, Images, Lift, Lifts, Packages, Requirements, Site,
    Tools,
    Trial, cloned
)
from tidemark.repo.registries import Advisory, Vulnerability

CLONE = ["git", "clone", "--quiet", "--shared", ".", FakeProcess.any(max=1, min=1)]
DRY   = [
    "uv", "lock", "--color", "never", "--dry-run", "--no-locked", "--upgrade"
]
IMAGE    = "ghcr.io/actions/actions-runner"
MANIFEST = {
    "devDependencies" : {"katex": "0.18.2", "vite": "8.3.0"},
    "overrides"       : {"katex": "0.18.2"}
}
NOW      = datetime(2026, 10, 6, 12, tzinfo=UTC)
OUTDATED = ["mise", "outdated", "--bump", "--json"]
PINNED   = "a" * 40
SCRIPTS  = get_path("scripts")
TARGET   = "b" * 40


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


def pinned(digest: str, tag: str) -> str:
    """
    Poses the `.mise/config.toml` whose `shipyard:serve` block pins the
    runner image by the digest `digest` writes in hex, at `tag`.

    Returns:
        The file's text.
    """
    return (
        f'[tasks."shipyard:serve".env]\n'
        f'SHIPYARD_IMAGE = "{IMAGE}:{tag}@sha256:{digest}"\n'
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
    fp.register(CLONE)
    fp.register(["git", "diff", "--binary", "HEAD"], stdout=b"")
    fp.register(["git", "ls-files", "--exclude-standard", "--others", "-z"])

    cloned(tmp_path / "clone")

    assert [call[1] for call in fp.calls] == ["clone", "diff", "ls-files"]


@fixture
def scratch() -> Path:
    """
    Reads the directory the sweep clears, which the autouse `environment`
    fixture points at an empty directory the test owns.

    Returns:
        That directory.
    """
    return Sweep.scratch()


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


def test_the_action_report_names_each_repository_whose_latest_release_moves_its_pin(
    fp   : FakeProcess,
    tree : TreeWriter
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
            [
                "gh", "release", "view", "--json",
                "publishedAt,tagName", "--repo", repository
            ],
            stdout = dumps({"publishedAt": NOW.isoformat(), "tagName": tags[-1][0]})
        )
        fp.register(
            ["git", "ls-remote", "--tags", f"https://github.com/{repository}"],
            stdout = "".join(f"{sha}\trefs/tags/{name}\n" for name, sha in tags)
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


def test_the_action_write_moves_every_step_pinning_a_lifted_commit(tree: TreeWriter):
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


@mark.parametrize(
    "latest, lifts",
    [
        param(
            "v2.339.0",
            (lift(
                current  = "2.338.2",
                home     = ".mise/config.toml",
                name     = IMAGE,
                newest   = "2.339.0",
                released = NOW
            ),),
            id = "a newer runner release"
        ),
        param("v2.338.2", (), id="the release the image is tagged with")
    ]
)
def test_the_image_report_names_the_runner_release_past_the_images_tag(
    fp     : FakeProcess,
    latest : str,
    lifts  : tuple[Lift, ...],
    tree   : TreeWriter
):
    """
    Asserts that the report reads the image `shipyard:serve` pins and names
    a lift where the latest release of `actions/runner` names another runner
    than the image's tag, dated by that release.
    """
    tree(".mise/config.toml", pinned(PINNED, "2.338.2"))
    fp.register(
        [
            "gh", "release", "view", "--json",
            "publishedAt,tagName", "--repo", "actions/runner"
        ],
        stdout = dumps({"publishedAt": NOW.isoformat(), "tagName": latest})
    )

    assert Images.read().lifts == lifts


def test_the_image_write_pins_the_newest_tag_by_the_digest_crane_reads(
    fp   : FakeProcess,
    tree : TreeWriter
):
    """
    Asserts that the write pins the image at its newest tag by the digest
    `crane digest` reads off the registry for that tag.
    """
    mise = tree(".mise/config.toml", pinned(PINNED, "2.338.2"))
    fp.register(["crane", "digest", f"{IMAGE}:2.339.0"], stdout=f"sha256:{TARGET}\n")
    Images(
        lifts = (lift(
            current = "2.338.2",
            home    = ".mise/config.toml",
            name    = IMAGE,
            newest  = "2.339.0"
        ),)
    ).write(mise.parents[1])

    assert mise.read_text(encoding="utf-8") == pinned(TARGET, "2.339.0")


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
    tree(
        ".mise/tasks/gha/summarize.py",
        '# /// script\n# dependencies = ["minijinja==2.24.0"]\n# ///\n'
    )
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
    tree(".mise/tasks/plain.py", "print()\n")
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


@mark.parametrize(
    "lifts, pinned, updates",
    [
        param(
            (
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
            ),
            {
                "devDependencies" : {"katex": "0.19.0", "vite": "8.3.3"},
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
    `docs/package.json`, moves the `overrides` entry holding the same
    package with it, and refreshes the lockfile through `bun update`, and
    that a lift holding no site pin leaves the manifest as it stands and
    runs no `bun update`, which would move the packages beneath the pins.
    """
    manifest = tree("docs/package.json", dumps(MANIFEST))
    fp.register(["bun", "update", "--ignore-scripts", "--lockfile-only"])
    Site(lifts=lifts).write(manifest.parents[1])

    assert loads(manifest.read_text(encoding="utf-8")) == pinned
    assert fp.call_count(
        ["bun", "update", "--ignore-scripts", "--lockfile-only"]
    ) == updates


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
    "name, inherited, expected",
    [
        *(
            param(name, "set", None, id=f"{name}, which uv run sets")
            for name in sorted(Lifts.uv_run)
        ),
        param(
            "PATH",
            pathsep.join([SCRIPTS, "/usr/bin", SCRIPTS]),
            "/usr/bin",
            id = "the scripts folder uv run puts first on PATH"
        ),
        param("__MISE_DIFF", "diff", "diff", id="the diff a nested mise takes back"),
        param(
            "PYTHONPYCACHEPREFIX",
            "/checkout/.cache/pycache",
            "/checkout/.cache/pycache",
            id = "a value mise set for the checkout"
        )
    ]
)
def test_each_clone_step_runs_under_the_environment_mise_gave_the_task(
    expected    : str | None,
    fp          : FakeProcess,
    inherited   : str,
    monkeypatch : MonkeyPatch,
    name        : str,
    stepped     : list[FakePopen],
    tmp_path    : Path
):
    """
    Asserts that each step an attempt runs inside its clone takes the
    task's environment without what `uv run` set to start the task in the
    checkout's `.venv`, while every variable mise set reaches the step
    as the task received it, so the mise inside the clone takes back the
    checkout's activation through `__MISE_DIFF` itself.
    """
    monkeypatch.setenv(name, inherited)
    fp.register(CLONE)
    fp.register(["git", "diff", "--binary", "HEAD"], stdout=b"")
    fp.register(["git", "ls-files", "--exclude-standard", "--others", "-z"])

    Lifts(found=()).attempt(None, tmp_path / "logs")

    assert [step.kwargs["env"].get(name) for step in stepped] == [expected] * 3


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
        [*OUTDATED, "--local"],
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


def test_the_tool_report_names_each_tool_a_task_pins_for_itself_to_mise(
    fp   : FakeProcess,
    tree : TreeWriter
):
    """
    Asserts that the report names each tool a task pins for itself to `mise
    outdated` at the release the task's `tools` table pins, beside the
    floor, since mise's report of the project leaves a task's tools out.
    """
    tree(
        ".mise/config.toml",
        'min_version = "2026.10.0"\n\n[tasks."shipyard:serve".tools]\n'
        'podman = { os = ["macos/arm64"], version = "6.1.4" }\n'
    )
    fp.register([*OUTDATED, "--local"], stdout="{}")
    fp.register(
        [*OUTDATED, "aqua:jdx/mise@2026.10.0", "podman@6.1.4"],
        stdout = dumps(
            {
                "aqua:jdx/mise" : {"bump": None, "requested": "2026.10.0"},
                "podman"        : {"bump": "6.2.0", "requested": "6.1.4"}
            }
        )
    )
    fp.register(
        ["mise", "ls-remote", "--json", "podman", "6.2.0"],
        stdout = dumps([{"version": "6.2.0"}])
    )

    assert Tools.read().lifts == (
        lift(
            current = "6.1.4",
            home    = ".mise/config.toml",
            name    = "podman",
            newest  = "6.2.0"
        ),
    )


@mark.parametrize(
    "config, lifted, written, required",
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
            'node            = "26.10.0"\nuv              = "0.12.23"\n',
            "==0.12.23",
            id = "the floor and uv beside another tool"
        ),
        param(
            '[tools]\nnode = "26.9.0"\n',
            {"node": ("26.9.0", "26.10.0")},
            '[tools]\nnode = "26.10.0"\n',
            "==0.12.13",
            id = "no uv lift"
        ),
        param(
            '[tasks."shipyard:serve".tools]\npodman = { os = ["macos/arm64"], '
            'version = "6.1.4" }\nvfkit  = { version = "0.6.4" }\n\n'
            '[tools]\nuv = "0.12.13"\n',
            {"podman": ("6.1.4", "6.2.0")},
            '[tasks."shipyard:serve".tools]\npodman = { os = ["macos/arm64"], '
            'version = "6.2.0" }\nvfkit  = { version = "0.6.4" }\n\n'
            '[tools]\nuv = "0.12.13"\n',
            "==0.12.13",
            id = "a task's own tool"
        )
    ]
)
def test_the_tool_write_keeps_the_aligned_layout_and_moves_the_uv_requirement_with_uv(
    config   : str,
    lifted   : dict[str, tuple[str, str]],
    required : str,
    tree     : TreeWriter,
    written  : str
):
    """
    Asserts that the write moves each tool pin and the floor while every
    key keeps the padding that aligns it, and moves `required-version` in
    `pyproject.toml` with the `uv` pin alone.
    """
    mise     = tree(".mise/config.toml", config)
    manifest = tree(
        "pyproject.toml",
        '[tool.uv]\npython-downloads = "never"\nrequired-version = "==0.12.13"\n'
    )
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
