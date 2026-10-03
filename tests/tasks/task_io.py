"""
Pins the input and output the GitHub tasks share: the command `GhCall`
spells and how each of its runs treats the body and the answer, the file
`EnvironmentFile` opens, and what `Manifest` reads. It also pins that the
module carries no execute bit and that it, `gha:cut`, and `gha:prune` import
the standard library alone, since the runner's own `python3` runs them.
Every `gh` command is answered by `pytest-subprocess`, so no test reaches
GitHub.
"""

from ast               import Import, ImportFrom, parse, walk
from json              import loads
from os                import X_OK, access
from pathlib           import Path
from pytest            import CaptureFixture, Config, MonkeyPatch, mark, raises
from pytest_subprocess import FakeProcess
from subprocess        import CalledProcessError
from sys               import stdlib_module_names
from task_io           import EnvironmentFile, GhCall, Manifest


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
            GhCall.api("rulesets/7", method="PUT"),
            ["gh", "api", "repos/{owner}/{repo}/rulesets/7", "--method", "PUT"]
        ),
        (
            GhCall.api("", method="PATCH"),
            ["gh", "api", "repos/{owner}/{repo}", "--method", "PATCH"]
        ),
        (
            GhCall.api("labels", "--paginate"),
            ["gh", "api", "repos/{owner}/{repo}/labels", "--paginate"]
        ),
        (
            GhCall.api("releases", "--paginate", method="GET"),
            [
                "gh", "api", "repos/{owner}/{repo}/releases",
                "--method", "GET", "--paginate"
            ]
        )
    ],
    ids = [
        "a command with no body", "a body read from stdin",
        "a path under the repository", "the repository itself",
        "flags after the address", "the method ahead of the flags"
    ]
)
def test_a_call_spells_its_command(argv: list[str], call: GhCall):
    """
    Asserts that a call spells `gh`, its arguments, and `--input -` where
    it sends a body, and that a REST path joins the repository's own path,
    standing for the repository itself where the path is empty, with the
    method given ahead of every other flag.
    """
    assert call.argv == argv


def test_an_empty_body_is_still_sent():
    """
    Asserts that an empty body is sent as `{}`, with `--input -` closing the
    command line, rather than dropped as though the call carried none.
    """
    call = GhCall.api("x", body={}, method="PUT")

    assert (call.argv[-2:], call.stdin) == (["--input", "-"], "{}")


@mark.parametrize(
    "variables",
    [{}, {"GITHUB_OUTPUT": ""}],
    ids = ["unset", "empty"]
)
def test_an_environment_file_stands_in_for_stdout_without_a_path(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch,
    variables   : dict[str, str]
):
    """
    Asserts that the file opens onto stdout where its variable is unset or
    empty, so a task run outside a workflow prints what it would append.
    """
    monkeypatch.setattr("task_io.environ", variables)

    with EnvironmentFile.OUTPUT.opened() as output:
        print("state=created", file=output)

    assert capsys.readouterr().out == "state=created\n"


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

    with EnvironmentFile.OUTPUT.opened() as output:
        print("second=2", file=output)

    assert named.read_text(encoding="utf-8") == "first=1\nsecond=2\n"


@mark.parametrize("run", ["attempt", "call", "output"])
def test_every_run_sends_the_body_on_stdin(fp: FakeProcess, run: str):
    """
    Asserts that each way of running a call writes its body to the command's
    stdin as JSON, which the `--input -` its command line carries tells `gh`
    to read.
    """
    sent = []
    fp.register(
        ["gh", "api", "repos/{owner}/{repo}/pages", "--input", "-"],
        stdin_callable = sent.append
    )

    getattr(GhCall.api("pages", body={"build_type": "workflow"}), run)()

    assert [loads(each) for each in sent] == [{"build_type": "workflow"}]


def test_an_environment_file_refuses_an_output_spanning_two_lines(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that an output whose value holds a line break raises before
    anything is written, so no output the runner would misread reaches the
    file.
    """
    named = tmp_path / "output"
    named.write_text("", encoding="utf-8")
    monkeypatch.setenv("GITHUB_OUTPUT", str(named))

    with raises(ValueError, match="history"):
        EnvironmentFile.OUTPUT.write([("state", "created"), ("history", "[1,\n2]")])

    assert named.read_text(encoding="utf-8") == ""


def test_an_environment_file_writes_each_output_as_a_line(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that each output is appended as a `name=value` line in the order
    given, after whatever an earlier step wrote.
    """
    named = tmp_path / "output"
    named.write_text("first=1\n", encoding="utf-8")
    monkeypatch.setenv("GITHUB_OUTPUT", str(named))

    EnvironmentFile.OUTPUT.write(
        [("url", "https://example.invalid/r"), ("state", "created")]
    )

    assert named.read_text(encoding="utf-8") == (
        "first=1\nurl=https://example.invalid/r\nstate=created\n"
    )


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


def test_lines_splits_the_answer_into_lines(fp: FakeProcess):
    """
    Asserts that `lines` returns stdout split at each line break, with no
    empty line for the break that closes it.
    """
    fp.register(["gh", "api", "repos/{owner}/{repo}/labels"], stdout="first\nsecond\n")

    assert GhCall.api("labels").lines() == ["first", "second"]


def test_output_strips_the_answer(fp: FakeProcess):
    """
    Asserts that `output` returns stdout without the whitespace around it.
    """
    fp.register(["gh", "api", "repos/{owner}/{repo}/pages"], stdout="  answered \n")

    assert GhCall.api("pages").output() == "answered"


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


def test_the_module_carries_no_execute_bit(pytestconfig: Config):
    """
    Asserts that the shared module cannot be run on its own, since mise
    lists every file under `.mise/tasks/` that a shell can run as a task.
    """
    assert not access(pytestconfig.rootpath / ".mise/tasks/gha/task_io.py", X_OK)


@mark.parametrize("script", ["cut.py", "prune.py", "task_io.py"])
def test_a_runner_script_imports_the_standard_library_alone(
    pytestconfig : Config,
    script       : str
):
    """
    Asserts that every module a script the runner's own `python3` runs
    imports ships with Python or is the shared module beside it, since that
    interpreter has no package installed.
    """
    source   = pytestconfig.rootpath / ".mise/tasks/gha" / script
    nodes    = list(walk(parse(source.read_text(encoding="utf-8"))))
    imported = [
        *(alias.name for node in nodes if isinstance(
            node,
            Import
        ) for alias in node.names),
        *(node.module for node in nodes if isinstance(node, ImportFrom))
    ]

    assert {name.partition(".")[0] for name in imported} <= {
        "task_io",
        *stdlib_module_names
    }
