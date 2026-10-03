"""
Pins what the module the GitHub tasks share provides: the command
`GhCall` spells and how each of its runs treats the answer, the file
`EnvironmentFile` opens, what `Manifest` reads, and that the module stays
on the standard library alone with no execute bit, since `gha:cut` and
`gha:prune` import it on the runner's own `python3`. Every `gh` command is
answered by `pytest-subprocess`, so no test reaches GitHub.
"""

from ast               import Import, ImportFrom, parse, walk
from github            import EnvironmentFile, GhCall, Manifest
from json              import loads
from os                import X_OK, access
from pathlib           import Path
from pytest            import CaptureFixture, MonkeyPatch, mark, raises
from pytest_subprocess import FakeProcess
from subprocess        import CalledProcessError
from sys               import stdlib_module_names

HELPER = Path(__file__).parents[2] / ".mise/tasks/gha/github.py"


@mark.parametrize(
    "call, argv",
    [
        (
            GhCall.of("cache", "delete", "7"),
            ["gh", "cache", "delete", "7"]
        ),
        (
            GhCall.of("api", "repos/{owner}/{repo}", body={"a": 1}),
            ["gh", "api", "repos/{owner}/{repo}", "--input", "-"]
        ),
        (
            GhCall.api("rulesets/7", "-X", "PUT"),
            ["gh", "api", "repos/{owner}/{repo}/rulesets/7", "-X", "PUT"]
        ),
        (
            GhCall.api("", "-X", "PATCH"),
            ["gh", "api", "repos/{owner}/{repo}", "-X", "PATCH"]
        )
    ],
    ids = [
        "a command with no body", "a body read from stdin",
        "a path under the repository", "the repository itself"
    ]
)
def test_a_call_spells_its_command(argv: list[str], call: GhCall):
    """
    Asserts that a call spells `gh`, its arguments, and `--input -` where
    it sends a body, and that a REST path joins the repository's own path,
    standing for the repository itself where the path is empty.
    """
    assert call.argv == argv


def test_an_environment_file_appends_to_the_file_its_variable_names(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the file the variable names is appended to rather than
    rewritten, so two steps writing it keep both lines.
    """
    named = tmp_path / "output"
    named.write_text("first=1\n", encoding="utf-8")
    monkeypatch.setenv("GITHUB_OUTPUT", str(named))

    with EnvironmentFile("GITHUB_OUTPUT").opened() as output:
        print("second=2", file=output)

    assert named.read_text(encoding="utf-8") == "first=1\nsecond=2\n"


def test_an_environment_file_stands_in_for_stdout_without_its_variable(
    capsys: CaptureFixture[str]
):
    """
    Asserts that the file opens onto stdout where its variable is unset,
    as the autouse `environment` fixture leaves it, so a task run outside a
    workflow prints what it would append.
    """
    with EnvironmentFile("GITHUB_OUTPUT").opened() as output:
        print("state=created", file=output)

    assert capsys.readouterr().out == "state=created\n"


def test_attempt_returns_a_failure_rather_than_raising(fp: FakeProcess):
    """
    Asserts that `attempt` hands back a command that exits nonzero, with its
    stderr, where `output` and `call` raise.
    """
    fp.register(["gh", "cache", "list"], occurrences=3, returncode=1, stderr="HTTP 403")

    finished = GhCall.of("cache", "list").attempt()

    assert (finished.returncode, finished.stderr) == (1, "HTTP 403")
    with raises(CalledProcessError):
        GhCall.of("cache", "list").output()
    with raises(CalledProcessError):
        GhCall.of("cache", "list").call()


def test_output_sends_the_body_on_stdin_and_strips_the_answer(fp: FakeProcess):
    """
    Asserts that `output` writes the body to the command's stdin as JSON and
    returns stdout without the whitespace around it.
    """
    sent = []
    fp.register(
        ["gh", "api", "repos/{owner}/{repo}/pages", "--input", "-"],
        stdin_callable = sent.append,
        stdout         = "  answered \n"
    )

    assert GhCall.api("pages", body={"build_type": "workflow"}).output() == "answered"
    assert [loads(each) for each in sent] == [{"build_type": "workflow"}]


def test_read_parses_the_answer_as_json(fp: FakeProcess):
    """
    Asserts that `read` returns the command's stdout parsed as JSON.
    """
    fp.register(["gh", "api", "repos/{owner}/{repo}/pulls"], stdout='[{"number": 9}]\n')

    assert GhCall.api("pulls").read() == [{"number": 9}]


def test_the_manifest_reads_the_version_and_the_precision(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that the manifest is the `pyproject.toml` in the working
    directory, reading its `[project].version` and the precision
    `[tool.coverage.report]` sets.
    """
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nversion = "0.4.0"\n\n[tool.coverage.report]\nprecision = 2\n',
        encoding = "utf-8"
    )
    monkeypatch.chdir(tmp_path)

    manifest = Manifest.read()

    assert (manifest.version, manifest.precision) == ("0.4.0", 2)


def test_the_module_carries_no_execute_bit():
    """
    Asserts that the shared module cannot be run on its own, since mise
    lists every file under `.mise/tasks/` that a shell can run as a task.
    """
    assert not access(HELPER, X_OK)


def test_the_module_imports_the_standard_library_alone():
    """
    Asserts that every module the shared module imports ships with Python,
    since the runner's own `python3` imports it with no package installed.
    """
    nodes    = list(walk(parse(HELPER.read_text(encoding="utf-8"))))
    imported = [
        *(alias.name for node in nodes if isinstance(
            node,
            Import
        ) for alias in node.names),
        *(node.module for node in nodes if isinstance(node, ImportFrom))
    ]

    assert {name.partition(".")[0] for name in imported} <= stdlib_module_names
