"""
Pins the record `tidemark.tooling.repo.reads` keeps of what each test module
reads, meaning the reads `Listener` hears and where each lands, the test
modules `Ledger` selects for each change, and the runs `Selector` collects
and records, the last through `pytester` running `pytest` with the plugin
over a scratch project.
"""

from collections.abc import Mapping
from common.reads    import SUITE, passed_modules
from hashlib         import sha256
from json            import loads
from os              import O_APPEND, O_RDONLY, O_RDWR, O_TRUNC, O_WRONLY
from pathlib         import Path
from pytest          import MonkeyPatch, Pytester, fixture, mark, param
from subprocess      import check_output
from sys             import modules
from types           import ModuleType, SimpleNamespace

from tidemark.tooling.repo.reads import Ledger, Listener, Readings, Reads, Selection, Selector, entries, staged, written


def affected(project: Pytester, *arguments: str) -> tuple[set[str], str]:
    """
    Stages the project and runs `pytest` over it with the plugin in a
    process of its own, since the audit hook the plugin adds outlives the
    run.

    Returns:
        The test modules that ran, and the header the plugin printed.
    """
    check_output(["git", "add", "--all"], cwd=project.path)
    result = project.runpytest_subprocess(
        "-p",
        "tidemark.tooling.repo.reads",
        "-p",
        "no:randomly",
        "-p",
        "no:pytest-testmon",
        "-rA",
        f"--reads={project.path / '.reads'}",
        f"--staged={project.path / '.git/index'}",
        *arguments
    )

    return (
        passed_modules(result.outlines),
        next(line for line in result.outlines if line.startswith("reads: "))
    )


@fixture
def listener(tmp_path: Path) -> Listener:
    """
    Builds a listener over `tmp_path`, landing reads under one test module.
    """
    made = Listener(root=tmp_path.resolve())
    made.moved(
        made.readings.modules.setdefault("tests/case.py", Reads()),
        str(tmp_path / "tests/case.py")
    )

    return made


@fixture
def record() -> Ledger:
    """
    Builds the record of a run over a tree of a reader, a lister, a module
    starting a process, a bystander, and a module requesting a fixture.
    """
    return Ledger(
        readings = Readings(
            collection = Reads(files={"data/settings.toml"}),
            fixtures   = {"held": Reads(files={"data/held.txt"})},
            modules    = {
                "tests/bystander.py" : Reads(),
                "tests/gone.py"      : Reads(files={"data/a.txt"}),
                "tests/held.py"      : Reads(fixtures={"held"}),
                "tests/lister.py"    : Reads(folders={"data/listed"}),
                "tests/reader.py"    : Reads(files={"data/a.txt"}),
                "tests/spawner.py"   : Reads(opaque=True)
            }
        ),
        tree = {
            "data/a.txt"          : "100644 a",
            "data/held.txt"       : "100644 h",
            "data/listed/one.txt" : "100644 o",
            "pyproject.toml"      : "100644 p",
            "src/pkg/code.py"     : "100644 c",
            "tests/bystander.py"  : "100644 b",
            "tests/held.py"       : "100644 d",
            "tests/lister.py"     : "100644 l",
            "tests/reader.py"     : "100644 r",
            "tests/spawner.py"    : "100644 s"
        }
    )


@mark.parametrize(
    ("change", "selected"),
    [
        param({}, set(), id="nothing"),
        param(
            {"data/a.txt": "100644 b"},
            {"tests/reader.py", "tests/spawner.py"},
            id = "read"
        ),
        param(
            {"data/a.txt": None},
            {"tests/reader.py", "tests/spawner.py"},
            id = "removed"
        ),
        param(
            {"data/held.txt": "100644 i"},
            {"tests/held.py", "tests/spawner.py"},
            id = "fixture"
        ),
        param(
            {"data/listed/two.txt": "100644 t"},
            {"tests/lister.py", "tests/spawner.py"},
            id = "listed"
        ),
        param(
            {"data/listed/new/one.txt": "100644 w"},
            {"tests/lister.py", "tests/spawner.py"},
            id = "nested"
        ),
        param({"data/listed/one.txt": "100644 n"}, {"tests/spawner.py"}, id="entry"),
        param({"docs/page.md": "100644 m"}, {"tests/spawner.py"}, id="unread"),
        param({"src/pkg/code.py": "100644 d"}, set(), id="traced"),
        param(
            {"data/a.txt": "100644 b", "tests/reader.py": None},
            {"tests/spawner.py"},
            id = "module-removed"
        )
    ]
)
def test_a_change_selects_each_module_reading_it(
    change   : Mapping[str, str | None],
    record   : Ledger,
    selected : set[str],
    tmp_path : Path
):
    """
    Pins that a change selects each test module reading the changed file,
    through its own reads or a fixture's, or listing the folder whose
    entries moved, beside each module whose reads no record follows unless
    only traced Python changed, and none a tree no longer holds.
    """
    changed   = record.tree | change
    tree      = {path: meta for path, meta in changed.items() if meta is not None}
    selection = record.selected(tmp_path, tree)

    assert (
        selection.modules, selection.reason, selection.opaque
    ) == (selected, None, int("tests/spawner.py" in selected))


@mark.parametrize(
    ("change", "reason"),
    [
        param(
            {"pyproject.toml": "100644 q"},
            "`pyproject.toml` changed",
            id = "manifest"
        ),
        param({"uv.lock": "100644 u"}, "`uv.lock` changed", id="lockfile"),
        param(
            {".mise/config.toml": "100644 m"},
            "`.mise/config.toml` changed",
            id = "mise"
        ),
        param(
            {"data/table.parquet": "100644 t"},
            "`data/table.parquet` changed, which compiled code reads unheard",
            id = "table"
        ),
        param(
            {"data/settings.toml": "100644 c"},
            "a change reaches what the collection read",
            id = "collection"
        )
    ]
)
def test_a_change_every_test_reads_runs_every_test(
    change   : Mapping[str, str],
    reason   : str,
    record   : Ledger,
    tmp_path : Path
):
    """
    Pins that a change to a file every test reads, a file compiled code
    reads, or a file the collection read takes every test.
    """
    assert record.selected(tmp_path, record.tree | change).reason == reason


def heard(
    *,
    event     : str,
    listener  : Listener,
    arguments : tuple = (),
    file      : str   = "<case>",
    name      : str   = "case"
):
    """
    Raises `event` with `arguments` at `listener` from code compiled as
    `file` and run under the module name `name`, as a read from that module
    reaches the audit hook.
    """
    exec(
        compile("listener.heard(event, arguments)", file, "exec"),
        {
            "__name__"  : name,
            "arguments" : arguments,
            "event"     : event,
            "listener"  : listener
        }
    )


@mark.parametrize(
    ("selection", "message"),
    [
        param(
            Selection(reason="`uv.lock` changed"),
            "reads: every test runs, since `uv.lock` changed",
            id = "every"
        ),
        param(
            Selection(changed=1, modules=frozenset({"tests/a.py"}), opaque=1),
            "reads: 1 file changed since the last passing run reaches 1 test "
            "module, 1 of them starting a process",
            id = "one"
        ),
        param(
            Selection(changed=2, modules=frozenset({"tests/a.py", "tests/b.py"})),
            "reads: 2 files changed since the last passing run reach 2 test "
            "modules, 0 of them starting a process",
            id = "several"
        )
    ]
)
def test_the_header_says_what_the_run_takes(message: str, selection: Selection):
    """
    Pins the header line a selection prints.
    """
    assert selection.message == message


def test_a_cached_loader_hands_its_reads_to_each_later_caller(
    listener : Listener,
    probe    : ModuleType
):
    """
    Pins that a read a cached loader made on a miss lands under the loader,
    and that a later module served from its cache reaches that read.
    """
    probe.load()
    later = listener.readings.modules.setdefault("tests/later.py", Reads())
    listener.moved(later, "tests/later.py")
    probe.load()
    listener.moved(None, None)

    assert (
        listener.readings.loaders["probe.load"].files,
        listener.readings.reach(later).files
    ) == ({"a.txt"}, {"a.txt"})


@mark.parametrize(
    ("held", "read"),
    [
        param(None, None, id="missing"),
        param("{}", None, id="invalid"),
        param('{"tree": {"a": "100644 x"}}', Ledger(tree={"a": "100644 x"}), id="kept")
    ]
)
def test_a_record_reads_back_only_where_one_is_kept(
    held     : str | None,
    read     : Ledger | None,
    tmp_path : Path
):
    """
    Pins that a kept record reads back whole, and a missing or malformed one
    as none.
    """
    path = tmp_path / "reads"
    if held is not None:
        path.write_text(held)

    assert Ledger.read(path) == read


@mark.parametrize(
    ("mode", "flags", "writes"),
    [
        param("r", O_RDONLY, False, id="read"),
        param("rb", O_RDONLY, False, id="bytes"),
        param("r+", O_RDWR, False, id="update"),
        param("a+", O_RDWR | O_APPEND, False, id="append-read"),
        param("w", O_WRONLY | O_TRUNC, True, id="write"),
        param("x", O_WRONLY, True, id="exclusive"),
        param("a", O_WRONLY | O_APPEND, True, id="append"),
        param(None, O_RDONLY, False, id="flags-read"),
        param(None, O_RDWR, False, id="flags-update"),
        param(None, O_WRONLY, True, id="flags-write"),
        param(None, O_RDWR | O_TRUNC, True, id="flags-truncate")
    ]
)
def test_an_open_writes_by_its_mode_or_its_flags(
    flags  : int,
    mode   : str | None,
    writes : bool
):
    """
    Pins which opens count as writes rather than reads.
    """
    assert written(flags=flags, mode=mode) is writes


def test_a_cached_value_is_read_again_by_the_next_module(project: Pytester):
    """
    Pins that a value a `cached_property` of the checkout kept in one test
    module lands its read under the next module reading it as well, so a
    change to the file selects both.
    """
    (project.path / "tests/holding.py").write_text(
        "from functools import cached_property\nfrom pathlib import Path\n\n\n"
        "class Holding:\n    @cached_property\n    def text(self):\n"
        "        return Path('data/a.txt').read_text()\n\n\nheld = Holding()\n"
    )
    for name in ["first", "second"]:
        (project.path / f"tests/test_{name}.py").write_text(
            f"from holding import held\n\n\ndef test_{name}():\n    assert held.text\n"
        )
    affected(project)
    (project.path / "data/a.txt").write_text("b\n")

    assert affected(project)[0] == {
        "tests/test_first.py", "tests/test_reader.py",
        "tests/test_second.py", "tests/test_spawner.py"
    }


def test_a_cached_value_of_the_checkout_is_dropped_as_its_module_ends(
    listener : Listener,
    probe    : ModuleType
):
    """
    Pins that the value a `cached_property` of the checkout kept is dropped
    as a test module ends, so the next module reading it reads its file
    again.
    """
    loaded = probe.Loaded()
    assert loaded.text == "a"
    listener.ended()

    assert ("text" in vars(loaded), listener.at.files) == (False, {"a.txt"})


@mark.parametrize(
    ("event", "arguments", "files", "folders"),
    [
        param("open", ("data/a.txt", "r", O_RDONLY), {"data/a.txt"}, set(), id="read"),
        param(
            "open",
            ("data/a.txt", None, O_RDONLY),
            {"data/a.txt"},
            set(),
            id = "os-open"
        ),
        param("open", ("data/a.txt", "w", O_WRONLY), set(), set(), id="write"),
        param("open", (3, "r", O_RDONLY), set(), set(), id="descriptor"),
        param("os.listdir", ("data",), set(), {"data"}, id="listed"),
        param("os.scandir", (None,), set(), {"."}, id="scanned"),
        param(
            "sqlite3.connect",
            ("data/held.db",),
            {"data/held.db"},
            set(),
            id = "database"
        ),
        param(
            "sqlite3.connect",
            ("file:data/held%20copy.db?mode=ro",),
            {"data/held copy.db"},
            set(),
            id = "database-uri"
        ),
        param("open", ("/outside/a.txt", "r", O_RDONLY), set(), set(), id="outside"),
        param("open", (".git/HEAD", "r", O_RDONLY), set(), set(), id="git"),
        param("open", (".venv/a.py", "r", O_RDONLY), set(), set(), id="environment"),
        param("compile", (b"", "a.py"), set(), set(), id="unwatched")
    ]
)
def test_a_read_lands_under_the_module_making_it(
    arguments   : tuple,
    event       : str,
    files       : set[str],
    folders     : set[str],
    monkeypatch : MonkeyPatch,
    listener    : Listener
):
    """
    Pins which audit events land a read under the test module, relative
    to the checkout, leaving out writes and paths outside it or under the
    folders its tools keep.
    """
    monkeypatch.chdir(listener.root)
    heard(arguments=arguments, event=event, listener=listener)

    assert (
        listener.at.files, listener.at.folders, listener.at.opaque
    ) == (files, folders, False)


@mark.parametrize(
    ("event", "arguments", "opaque"),
    [
        param("_posixsubprocess.fork_exec", (), True, id="process"),
        param("os.system", (b"true",), True, id="system"),
        param("os.posix_spawn", (), True, id="spawn"),
        param("socket.connect", (None, "/tmp/forkserver"), True, id="unix-socket"),
        param("socket.connect", (None, ("127.0.0.1", 80)), False, id="inet-socket")
    ]
)
def test_a_process_started_marks_the_module_opaque(
    arguments : tuple,
    event     : str,
    opaque    : bool,
    listener  : Listener
):
    """
    Pins that a process started, or a socket reaching one by its path, marks
    the test module's reads as ones no record follows.
    """
    heard(arguments=arguments, event=event, listener=listener)

    assert listener.at.opaque is opaque


@mark.parametrize(
    "name",
    ["importlib._bootstrap_external", "_pytest.python"],
    ids = ["import", "pytest"]
)
def test_a_read_the_machinery_makes_lands_nowhere(name: str, listener: Listener):
    """
    Pins that a read the import machinery or `pytest` makes is left out.
    """
    heard(
        arguments = (str(listener.root / "a.py"), "rb", O_RDONLY),
        event     = "open",
        listener  = listener,
        name      = name
    )

    assert listener.at.files == set()


def test_a_change_every_test_reads_switches_testmon_to_every_test(project: Pytester):
    """
    Pins that a run handed `--testmon-forceselect` takes
    `--testmon-noselect` in its place once a file every test reads changed,
    so every module runs.
    """
    affected(project, "--testmon-forceselect")
    (project.path / "uv.lock").write_text("")

    assert affected(project, "--testmon-forceselect") == (
        {
            "tests/test_bystander.py", "tests/test_lister.py",
            "tests/test_reader.py", "tests/test_spawner.py"
        },
        "reads: every test runs, since `uv.lock` changed"
    )


def test_a_change_reaching_an_opaque_collection_runs_every_test(
    record   : Ledger,
    tmp_path : Path
):
    """
    Pins that the collection starting a process takes every test on any
    untraced change.
    """
    record.readings.collection.opaque = True

    assert record.selected(
        tmp_path,
        record.tree | {"docs/page.md": "100644 m"}
    ).reason == "a change reaches what the collection read"


@mark.parametrize("scope", ["package", "session"])
def test_a_fixture_built_once_lands_its_reads_under_each_module_requesting_it(
    project : Pytester,
    scope   : str
):
    """
    Pins that what a package or session fixture reads lands under the
    fixture, and that a change to it selects the module requesting the
    fixture.
    """
    (project.path / "data/held.txt").write_text("held\n")
    (project.path / "tests/conftest.py").write_text(
        "from pathlib import Path\nfrom pytest import fixture\n\n\n"
        f"@fixture(scope='{scope}')\ndef held():\n"
        "    return Path('data/held.txt').read_text()\n"
    )
    (project.path / "tests/test_held.py").write_text(
        "def test_held(held): assert held\n"
    )
    affected(project)
    fixtures = loads((project.path / ".reads").read_text())["readings"]["fixtures"]
    (project.path / "data/held.txt").write_text("hold\n")

    assert (fixtures["held"]["files"], affected(project)[0]) == (
        ["data/held.txt"],
        {"tests/test_held.py", "tests/test_spawner.py"}
    )


@fixture
def probe(listener: Listener, monkeypatch: MonkeyPatch) -> ModuleType:
    """
    Imports a module of the checkout defining a cached loader and a class
    with a `cached_property`, each reading `a.txt` through `listener`.
    """
    module          = ModuleType("probe")
    module.__file__ = str(listener.root / "probe.py")
    vars(module).update(heard=heard, listener=listener)
    exec(
        compile(
            "from functools import cache, cached_property\n"
            "read = dict(arguments=('a.txt', 'r', 0), event='open')\n"
            "@cache\ndef load():\n    heard(**read, listener=listener)\n    return 1\n"
            "class Loaded:\n    @cached_property\n    def text(self):\n"
            "        heard(**read, listener=listener)\n        return 'a'\n",
            module.__file__,
            "exec"
        ),
        vars(module)
    )
    monkeypatch.setitem(modules, "probe", module)
    monkeypatch.chdir(listener.root)

    return module


def test_a_failed_run_keeps_no_record(project: Pytester):
    """
    Pins that a run with a failing test keeps no record, so the next one
    takes every test.
    """
    (project.path / "data/a.txt").write_text("")
    affected(project)

    assert (project.path / ".reads").exists() is False


@mark.parametrize(
    ("file", "collected"),
    [
        param("src/pkg.py", True, id="checkout"),
        param(".mise/bin/../../.venv/bin/pytest", False, id="environment"),
        param("<frozen runpy>", False, id="unnamed")
    ]
)
def test_a_read_in_another_module_import_lands_under_the_collection(
    collected : bool,
    file      : str,
    listener  : Listener
):
    """
    Pins that a read made while another module of the checkout runs its
    import lands under the collection, which every later test inherits,
    whereas one made while a script of the environment runs, named through
    `..`, lands under the test module.
    """
    heard(
        arguments = (str(listener.root / "a.txt"), "r", O_RDONLY),
        event     = "open",
        file      = file if file.startswith("<") else str(listener.root / file),
        listener  = listener
    )

    assert (bool(listener.at.files), listener.collection.files) == (
        not collected,
        {"a.txt"} if collected else set()
    )


@fixture
def project(monkeypatch: MonkeyPatch, pytester: Pytester) -> Pytester:
    """
    Lays out a scratch project of a reader, a lister, a module starting a
    process, and a bystander, beside a stand-in that, once a record is kept
    and unless `--testmon-noselect` is set, skips the bystander's file and
    deselects every test behind placeholders, as `pytest-testmon` does for
    the tests whose Python is unchanged.
    """
    monkeypatch.delenv("PYTEST_ADDOPTS", raising=False)
    pytester.makeini("[pytest]\n")
    pytester.makeconftest(
        """
            from pytest import hookimpl

            def pytest_addoption(parser):
                parser.addoption("--testmon-forceselect", action="store_true")
                parser.addoption("--testmon-noselect", action="store_true")

            def selecting(config):
                option = config.option
                return option.reads.exists() and not option.testmon_noselect

            def pytest_ignore_collect(collection_path, config):
                if selecting(config):
                    return collection_path.name == "test_bystander.py" or None

            @hookimpl(trylast=True)
            def pytest_collection_modifyitems(config, items):
                if selecting(config):
                    config.hook.pytest_deselected(items=[object()] * len(items))
                    items[:] = []
        """
    )
    for name, text in SUITE.items():
        (pytester.path / name).parent.mkdir(exist_ok=True)
        (pytester.path / name).write_text(text)
    check_output(["git", "init", "--quiet"], cwd=pytester.path)

    return pytester


def test_a_kept_record_names_each_module_read(project: Pytester):
    """
    Pins what the record holds of each module after the first run.
    """
    affected(project)
    modules = loads((project.path / ".reads").read_text())["readings"]["modules"]

    assert {path: (
        sorted(reads["files"]),
        sorted(reads["folders"]),
        reads["opaque"]
    ) for path, reads in modules.items()} == {
        "tests/test_bystander.py" : ([], [], False),
        "tests/test_lister.py"    : ([], ["data"], False),
        "tests/test_reader.py"    : (["data/a.txt"], [], False),
        "tests/test_spawner.py"   : ([], [], True)
    }


@mark.parametrize(
    ("change", "ran"),
    [
        param(
            {"data/a.txt": "b\n"},
            {"tests/test_reader.py", "tests/test_spawner.py"},
            id = "read"
        ),
        param(
            {"data/b.txt": "b\n"},
            {"tests/test_lister.py", "tests/test_spawner.py"},
            id = "listed"
        ),
        param({"README.md": "r\n"}, {"tests/test_spawner.py"}, id="unread")
    ]
)
@mark.parametrize("workers", [(), ("-p", "xdist", "-n", "1")], ids=["serial", "xdist"])
def test_a_run_collects_each_module_reading_a_change(
    change  : Mapping[str, str],
    project : Pytester,
    ran     : set[str],
    workers : tuple[str, ...]
):
    """
    Pins that the first run takes every test and keeps its record, and
    that the next collects, among the tests the stand-in deselects, each
    module reading the changed file or listing its folder, beside the module
    starting a process.
    """
    assert affected(project, *workers) == (
        {
            "tests/test_bystander.py", "tests/test_lister.py",
            "tests/test_reader.py", "tests/test_spawner.py"
        },
        "reads: every test runs, since no passing run is on record"
    )
    for path, text in change.items():
        (project.path / path).write_text(text)

    assert affected(project, *workers)[0] == ran


def test_a_recorder_outside_any_key_hears_nothing(listener: Listener):
    """
    Pins that a read heard with no test, fixture, or collection running
    lands nowhere.
    """
    listener.moved(None, None)
    heard(event="_posixsubprocess.fork_exec", listener=listener)

    assert listener.readings.modules["tests/case.py"].opaque is False


def test_a_selector_hands_its_selection_to_each_worker_and_joins_their_reads(
    tmp_path: Path
):
    """
    Pins that the selection reaches each worker of `pytest-xdist` through
    its input, and that what each worker read joins the record.
    """
    selection = Selection(modules=frozenset({"tests/a.py"}))
    selector  = Selector(kept=tmp_path / "reads", root=tmp_path, selection=selection)
    node      = SimpleNamespace(
        workerinput  = {},
        workeroutput = {
            "lost"  : ["tests/b.py"],
            "reads" : Readings(modules={"tests/a.py": Reads(files={"a"})}).model_dump(
                mode = "json"
            ),
            "taken" : ["tests/a.py", "tests/b.py"]
        }
    )
    selector.pytest_configure_node(node)
    selector.pytest_testnodedown(node)
    selector.pytest_testnodedown(SimpleNamespace(workeroutput={}))

    assert (
        Selection.model_validate(node.workerinput["reads"]),
        selector.received.modules["tests/a.py"].files,
        selector.whole, selector.complete
    ) == (selection, {"a"}, {"tests/a.py"}, True)


def test_a_test_the_mark_expression_deselects_stays_out_of_a_selected_module(
    project: Pytester
):
    """
    Pins that a module the selection names leaves out each test the mark
    expression deselected, which would fail here, and that the run still
    keeps its record.
    """
    project.makeini(
        "[pytest]\naddopts = -m 'not network'\nmarkers = network: reaches a service\n"
    )
    (project.path / "tests/test_fetcher.py").write_text(
        "from pathlib import Path\nfrom pytest import mark\n\n\n"
        "def test_read():\n    assert Path('data/a.txt').read_text()\n\n\n"
        "@mark.network\ndef test_fetched():\n    raise AssertionError\n"
    )
    affected(project)
    kept = project.path / ".reads"
    held = loads(kept.read_text())["tree"]["data/a.txt"]
    (project.path / "data/a.txt").write_text("b\n")

    assert (
        affected(project)[0],
        loads(kept.read_text())["tree"]["data/a.txt"] != held
    ) == (
        {"tests/test_fetcher.py", "tests/test_reader.py", "tests/test_spawner.py"},
        True
    )


@mark.parametrize(
    ("text", "selected"),
    [
        param("A=1\n", set(), id="unchanged"),
        param("A=2\n", {"tests/reader.py", "tests/spawner.py"}, id="changed"),
        param(None, {"tests/reader.py", "tests/spawner.py"}, id="removed")
    ]
)
def test_a_change_to_an_ignored_file_selects_each_module_reading_it(
    record   : Ledger,
    selected : set[str],
    text     : str | None,
    tmp_path : Path
):
    """
    Pins that a file git ignores selects each module reading it once its
    digest differs from the one the record kept, or the file is gone.
    """
    record.ignored = {".env": sha256(b"A=1\n").hexdigest()}
    record.readings.modules["tests/reader.py"].files.add(".env")
    if text is not None:
        (tmp_path / ".env").write_text(text)

    assert record.selected(tmp_path, record.tree).modules == selected


def test_the_entries_of_a_tree_hold_each_folder_above_a_path():
    """
    Pins that a tree's entries hold each path and each folder above one.
    """
    assert entries(["a/b/c.txt", "d.txt"]) == {"a", "a/b", "a/b/c.txt", "d.txt"}


def test_the_kept_record_rebuilds_each_whole_module_and_digests_ignored_reads(
    record   : Ledger,
    tmp_path : Path
):
    """
    Pins that the record a run keeps takes the reads of each module that
    ran every test from this run alone, so an opaque mark clears, joins them
    with the earlier ones of each module that ran in part, drops a module
    the tree lost, and digests each file read that git ignores, leaving out
    a folder it ignores.
    """
    (tmp_path / ".env").write_text("A=1\n")
    (tmp_path / "src/__pycache__").mkdir(parents=True)
    kept = record.kept(
        Readings(
            modules = {
                "tests/bystander.py" : Reads(
                    files   = {".env"},
                    folders = {"src/__pycache__"}
                ),
                "tests/reader.py"    : Reads(files={"data/held.txt"}),
                "tests/spawner.py"   : Reads()
            }
        ),
        tmp_path,
        {"tests/bystander.py", "tests/spawner.py"}
    )
    modules = kept.readings.modules

    assert (
        sorted(modules),
        modules["tests/bystander.py"],
        modules["tests/reader.py"].files,
        modules["tests/spawner.py"].opaque,
        kept.ignored
    ) == (
        [
            "tests/bystander.py", "tests/held.py", "tests/lister.py",
            "tests/reader.py", "tests/spawner.py"
        ],
        Reads(files={".env"}, folders={"src/__pycache__"}),
        {"data/a.txt", "data/held.txt"},
        False,
        {".env": sha256(b"A=1\n").hexdigest()}
    )


@mark.parametrize(
    ("recorded", "arguments"),
    [
        param(True, ("-k", "spawned"), id="keyword"),
        param(True, ("tests/test_spawner.py::test_spawned",), id="other-node"),
        param(True, ("tests/test_reader.py::test_read",), id="named-node"),
        param(False, ("-k", "spawned"), id="first-keyword"),
        param(False, ("tests/test_spawner.py",), id="first-path")
    ]
)
def test_a_narrowed_run_keeps_no_record(
    arguments : tuple[str, ...],
    project   : Pytester,
    recorded  : bool
):
    """
    Pins that a passing run leaving out a test it had to take, through a
    keyword, a node id, or a path, keeps the record it found, so the next
    run still takes each module reading the change.
    """
    if recorded:
        affected(project)
    kept = project.path / ".reads"
    held = kept.read_bytes() if recorded else None
    (project.path / "data/a.txt").write_text("b\n")
    affected(project, *arguments)

    assert (kept.read_bytes() if kept.exists() else None) == held


def test_the_plugin_without_a_record_named_keeps_nothing(
    monkeypatch : MonkeyPatch,
    pytester    : Pytester
):
    """
    Pins that loading the plugin with no `--reads` hears nothing, keeps no
    record, and prints no header.
    """
    monkeypatch.delenv("PYTEST_ADDOPTS", raising=False)
    pytester.makeini("[pytest]\n")
    pytester.makepyfile(test_plain="def test_plain(): ...\n")
    result = pytester.runpytest_inprocess(
        "-p",
        "tidemark.tooling.repo.reads",
        "-p",
        "no:randomly",
        "-p",
        "no:syrupy",
        "-p",
        "no:pytest-testmon"
    )

    assert (
        result.ret,
        any(line.startswith("reads: ") for line in result.outlines)
    ) == (0, False)


def test_the_staged_tree_holds_each_path_beside_its_mode_and_blob(tmp_path: Path):
    """
    Pins the tree the index stages, uncommitted files included.
    """
    check_output(["git", "init", "--quiet"], cwd=tmp_path)
    (tmp_path / "a b.txt").write_text("a\n")
    check_output(["git", "add", "--all"], cwd=tmp_path)
    blob = check_output(
        ["git", "hash-object", "a b.txt"],
        cwd  = tmp_path,
        text = True
    ).strip()

    assert staged(tmp_path / ".git/index", tmp_path) == {"a b.txt": f"100644 {blob}"}
