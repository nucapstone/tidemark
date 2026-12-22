"""
Pins the `site:replay` task and its steps, covering the alias it answers to,
the sources of its build step, and the files its compare step names.
"""

from common.tasks import TaskLoader
from json         import loads as parsed
from pathlib      import Path, PurePosixPath
from pytest       import CaptureFixture, Config, MonkeyPatch, mark, param
from subprocess   import run
from tomllib      import loads
from types        import SimpleNamespace

from tidemark.tooling.repo.replays import Compared, Differing, Replay

pytestmark = mark.reads(
    ".mise",
    lists = ["docs", "pyproject.toml", "src/tidemark/site/identity/fonts"]
)


@mark.parametrize(
    "marker, receipt, step",
    [
        param("built", "repo/docs/.vitepress/dist/index.html", "build", id="build"),
        param("checked", "checks.json", "check", id="check"),
        param("seeded", "seed/seeded.json", "seed", id="seed")
    ]
)
def test_a_step_runs_again_wherever_its_clone_lost_the_last_run(
    marker       : str,
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    receipt      : str,
    step         : str,
    tmp_path     : Path
):
    """
    Asserts that each step, under the project's task settings, runs again
    for the same inputs once the replay folder or its clone is made again or
    a run fails partway, and is skipped otherwise.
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
    folder = tmp_path / ".cache/replay"
    task   = tmp_path / ".mise/tasks/step"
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
        f"[settings.task]\nsource_freshness_hash_contents = {str(hashed).lower()}\n",
        encoding = "utf-8"
    )
    for name, value in (
        ("MISE_CEILING_PATHS", tmp_path.parent),
        ("MISE_STATE_DIR", tmp_path / "state"),
        ("MISE_TRUSTED_CONFIG_PATHS", tmp_path)
    ):
        monkeypatch.setenv(name, str(value))
    monkeypatch.delenv("REPLAYED", raising=False)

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
        monkeypatch.setenv("STATUS", str(status))
        assert run(["mise", "run", "step"], cwd=tmp_path).returncode == status
        ran.append((tmp_path / "runs").read_text(encoding="utf-8").count("\n"))

    assert ran == [1, 2, 3, 4, 5, 5]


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
