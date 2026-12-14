"""
Pins the record `tidemark.tooling.repo.reads` keeps of what each test module
reads, meaning the reads `Listener` hears and where each lands, the test
modules `Ledger` selects for each change, and the runs `Selector` collects
and records, the last through `pytester` running `pytest` with the plugin
over a scratch project.
"""

from collections.abc import Mapping
from common.reads    import SUITE, passed_modules
from json            import loads
from os              import O_APPEND, O_RDONLY, O_RDWR, O_TRUNC, O_WRONLY, utime
from pathlib         import Path
from pytest          import Item, MonkeyPatch, Pytester, RunResult, fixture, mark, param
from subprocess      import check_output
from sys             import modules
from types           import ModuleType, SimpleNamespace

from tidemark.tooling.repo.objects import hashed
from tidemark.tooling.repo.reads   import Ledger, Listener, Readings, Reads, Selection, Selector, staged, stamped
from tidemark.tooling.repo.reads   import written

BLOB = "bd2c89c15cf5290bc8b5e0d71f071132864134c3"
"""
The blob id git gives a file holding `A=1` and a newline.
"""

pytestmark = mark.reads(
    "src/tidemark/tooling/repo/objects.py",
    "src/tidemark/tooling/repo/reads.py",
    "src/tidemark/tooling/startup"
)


def affected(project: Pytester, *arguments: str) -> tuple[set[str], str]:
    """
    Runs `pytest` over the project with the plugin through `ran`.

    Returns:
        The test modules that ran, and the line the plugin printed in the
        summary.
    """
    result = ran(project, *arguments)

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
    starting a process that declares the files it reads and the folder it
    lists, a bystander, and a module requesting a fixture.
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
                "tests/spawner.py"   : Reads(
                    declared = {"data/*.toml", "src/pkg/run.py"},
                    lists    = {"listed"},
                    started  = {"true"}
                )
            }
        ),
        tree = {
            "data/a.txt"          : "100644 a",
            "data/c.toml"         : "100644 t",
            "data/held.txt"       : "100644 h",
            "data/listed/one.txt" : "100644 o",
            "listed/one.txt"      : "100644 e",
            "pyproject.toml"      : "100644 p",
            "src/pkg/code.py"     : "100644 c",
            "src/pkg/run.py"      : "100644 u",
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
        param({"data/a.txt": "100644 b"}, {"tests/reader.py"}, id="read"),
        param({"data/a.txt": None}, {"tests/reader.py"}, id="removed"),
        param({"data/held.txt": "100644 i"}, {"tests/held.py"}, id="fixture"),
        param({"data/listed/two.txt": "100644 t"}, {"tests/lister.py"}, id="listed"),
        param(
            {"data/listed/new/one.txt": "100644 w"},
            {"tests/lister.py"},
            id = "nested"
        ),
        param({"data/listed/one.txt": "100644 n"}, set(), id="entry"),
        param({"docs/page.md": "100644 m"}, set(), id="unread"),
        param({"src/pkg/code.py": "100644 d"}, set(), id="traced"),
        param(
            {"data/a.txt": "100644 b", "tests/reader.py": None},
            set(),
            id = "module-removed"
        ),
        param({"data/c.toml": "100644 s"}, {"tests/spawner.py"}, id="declared"),
        param({"data/d.toml": "100644 d"}, {"tests/spawner.py"}, id="declared-new"),
        param(
            {"src/pkg/run.py": "100644 v"},
            {"tests/spawner.py"},
            id = "declared-traced"
        ),
        param(
            {"listed/two.txt": "100644 w"},
            {"tests/spawner.py"},
            id = "declared-listing"
        ),
        param({"listed/one.txt": "100644 n"}, set(), id="declared-listing-entry")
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
    through its own reads or a fixture's, listing the folder whose entries
    moved, or starting a process whose `reads` mark declares a glob or a
    folder matching the changed file, traced Python included, or one it
    lists matching a path added or removed, and none a tree no longer holds.
    """
    changed   = record.tree | change
    tree      = {path: meta for path, meta in changed.items() if meta is not None}
    selection = record.selected(tmp_path, tree)

    assert (
        selection.modules, selection.reason, selection.starting
    ) == (selected, None, int("tests/spawner.py" in selected))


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


def ran(project: Pytester, *arguments: str, apart: bool = False) -> RunResult:
    """
    Stages the project and runs `pytest` over it with the plugin, in this
    process, where the audit hook each run adds hears nothing once the run
    ends, or in a fresh one where `apart` is set.

    Returns:
        The result of the run.
    """
    check_output(["git", "add", "--all"], cwd=project.path)

    return (project.runpytest_subprocess if apart else project.runpytest_inprocess)(
        "-p",
        "tidemark.tooling.repo.reads",
        "-p",
        "no:randomly",
        "-p",
        "no:syrupy",
        "-p",
        "no:pytest-testmon",
        "-rA",
        f"--reads={project.path / '.reads'}",
        f"--staged={project.path / '.git/index'}",
        *arguments
    )


@mark.parametrize(
    ("selection", "message"),
    [
        param(
            Selection(reason="a change reaches what the collection read"),
            "reads: every test runs, since a change reaches what the collection read",
            id = "every"
        ),
        param(
            Selection(changed=1, modules=frozenset({"tests/a.py"}), starting=1),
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
    Pins the summary line a selection prints.
    """
    assert selection.message == message


def reported(item: Item, listener: Listener, when: str) -> SimpleNamespace:
    """
    Hands `listener` the passing report of the `when` phase of `item`.

    Returns:
        The report its hook returns.
    """
    hook = listener.pytest_runtest_makereport(
        call = SimpleNamespace(when=when),
        item = item
    )
    next(hook)
    try:
        hook.send(SimpleNamespace(longrepr=None, outcome="passed", passed=True))
    except StopIteration as stopped:
        return stopped.value
    raise AssertionError("the hook yields once")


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
        "tests/test_first.py", "tests/test_reader.py", "tests/test_second.py"
    }


def test_a_change_the_collection_read_runs_every_test(record: Ledger, tmp_path: Path):
    """
    Pins that a change to a file the collection read takes every test, and
    that a change to a file every test reads through the environment takes
    none beyond the modules reading it, since `py:whole` takes every test
    for it.
    """
    assert (
        record.selected(
            tmp_path,
            record.tree | {"data/settings.toml": "100644 c"}
        ).reason,
        record.selected(tmp_path, record.tree | {"uv.lock": "100644 u"}).reason
    ) == ("a change reaches what the collection read", None)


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
        listener.at.files, listener.at.folders, listener.at.started
    ) == (files, folders, set())


@mark.parametrize(
    ("event", "arguments", "started"),
    [
        param(
            "_posixsubprocess.fork_exec",
            ((b"/usr/bin/git",), ["git", "status"], None),
            {"git"},
            id = "process"
        ),
        param("os.system", (b"mise run lint",), {"mise"}, id="system"),
        param("os.posix_spawn", ("/bin/sh", ["sh"], {}), {"sh"}, id="spawn"),
        param("os.exec", (b"/usr/bin/env", ["env"], {}), {"env"}, id="exec"),
        param("os.spawn", (0, "/bin/dash", ["dash"], {}), {"dash"}, id="spawned"),
        param("os.fork", (), {"fork"}, id="fork"),
        param("os.forkpty", (), {"forkpty"}, id="forkpty"),
        param(
            "socket.connect",
            (None, "/tmp/forkserver"),
            {"forkserver"},
            id = "unix-socket"
        ),
        param("socket.connect", (None, ("127.0.0.1", 80)), set(), id="inet-socket")
    ]
)
def test_a_process_started_lands_its_program_under_the_module(
    arguments : tuple,
    event     : str,
    listener  : Listener,
    started   : set[str]
):
    """
    Pins that a process started, or a socket reaching one by its path, lands
    the name of its program under the test module as one whose reads no
    record follows.
    """
    heard(arguments=arguments, event=event, listener=listener)

    assert listener.at.started == started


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


@mark.parametrize(
    ("change", "reason"),
    [
        param({}, None, id="nothing"),
        param(
            {"src/pkg/code.py": "100644 d"},
            "the collection started a process",
            id = "traced"
        ),
        param(
            {"data/listed/two.txt": "100644 t"},
            "the collection started a process",
            id = "moved"
        )
    ]
)
def test_any_change_once_the_collection_started_a_process_runs_every_test(
    change   : Mapping[str, str],
    reason   : str | None,
    record   : Ledger,
    tmp_path : Path
):
    """
    Pins that the collection starting a process, which no module declares,
    takes every test on any change, traced Python included.
    """
    record.readings.collection.started = {"git"}

    assert record.selected(tmp_path, record.tree | change).reason == reason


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
        {"tests/test_held.py"}
    )


@fixture
def probe(listener: Listener, monkeypatch: MonkeyPatch) -> ModuleType:
    """
    Imports a module of the checkout defining a cached loader that reads
    `a.txt` through `listener`.
    """
    module          = ModuleType("probe")
    module.__file__ = str(listener.root / "probe.py")
    vars(module).update(heard=heard, listener=listener)
    exec(
        compile(
            "from functools import cache\n"
            "read = dict(arguments=('a.txt', 'r', 0), event='open')\n"
            "@cache\ndef load():\n    heard(**read, listener=listener)\n    return 1\n",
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
        reads["started"],
        reads["declared"],
        reads["lists"]
    ) for path, reads in modules.items()} == {
        "tests/test_bystander.py" : ([], [], [], [], []),
        "tests/test_lister.py"    : ([], ["data"], [], [], []),
        "tests/test_reader.py"    : (["data/a.txt"], [], [], [], []),
        "tests/test_spawner.py"   : ([], [], ["true"], ["data/*.toml"], ["listed"])
    }


@mark.parametrize(
    ("change", "ran"),
    [
        param({"data/a.txt": "b\n"}, {"tests/test_reader.py"}, id="read"),
        param({"data/b.txt": "b\n"}, {"tests/test_lister.py"}, id="listed"),
        param({"README.md": "r\n"}, set(), id="unread"),
        param({"data/c.toml": "c = 2\n"}, {"tests/test_spawner.py"}, id="declared")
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
    Pins that the first run takes every test and keeps its record, and that
    the next collects, among the tests the stand-in deselects, each module
    reading the changed file or listing its folder, or starting a process
    whose `reads` mark declares the file.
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

    assert listener.readings.modules["tests/case.py"].started == set()


def test_a_run_collects_nothing_only_where_the_tree_and_testmon_hold(
    record   : Ledger,
    tmp_path : Path
):
    """
    Pins that an unchanged tree beside the record `pytest-testmon` left at
    the passing run skips the run, and that a change to the tree or to that
    record starts it.
    """
    data = tmp_path / "data"
    data.write_text("one", encoding="utf-8")
    kept = record.model_copy(update={"testmon": stamped(["data"], tmp_path)["data"]})
    same = {"root": tmp_path, "testmon": data}

    skipped, moved = (
        kept.idle(tree=tree, **same)
        for tree in (kept.tree, kept.tree | {"docs/page.md": "100644 m"})
    )
    data.write_text("two!", encoding="utf-8")

    assert (
        skipped and skipped.message,
        kept.idle(tree=kept.tree, **same),
        moved
    ) == (
        (
            "reads: 0 files changed since the last passing run reach 0 test "
            "modules, 0 of them starting a process"
        ),
        None,
        None
    )


def test_a_run_collects_nothing_only_where_the_tree_holds_each_ignored_file(
    record   : Ledger,
    tmp_path : Path
):
    """
    Pins that an ignored file whose content changed since the record starts
    the run, which an unchanged one leaves skipped.
    """
    file = tmp_path / ".env"
    data = tmp_path / "data"
    file.write_text("A=1\n", encoding="utf-8")
    data.write_text("one", encoding="utf-8")
    record.ignored = hashed([".env"], tmp_path)
    record.stamps  = stamped([".env"], tmp_path)
    record.testmon = stamped(["data"], tmp_path)["data"]
    same           = {"root": tmp_path, "testmon": data, "tree": record.tree}
    results        = [record.idle(**same)]
    file.write_text("A=22\n", encoding="utf-8")
    results.append(record.idle(**same))

    assert [result is None for result in results] == [False, True]


def test_a_run_starts_where_pytest_testmon_keeps_no_record(
    record   : Ledger,
    tmp_path : Path
):
    """
    Pins that a record no plain run stamped starts the run where
    `pytest-testmon` keeps no record either.
    """
    assert record.idle(
        root    = tmp_path,
        testmon = tmp_path / "data",
        tree    = record.tree
    ) is None


def test_a_run_with_no_record_says_why_without_the_header(project: Pytester):
    """
    Pins that `--no-header` leaves the line saying why every test runs.
    """
    assert affected(project, "--no-header")[1] == (
        "reads: every test runs, since no passing run is on record"
    )


def test_a_run_with_no_record_switches_testmon_to_every_test(project: Pytester):
    """
    Pins that a run handed `--testmon-forceselect` takes
    `--testmon-noselect` in its place while no passing run is on record, so
    every module runs.
    """
    assert affected(project, "--testmon-forceselect") == (
        {
            "tests/test_bystander.py", "tests/test_lister.py",
            "tests/test_reader.py", "tests/test_spawner.py"
        },
        "reads: every test runs, since no passing run is on record"
    )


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


@mark.parametrize(
    ("text", "selected"),
    [
        param("A=1\n", set(), id="unchanged"),
        param("A=2\n", {"tests/reader.py"}, id="changed"),
        param(None, {"tests/reader.py"}, id="removed")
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
    blob id differs from the one the record kept, or the file is gone.
    """
    record.ignored = {".env": BLOB}
    record.readings.modules["tests/reader.py"].files.add(".env")
    if text is not None:
        (tmp_path / ".env").write_text(text)

    assert record.selected(tmp_path, record.tree).modules == selected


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
        {"tests/test_fetcher.py", "tests/test_reader.py"},
        True
    )


def test_an_ignored_file_holding_its_stamp_is_not_hashed(
    record   : Ledger,
    tmp_path : Path
):
    """
    Pins that a file git ignores whose size and modification time match the
    record's selects no module, whatever its bytes, while one differing in
    either selects each module reading it unless its blob id still matches.
    """
    file = tmp_path / ".env"
    file.write_text("A=1\n")
    record.ignored = {".env": BLOB}
    record.readings.modules["tests/reader.py"].files.add(".env")
    record.stamps = stamped(record.ignored, tmp_path)
    file.write_text("A=2\n")
    utime(file, ns=(file.stat().st_atime_ns, record.stamps[".env"][1]))

    assert record.selected(tmp_path, record.tree).modules == frozenset()

    file.write_text("A=22\n")

    assert record.selected(tmp_path, record.tree).modules == {"tests/reader.py"}

    file.write_text("A=1\n")

    assert record.selected(tmp_path, record.tree).modules == frozenset()


@mark.parametrize(
    ("recorded", "arguments"),
    [
        param(True, ("-k", "spawned"), id="keyword"),
        param(True, ("tests/test_spawner.py::test_spawned",), id="other-node"),
        param(True, ("tests/test_reader.py::test_read",), id="named-node"),
        param(True, ("-m", "not slow"), id="mark-expression"),
        param(True, ("-o", "addopts=-m 'not slow'"), id="overridden-addopts"),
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
    Pins that a passing run leaving out a test it had to take, through
    a keyword, a node id, a path, a mark expression other than the one
    `addopts` sets, or an `addopts` the command line overrides, keeps the
    record it found, so the next run still takes each module reading the
    change.
    """
    if recorded:
        affected(project)
    kept = project.path / ".reads"
    held = kept.read_bytes() if recorded else None
    (project.path / "data/a.txt").write_text("b\n")
    affected(project, *arguments)

    assert (kept.read_bytes() if kept.exists() else None) == held


def test_the_header_counts_every_file_changed(record: Ledger, tmp_path: Path):
    """
    Pins that the summary line of a selection counts each file changed since
    the last passing run, Python `pytest-testmon` traces included.
    """
    change = {"data/a.txt": "100644 b", "src/pkg/code.py": "100644 d"}

    assert record.selected(tmp_path, record.tree | change).message == (
        "reads: 2 files changed since the last passing run reach 1 test module, "
        "0 of them starting a process"
    )


@mark.parametrize(
    ("text", "shift", "blob"),
    [
        param("A=3\n", 1, "8a0c176a260eee216c4e8de1e739825f55e82db1", id="time"),
        param("A=22\n", 0, "d38e7c8b1a674db37a9064fa4a099843a976cbe6", id="size")
    ]
)
def test_the_kept_record_hashes_an_ignored_read_only_once_its_stamp_moves(
    blob     : str,
    record   : Ledger,
    shift    : int,
    text     : str,
    tmp_path : Path
):
    """
    Pins that the record a run keeps takes the blob id of a file git ignores
    from the earlier record while the file holds its stamp, and hashes the
    file again once its size alone or its modification time alone moves.
    """
    file = tmp_path / ".env"
    file.write_text("A=2\n")
    record.ignored = {".env": BLOB}
    record.stamps  = stamped(record.ignored, tmp_path)
    readings       = Readings(modules={"tests/reader.py": Reads(files={".env"})})
    held           = record.kept(readings, tmp_path, set()).ignored
    file.write_text(text)
    utime(file, ns=(file.stat().st_atime_ns, record.stamps[".env"][1] + shift))

    assert (held, record.kept(readings, tmp_path, set()).ignored) == (
        {".env": BLOB},
        {".env": blob}
    )


@mark.parametrize(
    ("text", "shift"),
    [
        param("A=2\n", 1, id="time"),
        param("A=22\n", 0, id="size")
    ]
)
def test_an_ignored_file_whose_stamp_moves_in_either_part_is_hashed(
    record   : Ledger,
    shift    : int,
    text     : str,
    tmp_path : Path
):
    """
    Pins that a file git ignores whose size alone or modification time alone
    differs from the record's selects each module reading it once its blob
    id changed.
    """
    file = tmp_path / ".env"
    file.write_text("A=1\n")
    record.ignored = {".env": BLOB}
    record.readings.modules["tests/reader.py"].files.add(".env")
    record.stamps = stamped(record.ignored, tmp_path)
    file.write_text(text)
    utime(file, ns=(file.stat().st_atime_ns, record.stamps[".env"][1] + shift))

    assert record.selected(tmp_path, record.tree).modules == {"tests/reader.py"}


def test_the_kept_record_rebuilds_each_whole_module_and_hashes_ignored_reads(
    record   : Ledger,
    tmp_path : Path
):
    """
    Pins that the record a run keeps takes the reads of each module that
    ran every test from this run alone, so a program it started clears,
    joins them with the earlier ones of each module that ran in part, drops
    a module the tree lost, and hashes each file read that git ignores,
    leaving out a folder it ignores.
    """
    (tmp_path / ".env").write_text("A=1\n")
    (tmp_path / ".local").write_text("A=2\n")
    (tmp_path / "src/__pycache__").mkdir(parents=True)
    kept = record.kept(
        Readings(
            modules = {
                "tests/bystander.py" : Reads(
                    files   = {".env"},
                    folders = {"src/__pycache__"}
                ),
                "tests/reader.py"    : Reads(files={".local", "data/held.txt"}),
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
        modules["tests/spawner.py"].started,
        kept.ignored,
        sorted(kept.stamps)
    ) == (
        [
            "tests/bystander.py", "tests/held.py", "tests/lister.py",
            "tests/reader.py", "tests/spawner.py"
        ],
        Reads(files={".env"}, folders={"src/__pycache__"}),
        {".local", "data/a.txt", "data/held.txt"},
        set(),
        {".env": BLOB, ".local": "f6a061061c8ea1d960b51c83f653d29f5717d6cc"},
        [".env", ".local"]
    )


@mark.parametrize(
    ("source", "failed"),
    [
        param(
            "def test_started():\n    run(['true'], check=True)\n",
            "FAILED tests/test_undeclared.py::test_started",
            id = "test"
        ),
        param(
            "@fixture\ndef closing():\n    yield\n    run(['true'], check=True)\n\n\n"
            "def test_started(closing): ...\n",
            "ERROR tests/test_undeclared.py::test_started",
            id = "teardown"
        ),
        param(
            "@fixture(scope='session')\ndef shared():\n"
            "    run(['true'], check=True)\n\n\n"
            "def test_started(shared): ...\n",
            "FAILED tests/test_undeclared.py::test_started",
            id = "session-fixture"
        ),
        param(
            "pytestmark = mark.reads()\n\n\n"
            "def test_started():\n    run(['true'], check=True)\n",
            None,
            id = "declared"
        )
    ]
)
def test_a_process_its_module_leaves_undeclared_fails_its_test(
    failed  : str | None,
    project : Pytester,
    source  : str
):
    """
    Pins that a test whose module starts a process, in a test, a fixture's
    teardown, or a fixture built once for the run, fails naming the module,
    the program, and the mark to add, unless the module carries a `reads`
    mark, which may declare nothing.
    """
    (project.path / "tests/test_undeclared.py").write_text(
        f"from pytest import fixture, mark\nfrom subprocess import run\n\n\n{source}"
    )
    result = ran(project)
    output = result.stdout.str()

    assert (
        [
            line.partition(" - ")[0]
            for line in result.outlines
            if line.startswith(("FAILED ", "ERROR "))
        ],
        "tests/test_undeclared.py started `true`" in output,
        "`pytestmark = mark.reads(...)`" in output,
        (project.path / ".reads").exists()
    ) == ([failed] if failed else [], bool(failed), bool(failed), not failed)


def test_the_plugin_without_a_record_named_keeps_nothing(
    monkeypatch : MonkeyPatch,
    pytester    : Pytester
):
    """
    Pins that loading the plugin with no `--reads` hears nothing, keeps no
    record, and prints no summary line.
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


@mark.parametrize(
    ("source", "outcomes"),
    [
        param("def test_one(): ...\n", ("failed", "passed"), id="undeclared"),
        param(
            "from pytest import mark\n\npytestmark = mark.reads()\n\n\n"
            "def test_one(): ...\n",
            ("passed", "passed"),
            id = "declared"
        )
    ]
)
def test_a_report_fails_once_where_its_module_starts_an_undeclared_process(
    outcomes : tuple[str, str],
    pytester : Pytester,
    source   : str
):
    """
    Pins that the report of a passing call fails where the module started a
    process and carries no `reads` mark, naming the module and the program,
    and that the teardown after it passes, so each test fails once.
    """
    (item,), _ = pytester.inline_genitems(
        pytester.makepyfile(source),
        "-p",
        "no:randomly",
        "-p",
        "no:syrupy"
    )
    listener = Listener(root=pytester.path.resolve())
    listener.readings.modules[item.path.name] = Reads(started={"git"})
    call = reported(item, listener, "call")

    assert (
        (call.outcome, reported(item, listener, "teardown").outcome),
        str(call.longrepr).startswith(f"{item.path.name} started `git`")
    ) == (outcomes, outcomes[0] == "failed")


def test_the_resource_tracker_a_first_lock_needs_fails_no_test(project: Pytester):
    """
    Pins that a test taking the first `multiprocessing` lock of a fresh
    process passes with no `reads` mark, since the resource tracker every
    lock shares runs before the record hears a process start.
    """
    (project.path / "tests/test_locked.py").write_text(
        "from multiprocessing import Lock\n\n\ndef test_locked():\n    Lock()\n"
    )

    assert ran(project, "tests/test_locked.py", apart=True).parseoutcomes() == {
        "passed": 1
    }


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
