"""
Pins the input and output the GitHub tasks share: the command `GhCall`
spells and how each of its runs treats the body and the answer, the file
`EnvironmentFile` opens, the releases `ListedRelease` reads, what `Manifest`
reads, the record `picked` builds from a payload, the words `Cut` and
`Result` hold, and the template `Summary` names. It also pins that the
module carries no execute bit and that it, `gha:cut`, and `gha:prune` import
the standard library alone, since the runner's own `python3` runs them.
Every `gh` command is answered by `pytest-subprocess`, so no test reaches
GitHub.
"""


from ast               import AnnAssign, AsyncFunctionDef, ClassDef, FunctionDef, Import, ImportFrom, Name, arg, parse
from ast               import stmt, walk
from common.tasks      import Lister, ManifestWriter
from dataclasses       import dataclass
from enum              import StrEnum
from importlib         import import_module
from json              import loads
from operator          import itemgetter
from os                import X_OK, access
from pathlib           import Path
from pytest            import CaptureFixture, Config, MonkeyPatch, mark, param, raises
from pytest_subprocess import FakeProcess
from subprocess        import CalledProcessError
from sys               import modules, stdlib_module_names
from task_io           import (
    Cut, EnvironmentFile, GhCall, ListedRelease, Manifest, Result, Summary, picked
)


@dataclass(frozen=True, kw_only=True)
class Posed:
    """
    A record of two fields under the names GitHub gives them, as a task
    declares one to read a payload through `picked`.
    """

    draft    : bool
    html_url : str


@mark.parametrize(
    "call, argv",
    [
        param(
            GhCall.of("cache", "delete", "7"),
            ["gh", "cache", "delete", "7"],
            id = "a command with no body"
        ),
        param(
            GhCall.of("api", "repos/{owner}/{repo}", body={"a": 1}),
            ["gh", "api", "repos/{owner}/{repo}", "--input", "-"],
            id = "a body read from stdin"
        ),
        param(
            GhCall.api("rulesets/7", method="PUT"),
            ["gh", "api", "repos/{owner}/{repo}/rulesets/7", "--method", "PUT"],
            id = "a path under the repository"
        ),
        param(
            GhCall.api("", method="PATCH"),
            ["gh", "api", "repos/{owner}/{repo}", "--method", "PATCH"],
            id = "the repository itself"
        ),
        param(
            GhCall.api("labels", "--paginate"),
            ["gh", "api", "repos/{owner}/{repo}/labels", "--paginate"],
            id = "flags after the address"
        ),
        param(
            GhCall.api("releases", "--paginate", method="GET"),
            [
                "gh", "api", "repos/{owner}/{repo}/releases",
                "--method", "GET", "--paginate"
            ],
            id = "the method ahead of the flags"
        ),
        param(
            GhCall.listing("labels"),
            ["gh", "api", "repos/{owner}/{repo}/labels", "--paginate", "--slurp"],
            id = "every page of a listing"
        )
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


def test_a_release_names_its_files_and_the_bytes_of_each_uploaded_whole():
    """
    Asserts that a release names every file it carries in the order GitHub
    lists them, and maps to its bytes only each file whose `state` reads
    `uploaded`, leaving out one an upload cut short left as `starter`.
    """
    release = ListedRelease(
        assets = [
            {"name": "erddap.tar.zst", "size": 5, "state": "starter"},
            {"name": "coops.tar.zst", "size": 3, "state": "uploaded"}
        ],
        draft    = True,
        html_url = "d",
        tag_name = "0.2.0"
    )

    assert (release.attached, release.uploaded) == (
        ["erddap.tar.zst", "coops.tar.zst"],
        {"coops.tar.zst": 3}
    )


def test_a_tag_reads_every_release_carrying_it_on_every_page(listed: Lister):
    """
    Asserts that the release listing keeps each release carrying the tag on
    every page it returns, in order, each as its tag, its address, whether
    it is published rather than a draft, and the files it carries, leaving
    out every other release and every other field GitHub gives one.
    """
    coops = {
        "id"    : 9,
        "name"  : "coops.tar.zst",
        "size"  : 3,
        "state" : "uploaded"
    }
    listed(
        "releases",
        [
            {
                "body"     : None,
                "draft"    : True,
                "html_url" : "d",
                "id"       : 3,
                "tag_name" : "0.2.0",
                "assets"   : [coops]
            },
            {
                "body"     : "",
                "draft"    : False,
                "html_url" : "o",
                "id"       : 2,
                "tag_name" : "0.1.0",
                "assets"   : []
            }
        ],
        [{
            "body"     : "",
            "draft"    : False,
            "html_url" : "p",
            "id"       : 1,
            "tag_name" : "0.2.0",
            "assets"   : []
        }]
    )

    assert ListedRelease.tagged("0.2.0") == [
        ListedRelease(
            assets   = [coops],
            draft    = True,
            html_url = "d",
            tag_name = "0.2.0"
        ),
        ListedRelease(
            assets   = [],
            draft    = False,
            html_url = "p",
            tag_name = "0.2.0"
        )
    ]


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
    monkeypatch.setattr(import_module("task_io"), "environ", variables)

    with EnvironmentFile.OUTPUT.opened() as output:
        print("state=created", file=output)

    assert capsys.readouterr().out == "state=created\n"


def test_a_template_names_each_word_through_its_set():
    """
    Asserts that the words a template reads are each closed set's members
    under the set's own name, keyed by member name, so `Cut.CREATED` reads
    as `created`.
    """
    assert Summary.words() == {"Cut": Cut.__members__, "Result": Result.__members__}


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


def test_an_empty_body_is_still_sent():
    """
    Asserts that an empty body is sent as `{}`, with `--input -` closing the
    command line, rather than dropped as though the call carried none.
    """
    call = GhCall.api("x", body={}, method="PUT")

    assert (call.argv[-2:], call.stdin) == (["--input", "-"], "{}")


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


def test_entries_joins_every_page_of_a_listing(listed: Lister):
    """
    Asserts that `entries` reads the outer array `--slurp` wraps the pages
    in as one list holding each page's entries in order, each read through
    the reader it is given.
    """
    listed("labels", [{"name": "a"}, {"name": "b"}], [{"name": "c"}], [])

    assert GhCall.listing("labels").entries(itemgetter("name")) == ["a", "b", "c"]


def test_output_strips_the_answer(fp: FakeProcess):
    """
    Asserts that `output` returns stdout without the whitespace around it.
    """
    fp.register(["gh", "api", "repos/{owner}/{repo}/pages"], stdout="  answered \n")

    assert GhCall.api("pages").output() == "answered"


def test_picked_leaves_out_every_key_a_record_does_not_declare():
    """
    Asserts that a record is built from the keys of a payload that match its
    fields, leaving out every other key GitHub returns.
    """
    assert picked(Posed, {"draft": True, "html_url": "u", "id": 7}) == Posed(
        draft    = True,
        html_url = "u"
    )


def test_picked_refuses_a_payload_missing_a_declared_field():
    """
    Asserts that a payload missing a field the record declares raises rather
    than building a record short of it.
    """
    with raises(KeyError, match="html_url"):
        picked(Posed, {"draft": True})


@mark.parametrize(
    "script, packages",
    [
        param("cut.py", set(), id="cut"),
        param("prune.py", set(), id="prune"),
        param("task_io.py", set(), id="task_io"),
        param("summarize.py", {"minijinja"}, id="summarize")
    ]
)
def test_a_gha_script_imports_only_what_its_interpreter_holds(
    packages     : set[str],
    pytestconfig : Config,
    script       : str
):
    """
    Asserts that every module a script imports ships with Python, is the
    shared module beside it, or is one of the `packages` its interpreter
    holds. The runner's own `python3`, which runs `gha:cut` and `gha:prune`,
    holds no package, and the script environment `gha:summarize` runs in
    holds `minijinja` alone.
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
        *packages,
        *stdlib_module_names
    }


def test_read_parses_the_answer_as_json(fp: FakeProcess):
    """
    Asserts that `read` returns the command's stdout parsed as JSON.
    """
    fp.register(["gh", "api", "repos/{owner}/{repo}/pulls"], stdout='[{"number": 9}]\n')

    assert GhCall.api("pulls").read() == [{"number": 9}]


@mark.parametrize(
    "script",
    [
        param("cut.py", id="cut"),
        param("prune.py", id="prune"),
        param("task_io.py", id="task_io")
    ]
)
def test_a_runner_script_reads_no_name_in_an_annotation_before_binding_it(
    pytestconfig : Config,
    script       : str
):
    """
    Asserts that each annotation in a script the runner's own `python3`
    runs reads only a builtin or a name its module binds above it, since the
    shipyard's image carries Python 3.12, which evaluates an annotation as
    its definition runs rather than once a line reads it.
    """
    source = pytestconfig.rootpath / ".mise/tasks/gha" / script

    assert unbound(parse(source.read_text(encoding="utf-8")).body) == {}


def test_the_manifest_reads_the_version_and_the_precision(manifest: ManifestWriter):
    """
    Asserts that the manifest is the `pyproject.toml` in the working
    directory, reading its `[project].version` and the precision
    `[tool.coverage.report]` sets.
    """
    manifest('[project]\nversion = "0.4.0"\n\n[tool.coverage.report]\nprecision = 2\n')
    read = Manifest.read()

    assert (read.version, read.precision) == ("0.4.0", 2)


def test_the_module_carries_no_execute_bit(pytestconfig: Config):
    """
    Asserts that the shared module cannot be run on its own, since mise
    lists every file under `.mise/tasks/` that a shell can run as a task.
    """
    assert not access(pytestconfig.rootpath / ".mise/tasks/gha/task_io.py", X_OK)


@mark.parametrize(
    "closed, members",
    [
        param(
            Cut,
            {"CREATED": "created", "DENIED": "denied", "REFRESHED": "refreshed"},
            id = "cut"
        ),
        param(
            Result,
            {
                "CANCELLED" : "cancelled",
                "FAILURE"   : "failure",
                "SKIPPED"   : "skipped",
                "SUCCESS"   : "success"
            },
            id = "result"
        )
    ]
)
def test_each_closed_set_keeps_the_words_it_is_read_and_written_in(
    closed  : type[StrEnum],
    members : dict[str, str]
):
    """
    Asserts that each closed set holds the words `gha:cut` writes as its
    `state` output and GitHub's `needs` context gives a job's result, each
    under the member name a template names it by.
    """
    assert {name: word.value for name, word in closed.__members__.items()} == members


@mark.parametrize("path", Cut)
def test_a_cut_fails_its_run_on_a_denial_alone(path: Cut):
    """
    Asserts that the exit status each path ends on is nonzero for the denial
    and zero for every other path.
    """
    assert path.status == (path is Cut.DENIED)


@mark.parametrize(
    "workflow, template",
    [
        param(".github/workflows/draft.yml", "draft.md.j2", id="its-own"),
        param(
            ".github/workflows/draft.yaml",
            "draft.md.j2",
            id = "its-own-under-the-longer-suffix"
        ),
        param(".github/workflows/ci.yml", "base.md.j2", id="the-base")
    ]
)
def test_a_summary_takes_its_workflow_s_template_or_the_base(
    monkeypatch  : MonkeyPatch,
    pytestconfig : Config,
    template     : str,
    workflow     : str
):
    """
    Asserts that a workflow's summary is filled in from the template named
    for its file where the folder holds one, whichever suffix the file
    takes, and from `base.md.j2` where it holds none.
    """
    monkeypatch.chdir(pytestconfig.rootpath)

    assert Summary(Path(workflow)).template == template


def unbound(statements: list[stmt]) -> dict[int, set[str]]:
    """
    Names, by line, each name an annotation in `statements` reads before
    the module binds it, as Python 3.12 evaluates each annotation once its
    definition runs, a class's own name unbound until its body ends and a
    type parameter bound for the definition declaring it.
    """
    bound, early = set(vars(modules["builtins"])), {}
    for statement in statements:
        read = {
            name.id
            for node in walk(statement)
            if isinstance(node, (AnnAssign, AsyncFunctionDef, FunctionDef, arg))
            for annotation in (
                getattr(node, "annotation", None),
                getattr(node, "returns", None)
            )
            if annotation is not None
            for name in walk(annotation)
            if isinstance(name, Name)
        }
        typed = {
            parameter.name
            for node in walk(statement)
            for parameter in getattr(node, "type_params", [])
        }
        if late := read - bound - typed:
            early[statement.lineno] = late
        bound |= {
            *(alias.asname or alias.name for alias in getattr(statement, "names", [])),
            *([statement.name] if isinstance(
                statement,
                (ClassDef, FunctionDef)
            ) else [])
        }
    return early
