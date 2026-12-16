"""
Pins the `site:replay` task and its steps, covering the alias it answers to,
the sources of its build step, and the files its compare step names.
"""

from common.tasks import TaskLoader
from json         import loads as parsed
from pathlib      import PurePosixPath
from pytest       import CaptureFixture, Config, MonkeyPatch, mark, param
from subprocess   import run
from tomllib      import loads
from types        import SimpleNamespace

from tidemark.tooling.repo.replays import Compared, Differing, Replay

pytestmark = mark.reads(
    ".mise",
    lists = ["docs", "pyproject.toml", "src/tidemark/site/identity/fonts"]
)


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
            "b.js differs, feeding heights, tides\n",
            id = "one feeding visuals"
        ),
        param(
            [Differing(file="c.json", held="released", visuals=[])],
            "",
            id = "none feeding"
        )
    ]
)
def test_the_compare_step_names_only_the_differing_files_that_feed_a_visual(
    capsys      : CaptureFixture[str],
    differ      : list[Differing] | None,
    load_task   : TaskLoader,
    monkeypatch : MonkeyPatch,
    printed     : str
):
    """
    Asserts that the `site:replay:compare` step prints one line for each
    differing file that feeds a visual, beside the visuals it feeds, and
    none for a file feeding no visual, which the verdict counts instead, or
    where the replay compared with no release.
    """
    compared = None if differ is None else Compared(differ=differ, same=9)
    monkeypatch.setattr(
        Replay,
        "from_environment",
        lambda: SimpleNamespace(compare=lambda: compared)
    )

    load_task(".mise/tasks/site/replay/compare.py")

    assert capsys.readouterr().out == printed
