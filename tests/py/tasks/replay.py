"""
Pins the `site:replay` task and its steps, covering when each step runs
again, the marker it leaves in its clone, the alias the task answers to, the
sources of its build step, and the files its compare step names.
"""

from collections.abc import Callable
from common.tasks    import TaskLoader
from json            import dumps, loads as parsed
from pathlib         import Path, PurePosixPath
from pytest          import CaptureFixture, Config, MonkeyPatch, fixture, mark, param, raises
from subprocess      import run
from tomllib         import loads
from types           import SimpleNamespace
from typing          import NoReturn

from tidemark.tooling.repo.replays import Compared, Differing, Replay

pytestmark = mark.reads(
    ".mise",
    lists = ["docs", "pyproject.toml", "src/tidemark/site/identity/fonts"]
)


def interrupted() -> NoReturn:
    """
    Stands in for a step's work stopped partway.
    """
    raise KeyboardInterrupt


@fixture
def replay_task(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    tmp_path     : Path
) -> Callable[[str, str, str], Callable[..., int]]:
    """
    Makes the factory of a mise task under `tmp_path` carrying one replay
    step's header over a stand-in body, under the project's task settings.

    Returns:
        The function taking the marker the body leaves in the clone, the
        receipt it writes, and the step, whose result runs the task to the
        exit status it is given and counts the runs of the body so far.
    """
    def declared(marker: str, receipt: str, step: str) -> Callable[..., int]:
        """
        Writes the task and its project's settings.

        Returns:
            The function running the task.
        """
        root   = pytestconfig.rootpath
        header = [
            line for line in (
                root / f".mise/tasks/site/replay/{step}.py"
            ).read_text(encoding="utf-8").splitlines()
            if line.startswith("# MISE")
        ]
        hashed = loads(
            (root / ".mise/config.toml").read_text(encoding="utf-8")
        )["settings"]["task"]["source_freshness_hash_contents"]
        task = tmp_path / ".mise/tasks/step"
        task.parent.mkdir(parents=True)
        task.write_text(
            "\n".join(
                [
                    "#!/usr/bin/env bash",
                    *header,
                    f"mkdir -p $(dirname {receipt})",
                    f"touch {receipt}",
                    "echo >> ../../runs", "[ $STATUS = 0 ] || exit $STATUS",
                    f"touch repo/.cache/{marker}"
                ]
            ),
            encoding = "utf-8"
        )
        task.chmod(0o755)
        (tmp_path / "mise.toml").write_text(
            f"[settings.task]\nsource_freshness_hash_contents = {dumps(hashed)}\n",
            encoding = "utf-8"
        )
        for name, value in (
            ("MISE_CEILING_PATHS", tmp_path.parent),
            ("MISE_STATE_DIR", tmp_path / "state"),
            ("MISE_TRUSTED_CONFIG_PATHS", tmp_path)
        ):
            monkeypatch.setenv(name, str(value))
        monkeypatch.delenv("REPLAYED", raising=False)

        def ran(status: int = 0) -> int:
            """
            Runs the task, whose body exits with `status`.

            Returns:
                The number of runs of the body so far.
            """
            monkeypatch.setenv("STATUS", str(status))
            assert run(["mise", "run", "step"], cwd=tmp_path).returncode == status

            return (tmp_path / "runs").read_text(encoding="utf-8").count("\n")

        return ran

    return declared


@mark.parametrize(
    "marker, receipt, step",
    [
        param("built", "repo/docs/.vitepress/dist/index.html", "build", id="build"),
        param("checked", "checks.json", "check", id="check"),
        param("seeded", "seed/seeded.json", "seed", id="seed")
    ]
)
def test_a_step_runs_again_wherever_its_clone_lost_the_last_run(
    marker      : str,
    receipt     : str,
    replay_task : Callable[[str, str, str], Callable[..., int]],
    step        : str,
    tmp_path    : Path
):
    """
    Asserts that each step, under the project's task settings, runs again
    for the same inputs once the replay folder or its clone is made again or
    a run fails partway, and is skipped otherwise.
    """
    folder   = tmp_path / ".cache/replay"
    replayed = replay_task(marker, receipt, step)

    ran = []
    for lost, status in (
        (None, 0),
        (folder, 0),
        (folder, 1),
        (None, 0),
        (folder / "repo", 0),
        (None, 0)
    ):
        if lost:
            lost.rename(tmp_path / f"lost-{len(ran)}")
        (folder / "repo/.cache").mkdir(exist_ok=True, parents=True)
        (folder / "options.json").write_text("{}", encoding="utf-8")
        (folder / "repo/pyproject.toml").write_text("", encoding="utf-8")
        ran.append(replayed(status))

    assert ran == [1, 2, 3, 4, 5, 5]


@mark.parametrize(
    "marker, receipt, step",
    [
        param("checked", "checks.json", "check", id="check"),
        param(
            "compared",
            "repo/docs/.vitepress/dist/replay.json",
            "compare",
            id = "compare"
        )
    ]
)
def test_a_step_reading_the_clone_s_commit_runs_again_after_a_new_one(
    marker      : str,
    receipt     : str,
    replay_task : Callable[[str, str, str], Callable[..., int]],
    step        : str,
    tmp_path    : Path
):
    """
    Asserts that the check and compare steps run again once `commit.json`
    names another commit, and are skipped while it names the same one, so no
    replay reads a verdict taken at an earlier commit.
    """
    folder   = tmp_path / ".cache/replay"
    replayed = replay_task(marker, receipt, step)
    (folder / "repo/.cache").mkdir(parents=True)

    ran = []
    for commit in ("abc123", "abc123", "def456"):
        (folder / "commit.json").write_text(
            dumps({"commit": commit}),
            encoding = "utf-8"
        )
        ran.append(replayed())

    assert ran == [1, 1, 2]


@mark.parametrize(
    "marker, step",
    [
        param("built", "build", id="build"),
        param("checked", "check", id="check"),
        param("seeded", "seed", id="seed")
    ]
)
def test_a_step_marks_its_clone_only_once_its_work_ends(
    load_task   : TaskLoader,
    marker      : str,
    monkeypatch : MonkeyPatch,
    step        : str,
    tmp_path    : Path
):
    """
    Asserts that each step writes its marker after its work ends without an
    error, never before the work starts.
    """
    finished = tmp_path / "repo/.cache" / marker
    finished.parent.mkdir(parents=True)
    monkeypatch.chdir(tmp_path)
    marked = []
    monkeypatch.setattr(
        Replay,
        "from_environment",
        lambda: SimpleNamespace(**{step: lambda: marked.append(finished.exists())})
    )

    load_task(f".mise/tasks/site/replay/{step}.py")

    assert (marked, finished.exists()) == ([False], True)


@mark.parametrize(
    "marker, step, work, raised, status",
    [
        param(
            "built",
            "build",
            interrupted,
            KeyboardInterrupt,
            "^$",
            id = "build interrupted"
        ),
        param("built", "build", lambda: 1, SystemExit, "^1$", id="build failing"),
        param(
            "checked",
            "check",
            interrupted,
            KeyboardInterrupt,
            "^$",
            id = "check interrupted"
        ),
        param(
            "seeded",
            "seed",
            interrupted,
            KeyboardInterrupt,
            "^$",
            id = "seed interrupted"
        ),
        param("seeded", "seed", lambda: 1, SystemExit, "^1$", id="seed failing")
    ]
)
def test_a_step_that_stops_leaves_its_clone_unmarked(
    load_task   : TaskLoader,
    marker      : str,
    monkeypatch : MonkeyPatch,
    raised      : type[BaseException],
    status      : str,
    step        : str,
    tmp_path    : Path,
    work        : Callable[[], int]
):
    """
    Asserts that each step removes the last run's marker before its work
    starts and writes none once the work is interrupted or returns a failing
    status, which the step exits with.
    """
    finished = tmp_path / "repo/.cache" / marker
    finished.parent.mkdir(parents=True)
    finished.touch()
    monkeypatch.chdir(tmp_path)
    marked = []

    def working() -> int:
        """
        Records whether the marker stands as the work starts, then ends it
        as `work` does.
        """
        marked.append(finished.exists())

        return work()

    monkeypatch.setattr(
        Replay,
        "from_environment",
        lambda: SimpleNamespace(**{step: working})
    )

    with raises(raised, match=status):
        load_task(f".mise/tasks/site/replay/{step}.py")

    assert (marked, finished.exists()) == ([False], False)


def test_the_build_step_reruns_for_a_change_to_any_file_the_site_reads(
    pytestconfig: Config
):
    """
    Asserts that every file the repository tracks under `docs/`, beside
    `pyproject.toml` and the faces the cards set their words from, matches
    a source of the build step, apart from the suites, the linters'
    configuration, and the classroom's documents, which the site's build
    never reads, so a replay changing one file alone rebuilds.
    """
    root    = pytestconfig.rootpath
    task    = (root / ".mise/tasks/site/replay/build.py").read_text(encoding="utf-8")
    sources = loads(
        "\n".join(
            line.removeprefix("# MISE")
            for line in task.splitlines()
            if line.startswith("# MISE")
        )
    )["sources"]
    tracked = run(
        [
            "git", "ls-files", "docs",
            "pyproject.toml", "src/tidemark/site/identity/fonts"
        ],
        capture_output = True,
        check          = True,
        cwd            = root,
        encoding       = "utf-8"
    ).stdout.splitlines()
    read = [
        file for file in tracked
        if not file.startswith(
            (
                "docs/.vitepress/config/", "tests/site/", "docs/classroom/documents/"
            )
        )
    ]

    assert [
        file for file in read
        if not any(
            PurePosixPath(file).full_match(
                source.removeprefix("repo/")
            ) for source in sources
        )
    ] == []


def test_the_replay_answers_to_its_alias(pytestconfig: Config):
    """
    Asserts that `mise replay` names the `site:replay` task.
    """
    listed = run(
        ["mise", "tasks", "info", "--json", "replay"],
        capture_output = True,
        check          = True,
        cwd            = pytestconfig.rootpath,
        encoding       = "utf-8"
    ).stdout

    assert parsed(listed)["name"] == "site:replay"


@mark.parametrize(
    "path, line",
    [
        param(
            ".mise/tasks/site/replay/_default",
            'tidemark replay "$@"',
            id = "site:replay"
        ),
        param(
            ".mise/config.toml",
            "tidemark replay {{ usage.replay }}",
            id = "setup"
        )
    ]
)
def test_each_task_hands_its_tag_to_the_command(
    line         : str,
    path         : str,
    pytestconfig : Config
):
    """
    Asserts that `site:replay` forwards its arguments to `tidemark replay`
    and `setup --replay` its tag, since a task dropping either replays the
    working tree in place of the release.
    """
    assert line in (pytestconfig.rootpath / path).read_text(encoding="utf-8")


@mark.parametrize(
    "differ, printed",
    [
        param(None, "", id="no release"),
        param(
            [
                Differing(file="a.js", held="both", visuals=[]),
                Differing(file="b.js", held="rebuilt", visuals=["heights", "tides"])
            ],
            "b.js appears only in the rebuild, feeding heights, tides\n",
            id = "one feeding visuals"
        ),
        param(
            [Differing(file="c.json", held="released", visuals=[])],
            "c.json appears only in the release\n",
            id = "release alone"
        ),
        param(
            [Differing(file="d.js", held="both", visuals=["tides"])],
            "d.js differs, feeding tides\n",
            id = "both sites"
        )
    ]
)
def test_the_compare_step_names_files_unique_to_a_site_and_those_feeding_visuals(
    capsys      : CaptureFixture[str],
    differ      : list[Differing] | None,
    load_task   : TaskLoader,
    monkeypatch : MonkeyPatch,
    printed     : str
):
    """
    Asserts that the `site:replay:compare` step prints one line for each
    file unique to either site or feeding a visual that changed, naming the
    site and the visuals where applicable. Shared files that differ but feed
    no visual appear only in the verdict's count.
    """
    compared = None if differ is None else Compared(differ=differ, same=9)
    monkeypatch.setattr(
        Replay,
        "from_environment",
        lambda: SimpleNamespace(compare=lambda: compared)
    )

    load_task(".mise/tasks/site/replay/compare.py")

    assert capsys.readouterr().out == printed
