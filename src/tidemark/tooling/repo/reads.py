"""
Holds the record of what each test module reads from the checkout, as
`py:affected` loads this module into `pytest`, meaning `Listener`, which
hears each file a test opens, each folder it lists, and each process it
starts, `Ledger`, which keeps those reads from the last passing run and
picks the test modules a change reaches, and `Selector`, which collects
those modules beside the tests `pytest-testmon` selects for the Python they
run, and keeps the ledger once a run passes.
"""

from _pytest.mark     import deselect_by_mark
from _pytest.terminal import TerminalReporter
from argparse         import ArgumentParser
from collections.abc  import Collection, Generator, Iterator, Mapping
from contextlib       import contextmanager
from dataclasses      import dataclass, field
from functools        import _lru_cache_wrapper, cached_property, reduce
from multiprocessing.resource_tracker import ensure_running
from operator       import or_
from os             import O_TRUNC, O_WRONLY, PathLike, environ, fsdecode
from pathlib        import Path, PurePosixPath
from pydantic       import BaseModel, Field, ValidationError
from pytest         import CallInfo, Collector, Config, ExitCode, FixtureDef, Item, Module, Parser, Session, StashKey
from pytest         import TestReport, hookimpl
from subprocess     import check_output
from sys            import _getframe, addaudithook, argv, exit, modules, stdlib_module_names
from traceback      import walk_stack
from types          import CodeType, FrameType, FunctionType
from typing         import ClassVar, Literal, Self
from urllib.parse   import urlsplit
from urllib.request import url2pathname


class Reads(BaseModel, extra="forbid", use_attribute_docstrings=True):
    """
    What one test module, one fixture built once for a run, one cached
    loader, or the collection read from the checkout, each path relative
    to it.
    """

    declared: set[str] = Field(default_factory=set)
    """
    The globs or folders the module's `reads` mark names, each matching
    a file the processes it starts read.
    """

    files: set[str] = Field(default_factory=set)
    """
    The files opened for reading.
    """

    fixtures: set[str] = Field(default_factory=set)
    """
    The fixtures the module's tests request.
    """

    folders: set[str] = Field(default_factory=set)
    """
    The folders listed, the checkout itself as `.`.
    """

    lists: set[str] = Field(default_factory=set)
    """
    The globs or folders the `lists` of the module's `reads` mark names,
    each matching a path the processes it starts list, so adding or
    removing one reaches them.
    """

    loaders: set[str] = Field(default_factory=set)
    """
    The cached loaders called, each by its module and qualified name.
    """

    started: set[str] = Field(default_factory=set)
    """
    The programs started, whose reads no record follows, each by its file
    name.
    """

    def __or__(self, other: Self) -> Self:
        """
        Joins what `self` and `other` each read.
        """
        return type(self)(
            **{name: value | getattr(other, name) for name, value in self}
        )

    def touched(
        self,
        changed : Collection[str],
        listed  : Collection[str],
        moved   : Collection[str],
        unseen  : Collection[str]
    ) -> bool:
        """
        Whether a change reaches these reads, through a file of `unseen`
        read, a folder of `listed` whose entries moved, a file of `changed`
        that a glob or folder of `declared` matches, or a path of `moved`
        that one of `lists` matches.
        """
        return not (
            self.files.isdisjoint(unseen) and self.folders.isdisjoint(listed)
        ) or matched(self.declared, changed) or matched(self.lists, moved)


class Selection(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The test modules a run collects beside those `pytest-testmon` selects,
    or why the run takes every test.
    """

    changed: int = 0
    """
    How many files changed since the last passing run.
    """

    modules: frozenset[str] = frozenset()
    """
    The test modules reading a changed file, each by its path.
    """

    reason: str | None = None
    """
    Why every test runs, where one does.
    """

    starting: int = 0
    """
    How many of `modules` started a process.
    """

    @property
    def message(self) -> str:
        """
        Says what the run takes, for the summary `pytest` prints.
        """
        if self.reason:
            return f"reads: every test runs, since {self.reason}"

        return (
            f"reads: {self.changed} file{'s' * (self.changed != 1)} changed since the "
            f"last passing run reach{'es' * (self.changed == 1)} "
            f"{len(self.modules)} test module{'s' * (len(self.modules) != 1)}, "
            f"{self.starting} of them starting a process"
        )


class Readings(BaseModel, extra="forbid", use_attribute_docstrings=True):
    """
    What every test module, fixture built once for a run, and cached loader
    read, beside what the collection read.
    """

    collection: Reads = Field(default_factory=Reads)
    """
    What was read while the conftest files and the tests were collected, or
    while a module of the checkout ran its import, which a process makes
    once for every test after it.
    """

    fixtures: dict[str, Reads] = Field(default_factory=dict)
    """
    What each fixture built once for a run read, keyed by its name.
    """

    loaders: dict[str, Reads] = Field(default_factory=dict)
    """
    What each cached loader read on a call its cache missed, keyed by its
    module and qualified name.
    """

    modules: dict[str, Reads] = Field(default_factory=dict)
    """
    What each test module read, keyed by its path.
    """

    def __or__(self, other: Self) -> Self:
        """
        Joins what `self` and `other` each recorded, key by key.
        """
        return type(self)(
            collection = self.collection | other.collection,
            fixtures   = joined(self.fixtures, other.fixtures),
            loaders    = joined(self.loaders, other.loaders),
            modules    = joined(self.modules, other.modules)
        )

    def reach(self, reads: Reads) -> Reads:
        """
        Joins `reads` with what each fixture it requested and each cached
        loader that it or such a fixture called read.
        """
        built  = [self.fixtures[name] for name in reads.fixtures & self.fixtures.keys()]
        called = reads.loaders.union(*(fixture.loaders for fixture in built))

        return reduce(
            or_,
            (*built, *(self.loaders[name] for name in called & self.loaders.keys())),
            reads
        )


class Ledger(BaseModel, extra="forbid", use_attribute_docstrings=True):
    """
    What each test read at the last passing run, beside the tree the run
    read it from.
    """

    traced: ClassVar[frozenset[str]] = frozenset({".claude", "src", "tests"})
    """
    The folders at the checkout's top whose Python `pytest-testmon` traces
    through the code each test runs.
    """

    tree: dict[str, str]
    """
    The mode and the blob each path of the tree held, keyed by its path.
    """

    ignored: dict[str, str] = Field(default_factory=dict)
    """
    The blob id `git hash-object` gives each file read that the tree does
    not hold, as a file git ignores, keyed by its path.
    """

    readings: Readings = Field(default_factory=Readings)
    """
    What each test module read.
    """

    stamps: dict[str, tuple[int, int]] = Field(default_factory=dict)
    """
    The size and the modification time in nanoseconds each file of
    `ignored` held when it was hashed, which spares the hash of each file
    still holding both.
    """

    testmon: tuple[int, int] | None = None
    """
    The size and the modification time in nanoseconds the record of
    `pytest-testmon` held once the run that kept this record ended.
    """

    @property
    def standing(self) -> dict[str, Reads]:
        """
        Picks what each test module still in the record's tree read.
        """
        modules = self.readings.modules

        return {path: modules[path] for path in modules.keys() & self.tree.keys()}

    def idle(
        self,
        *,
        root    : Path,
        testmon : Path,
        tree    : Mapping[str, str]
    ) -> Selection | None:
        """
        Finds a run that would collect nothing, where `tree` and each file
        read outside it match the record, and the record of `pytest-testmon`
        at `testmon` is as the passing run left it, so no test failed or was
        left out since.

        Returns:
            The selection, or `None` where anything changed.
        """
        stamp = stamped([testmon.name], testmon.parent).get(testmon.name)
        if stamp is None or self.tree != tree or self.testmon != stamp:
            return None
        selection = self.selected(root, tree)

        if selection.reason or selection.modules or selection.changed:
            return None

        return selection

    def kept(self, readings: Readings, root: Path, whole: Collection[str]) -> Self:
        """
        Joins `readings` with what the record held of each test module still
        in its tree, taking the reads of each module of `whole`, which ran
        every test, from `readings` alone, and hashes each file read that
        the checkout at `root` holds outside the tree, taking the blob id
        the record holds for each file still holding its stamp.
        """
        standing = {
            path: reads for path, reads in self.standing.items() if path not in whole
        }
        joined = self.readings.model_copy(update={"modules": standing}) | readings
        read   = set().union(
            *(
                reads.files
                for reads in [
                    joined.collection,
                    *joined.fixtures.values(),
                    *joined.loaders.values(),
                    *joined.modules.values()
                ]
            )
        )

        stamps = stamped(read - self.tree.keys(), root)
        held   = {
            path: self.ignored[path]
            for path, stamp in stamps.items()
            if path in self.ignored and self.stamps.get(path) == stamp
        }

        return self.model_copy(
            update = {
                "ignored"  : held | hashed(stamps.keys() - held.keys(), root),
                "readings" : joined,
                "stamps"   : stamps
            }
        )

    @classmethod
    def read(cls, path: Path) -> Self | None:
        """
        Reads the record kept at `path`.

        Returns:
            The record, or `None` where no record of this shape is kept
            there.
        """
        try:
            return cls.model_validate_json(path.read_bytes())
        except FileNotFoundError, ValidationError:
            return None

    def selected(self, root: Path, tree: Mapping[str, str]) -> Selection:
        """
        Selects the test modules reading a file that changed between the
        record's tree and `tree`, a file outside the tree whose size or
        modification time in the checkout at `root` changed and whose blob
        id changed with it, or a folder whose entries moved.

        Returns:
            The selection, taking every test where a change reached what
            the collection read, or anything changed once the collection
            started a process.
        """
        stamps = stamped(self.ignored, root)
        stale  = [
            path for path in self.ignored
            if path not in stamps or stamps[path] != self.stamps.get(path)
        ]
        now     = hashed(stale, root)
        changed = {path for path, _ in self.tree.items() ^ tree.items()} | {
            path for path in stale if now.get(path) != self.ignored[path]
        }
        moved  = entries(self.tree) ^ entries(tree)
        listed = {str(PurePosixPath(entry).parent) for entry in moved}
        unseen = self.unseen(changed)

        collection = self.readings.reach(self.readings.collection)
        if collection.started and (changed or listed):
            return Selection(reason="the collection started a process")
        if collection.touched(changed, listed, moved, unseen):
            return Selection(reason="a change reaches what the collection read")

        reached = {
            path: reach
            for path, reads in self.readings.modules.items()
            if path in tree and (reach := self.readings.reach(reads)).touched(
                changed,
                listed,
                moved,
                unseen
            )
        }

        return Selection(
            changed  = len(changed),
            modules  = frozenset(reached),
            starting = sum(bool(reads.started) for reads in reached.values())
        )

    def unseen(self, changed: Collection[str]) -> set[str]:
        """
        Picks each path of `changed` but the Python `pytest-testmon` traces.
        """
        return {
            path
            for path in changed
            if not path.endswith(".py") or path.partition("/")[0] not in self.traced
        }


@dataclass(eq=False, kw_only=True)
class Listener:
    """
    Hears, through an audit hook, each file a process of the run opens from
    the checkout, each folder it lists there, and each process it starts,
    keeping each under the test module, the fixture built once for the run,
    or the collection reading it.

    A read a cached function of the checkout makes on a call its cache
    misses lands under that loader too, and every later caller of the loader
    reaches it. A value a `functools.cached_property` of the checkout keeps
    is dropped as each test module ends, so a later module reading the value
    reads its file again.
    """

    failed: ClassVar[StashKey[bool]] = StashKey()
    """
    Whether a test already failed for a process its module left undeclared.
    """

    getter: ClassVar[CodeType] = cached_property.__get__.__code__
    """
    The code `functools.cached_property` runs on the first read of a value,
    which it keeps on the instance for every later read.
    """

    heard_events: ClassVar[frozenset[str]] = frozenset(
        {
            "_posixsubprocess.fork_exec", "open", "os.exec", "os.fork",
            "os.forkpty", "os.listdir", "os.posix_spawn", "os.scandir",
            "os.spawn", "os.system", "socket.connect", "sqlite3.connect"
        }
    )
    """
    The audit events naming a read, a listing, or a process started, where
    a socket connected to a path reaches another process, such as the server
    a `forkserver` pool forks its workers from.
    """

    unheard: ClassVar[frozenset[str]] = frozenset({".cache", ".git", ".venv"})
    """
    The folders at the checkout's top whose reads belong to the tools rather
    than to the tests.
    """

    root: Path
    """
    The checkout, its symbolic links resolved.
    """

    at: Reads | None = None
    """
    Where a read heard now lands, `None` outside the collection, each test,
    and each fixture built once for the run.
    """

    calls: dict[str, int] = field(default_factory=dict)
    """
    How many calls each cached loader had taken when last counted.
    """

    checks: dict[str, bool] = field(default_factory=dict)
    """
    Whether each code file `checked` named is one the checkout holds outside
    its environment, keyed by the name the code carries.
    """

    held: list[tuple[object, str]] = field(default_factory=list)
    """
    Each instance a `functools.cached_property` kept a value on since the
    last test module ended, beside the name it kept the value under.
    """

    loaders: dict[str, _lru_cache_wrapper] = field(default_factory=dict)
    """
    Each cached function a module of the checkout defines, keyed by its
    module and qualified name.
    """

    module: str | None = None
    """
    The file of the test module whose reads land in `at`.
    """

    readings: Readings = field(default_factory=Readings)
    """
    What the process read.
    """

    scanned: set[str] = field(default_factory=set)
    """
    The modules already searched for cached functions.
    """

    @cached_property
    def codes(self) -> dict[CodeType, str]:
        """
        Names the cached loader running each code, refreshed whenever a scan
        finds another.
        """
        return {
            loader.__wrapped__.__code__: name
            for name, loader in self.loaders.items()
            if isinstance(loader.__wrapped__, FunctionType)
        }

    @property
    def collection(self) -> Reads:
        """
        Where a read made collecting anything but a test module lands.
        """
        return self.readings.collection

    def checked(self, file: str) -> bool:
        """
        Whether `file`, its symbolic links and `..` parts resolved, is one
        the checkout holds outside its environment.
        """
        if file not in self.checks:
            path              = Path(file).resolve()
            self.checks[file] = (
                Path(file).is_absolute()
                and path.is_relative_to(self.root)
                and not path.is_relative_to(self.root / ".venv")
            )

        return self.checks[file]

    def counted(self):
        """
        Hands each cached loader called since the last count to `at`.
        """
        self.scan()
        for name, loader in self.loaders.items():
            calls = (info := loader.cache_info()).hits + info.misses
            if calls != self.calls.get(name, 0) and self.at is not None:
                self.at.loaders.add(name)
            self.calls[name] = calls

    def ended(self):
        """
        Drops each value a `functools.cached_property` of the checkout kept
        since the last test module ended.
        """
        for instance, name in self.held:
            vars(instance).pop(name, None)
        self.held.clear()

    def heard(self, event: str, arguments: tuple, /):
        """
        Keeps the path or the process an audit event names wherever the
        frames calling it place it, leaving out every write, every path
        outside the checkout or under a folder of `unheard`, and every read
        the import machinery or `pytest` itself makes.
        """
        if self.at is None or event not in self.heard_events:
            return
        if event == "socket.connect":
            if isinstance(arguments[1], str | bytes):
                self.landed("started", PurePosixPath(fsdecode(arguments[1])).name)
            return
        if event not in {"open", "os.listdir", "os.scandir", "sqlite3.connect"}:
            self.landed("started", program(arguments, event))
            return

        named = "." if arguments[0] is None else arguments[0]
        if (
            not isinstance(named, str | bytes | PathLike)
            or event == "open" and written(flags=arguments[2], mode=arguments[1])
        ):
            return

        named = fsdecode(named)
        if event == "sqlite3.connect" and named.startswith("file:"):
            named = url2pathname(urlsplit(named).path)
        path = Path(named).resolve()
        if not path.is_relative_to(self.root) or not self.unheard.isdisjoint(
            (inside := path.relative_to(self.root)).parts[:1]
        ):
            return

        caller = next(
            frame
            for frame, _ in walk_stack(_getframe(1))
            if frame.f_back is None or not standard(frame)
        )
        if str(caller.f_globals.get("__name__")).startswith(
            ("_pytest.", "importlib._bootstrap")
        ):
            return

        self.landed(
            "folders" if event.startswith("os.") else "files",
            inside.as_posix()
        )

    def install(self):
        """
        Starts hearing every audit event of the process, once the resource
        tracker every `multiprocessing` lock shares runs, so no test starts
        it by taking the first lock.
        """
        ensure_running()
        addaudithook(self.heard)

    def kept_here(self, getter: cached_property) -> bool:
        """
        Whether the function `getter` runs is one the checkout holds.
        """
        return (
            isinstance(getter.func, FunctionType)
            and self.checked(getter.func.__code__.co_filename)
        )

    def landed(self, field: Literal["files", "folders", "started"], path: str):
        """
        Keeps `path` in `field` of `at`, and does the same for each cached
        loader running on the stack. Hands it to the collection instead
        where a module of the checkout other than the test module runs its
        import on the stack, and holds each instance a cached value of the
        checkout is being kept on.
        """
        targets = [self.at]
        self.scan()

        for frame, _ in walk_stack(_getframe(2)):
            code = frame.f_code
            if code in self.codes:
                targets.append(
                    self.readings.loaders.setdefault(self.codes[code], Reads())
                )
            elif code is self.getter and self.kept_here(
                (local := frame.f_locals)["self"]
            ):
                self.held.append((local["instance"], local["self"].attrname))
            elif (
                code.co_name == "<module>"
                and self.checked(code.co_filename)
                and code.co_filename != self.module
            ):
                targets = [self.collection]
                break

        for target in targets:
            getattr(target, field).add(path)

    @contextmanager
    def landing(self, at: Reads, module: str | None = None) -> Iterator[None]:
        """
        Lands every read made inside the block in `at`, the test module
        being `module`, and lands later reads where they landed before it.
        """
        held = self.at, self.module
        self.moved(at, module)
        try:
            yield
        finally:
            self.moved(*held)

    def moved(self, at: Reads | None, module: str | None):
        """
        Counts the cached loaders `at` called, then lands every later read
        in `at`, the test module being `module`.
        """
        self.counted()
        self.at, self.module = at, module

    @hookimpl(tryfirst=True)
    def pytest_collection_finish(self):
        """
        Stops landing reads in the collection once it ends.
        """
        self.moved(None, None)

    @hookimpl(wrapper=True)
    def pytest_fixture_setup(self, fixturedef: FixtureDef) -> Generator[None, object, object]:
        """
        Lands what a fixture built once for the run reads while it is built
        under that fixture.
        """
        if fixturedef.scope not in {"package", "session"}:
            return (yield)

        with self.landing(
            self.readings.fixtures.setdefault(fixturedef.argname, Reads())
        ):
            return (yield)

    @hookimpl(wrapper=True)
    def pytest_make_collect_report(self, collector: Collector) -> Generator[None, object, object]:
        """
        Lands what collecting a test module reads under that module, and
        what any other collector reads under the collection.
        """
        module = collector.getparent(Module)
        with (
            self.landing(self.collection)
            if module is None
            else self.landing(
                self.readings.modules.setdefault(
                    checkout_relative(module.path, self.root),
                    Reads()
                ),
                str(module.path)
            )
        ):
            try:
                return (yield)
            finally:
                if module is collector:
                    self.ended()

    @hookimpl(wrapper=True)
    def pytest_runtest_makereport(self, call: CallInfo, item: Item) -> Generator[None, TestReport, TestReport]:
        """
        Fails the call or the teardown of a test whose module, through
        its own tests or a fixture or cached loader they reach, started
        a process while no `reads` mark declares what the process reads,
        failing each test once.
        """
        report = yield
        if (
            call.when == "setup"
            or not report.passed
            or item.stash.get(self.failed, False)
        ):
            return report

        self.counted()
        module  = checkout_relative(item.path, self.root)
        started = self.readings.reach(self.readings.modules[module]).started
        if started and item.get_closest_marker("reads") is None:
            item.stash[self.failed] = True
            report.outcome          = "failed"
            report.longrepr         = (
                f"{module} started "
                f"{', '.join(f'`{name}`' for name in sorted(started))}, whose "
                "reads no record follows, so add `pytestmark = mark.reads(...)` "
                "to the module, naming each glob or folder, relative to the "
                "checkout, that the process reads, or none"
            )

        return report

    @hookimpl(wrapper=True)
    def pytest_runtest_protocol(self, item: Item, nextitem: Item | None) -> Generator[None, object, object]:
        """
        Lands what a test reads under its module, beside the fixtures it
        requests and the paths its `reads` marks declare.
        """
        reads = self.readings.modules.setdefault(
            checkout_relative(item.path, self.root),
            Reads()
        )
        reads.fixtures.update(item.fixturenames)
        for declared in item.iter_markers("reads"):
            reads.declared.update(declared.args)
            reads.lists.update(declared.kwargs.get("lists", ()))
        self.moved(reads, str(item.path))
        try:
            return (yield)
        finally:
            if nextitem is None or nextitem.path != item.path:
                self.ended()
                self.moved(None, None)

    @hookimpl(tryfirst=True)
    def pytest_sessionfinish(self, session: Session):
        """
        Stops hearing reads, and hands what a worker of `pytest-xdist` read
        to the process that started it.
        """
        self.moved(None, None)
        if hasattr(session.config, "workeroutput"):
            session.config.workeroutput["reads"] = self.readings.model_dump(mode="json")

    def scan(self):
        """
        Searches each module of the checkout imported since the last scan
        for the cached functions it defines.
        """
        fresh = {name: module for name, module in list(
            modules.items()
        ) if name not in self.scanned}
        self.scanned.update(fresh)
        found = {
            f"{name}.{loader.__qualname__}": loader
            for name, module in fresh.items()
            if self.checked(str(vars(module).get("__file__")))
            for loader in cached(vars(module).values())
            if loader.__module__ == name
        }

        if found.keys() - self.loaders.keys():
            self.loaders |= found
            vars(self).pop("codes", None)


@dataclass(eq=False, kw_only=True)
class Selector:
    """
    Collects the test modules a selection names beside those
    `pytest-testmon` selects, and keeps the record once a run passes.
    """

    kept: Path
    """
    Where the record is kept.
    """

    root: Path
    """
    The checkout, its symbolic links resolved.
    """

    selection: Selection
    """
    What the run collects beside the tests `pytest-testmon` selects.
    """

    bare: bool = False
    """
    Whether the task started the run with no further arguments, the one
    run whose pass leaves `pytest-testmon` selecting no test.
    """

    deselected: set[int] = field(default_factory=set)
    """
    The identity of each test another plugin deselected.
    """

    filtered: bool = False
    """
    Whether the run's mark expression differs from the one `addopts` sets,
    or the command line overrides `addopts`.
    """

    lost: set[str] = field(default_factory=set)
    """
    The test modules a node id names, or holding a test the run left out
    other than through the mark expression, each by its path.
    """

    marked: set[int] = field(default_factory=set)
    """
    The identity of each test the mark expression deselected.
    """

    narrowed: bool = False
    """
    Whether the run collects only the paths its arguments name.
    """

    received: Readings = field(default_factory=Readings)
    """
    What each worker of `pytest-xdist` read.
    """

    record: Ledger | None = None
    """
    The record of the last passing run, where one is kept.
    """

    status: int | None = None
    """
    The exit status the run ended on, once it ends.
    """

    taken: set[str] = field(default_factory=set)
    """
    The test modules the run collected, each by its path.
    """

    tree: dict[str, str] = field(default_factory=dict)
    """
    The tree the run reads, which the controlling process alone stages.
    """

    @property
    def complete(self) -> bool:
        """
        Whether the run took every test it had to, meaning every test of
        each module the selection names or, where every test runs, every
        test of the collection its arguments left unnarrowed, under the mark
        expression `addopts` sets.
        """
        if self.filtered:
            return False
        if self.selection.reason:
            return not (self.lost or self.narrowed)

        return self.selection.modules <= self.whole

    @property
    def passed(self) -> bool:
        """
        Whether the run took every test it had to and left none failing, or
        collected none, which leaves `pytest-testmon` no test to select.
        """
        return self.complete and self.status in {
            ExitCode.NO_TESTS_COLLECTED, ExitCode.OK
        }

    @property
    def whole(self) -> set[str]:
        """
        Picks the test modules collected whose every test ran, apart from
        those the mark expression deselected.
        """
        return self.taken - self.lost

    @hookimpl(wrapper=True)
    def pytest_collection_modifyitems(self, items: list[Item]) -> Generator[None, object, object]:
        """
        Takes back each test of a module the selection names that
        `pytest-testmon` deselected, and keeps each module collected beside
        each holding a test the run left out.
        """
        collected = {id(item): checkout_relative(
            path = item.path,
            root = self.root
        ) for item in items}
        named = [
            item for item in items if collected[id(item)] in self.selection.modules
        ]
        try:
            return (yield)
        finally:
            present = {*map(id, items), *self.deselected}
            items.extend(item for item in named if id(item) not in present)
            ran = {*map(id, items), *self.marked}
            self.taken.update(collected.values())
            self.lost.update(path for key, path in collected.items() if key not in ran)

    @hookimpl(optionalhook=True)
    def pytest_configure_node(self, node: object):
        """
        Hands the selection to a worker of `pytest-xdist`.
        """
        node.workerinput["reads"] = self.selection.model_dump(mode="json")

    def pytest_deselected(self, items: Collection[object]):
        """
        Keeps each test another plugin deselected, so the selection takes
        none of them back, apart from those the mark expression deselected.
        """
        self.deselected.update(map(id, items))
        if any(
            frame.f_code is deselect_by_mark.__code__ for frame, _ in walk_stack(None)
        ):
            self.marked.update(map(id, items))

    @hookimpl(tryfirst=True)
    def pytest_ignore_collect(self, collection_path: Path) -> bool | None:
        """
        Collects each test module the selection names, which
        `pytest-testmon` would otherwise skip.
        """
        if (
            collection_path.resolve().is_relative_to(self.root)
            and checkout_relative(collection_path, self.root) in self.selection.modules
        ):
            return False
        return None

    @hookimpl(trylast=True)
    def pytest_sessionfinish(self, exitstatus: int, session: Session):
        """
        Keeps the record of a passing run that took every test it had to,
        from the controlling process, and hands the modules a worker of
        `pytest-xdist` collected to that process.
        """
        config      = session.config
        self.status = exitstatus
        if hasattr(config, "workerinput"):
            config.workeroutput |= {
                "lost"  : sorted(self.lost),
                "taken" : sorted(self.taken)
            }
        elif self.passed:
            listener = config.pluginmanager.get_plugin("reads-listener")
            self.kept.write_text(
                (
                    (self.record or Ledger(tree={}))
                    .model_copy(update={"tree": self.tree})
                    .kept(self.received | listener.readings, self.root, self.whole)
                    .model_dump_json()
                ),
                encoding = "utf-8"
            )

    def pytest_terminal_summary(self, terminalreporter: TerminalReporter):
        """
        Says what the run takes beside the tests `pytest-testmon` selects,
        in the summary, which `--no-header` and the `pytest-xdist`
        controller leave standing, unlike the header and the collection
        line.
        """
        terminalreporter.write_line(self.selection.message)

    @hookimpl(optionalhook=True)
    def pytest_testnodedown(self, node: object):
        """
        Joins what a worker of `pytest-xdist` read and collected to what the
        others did.
        """
        output = node.workeroutput
        if "reads" in output:
            self.received |= Readings.model_validate(output["reads"])
        self.lost.update(output.get("lost", ()))
        self.taken.update(output.get("taken", ()))

    @hookimpl(trylast=True)
    def pytest_unconfigure(self, config: Config):
        """
        Stamps the record of `pytest-testmon` into the record once it
        has written its own, where a run the task started with no further
        arguments passed or collected nothing.
        """
        record = Ledger.read(self.kept)
        data   = self.kept.with_suffix("")

        if record and self.bare and self.passed and not hasattr(config, "workerinput"):
            stamp = stamped([data.name], data.parent).get(data.name)
            self.kept.write_text(
                record.model_copy(update={"testmon": stamp}).model_dump_json(),
                encoding = "utf-8"
            )


def cached(values: Collection[object]) -> Generator[_lru_cache_wrapper]:
    """
    Yields each cached function among `values` and in each class among them,
    reading each by its type alone, since a name a lazy import binds loads
    its module once anything else reads it.
    """
    for value in values:
        members = vars(value).values() if issubclass(type(value), type) else (value,)
        for member in members:
            kind = type(member)
            if kind in {classmethod, staticmethod}:
                member = member.__func__
            elif kind is property:
                member = member.fget
            if type(member) is _lru_cache_wrapper:
                yield member


def checkout_relative(path: Path, root: Path) -> str:
    """
    Names `path` relative to the checkout at `root`.
    """
    return (
        path.resolve()
            .relative_to(root)
            .as_posix()
    )


def configured(config: Config) -> str:
    """
    Reads the mark expression the `addopts` of the configuration sets.
    """
    parser = ArgumentParser(add_help=False, allow_abbrev=False)
    parser.add_argument("-m", default="")

    return parser.parse_known_args(config.getini("addopts"))[0].m


def entries(tree: Collection[str]) -> set[str]:
    """
    Lists each path in `tree` beside each folder above one, the checkout
    itself aside.
    """
    return {
        *tree,
        *(str(folder) for path in tree for folder in PurePosixPath(path).parents)
    } - {"."}


def hashed(paths: Collection[str], root: Path) -> dict[str, str]:
    """
    Gives each file among `paths` in the checkout at `root` the blob id `git
    hash-object` computes for it, in one call.

    Returns:
        The blob id of each path holding a file, keyed by its path.
    """
    files = sorted(path for path in paths if (root / path).is_file())

    return dict(
        zip(
            files,
            check_output(
                ["git", "hash-object", "--stdin-paths"],
                cwd   = root,
                input = "\n".join(files),
                text  = True
            ).split(),
            strict = True
        )
    ) if files else {}


def main(arguments: list[str]) -> int:
    """
    Prints what a run of `py:affected` takes where it would collect nothing,
    from the record at the first argument and the index at the second, so
    the task starts no `pytest`.

    Returns:
        0 where the run would collect nothing, and 1 where it must start.
    """
    kept, index = map(Path, arguments)
    root        = Path.cwd().resolve()
    record      = Ledger.read(kept)
    idle        = record and record.idle(
        root    = root,
        testmon = kept.with_suffix(""),
        tree    = staged(index, root)
    )
    if idle:
        print(idle.message)

    return 0 if idle else 1


def matched(globs: Collection[str], paths: Collection[str]) -> bool:
    """
    Whether a glob of `globs`, or a folder of them, matches a path of
    `paths`.
    """
    return any(
        PurePosixPath(path).full_match(glob) or PurePosixPath(path).full_match(
            f"{glob}/**"
        )
        for glob in globs
        for path in paths
    )


def program(arguments: tuple, event: str) -> str:
    """
    Names the program an audit event starting a process runs.

    Returns:
        The file name of the program, or `fork` and `forkpty` where the
        process forks without running one.
    """
    match event, arguments:
        case "_posixsubprocess.fork_exec", (_, [named, *_], *_): pass
        case "os.fork" | "os.forkpty", _ : return event.removeprefix("os.")
        case "os.spawn", (_, named, *_)  : pass
        case "os.system", (command,)     : named = fsdecode(command).split()[0]
        case _, (named, *_)              : pass

    return PurePosixPath(fsdecode(named)).name


def pytest_addoption(parser: Parser):
    """
    Adds the options naming the record and the index staging the tree.
    """
    group = parser.getgroup("reads", "the record of the files each test reads")
    group.addoption(
        "--bare",
        action = "store_true",
        help   = "Whether the task started the run with no further arguments"
    )
    group.addoption(
        "--reads",
        help = "Where the record of the files each test reads is kept",
        type = Path
    )
    group.addoption(
        "--staged",
        help = "The git index staging the tree the run reads",
        type = Path
    )


def staged(index: Path, root: Path) -> dict[str, str]:
    """
    Reads the tree that the git index at `index` stages in the checkout
    at `root`.

    Returns:
        The mode and the blob each staged path holds, keyed by its path.
    """
    listing = check_output(
        ["git", "ls-files", "--stage", "-z"],
        cwd  = root,
        env  = environ | {"GIT_INDEX_FILE": str(index)},
        text = True
    )

    return {
        path: meta.rsplit(" ", 1)[0]
        for meta, path in (entry.split("\t", 1) for entry in listing.split(
            "\0"
        ) if entry)
    }


def stamped(paths: Collection[str], root: Path) -> dict[str, tuple[int, int]]:
    """
    Reads the size and the modification time in nanoseconds of each file
    among `paths` in the checkout at `root`.

    Returns:
        The stamp of each path holding a file, keyed by its path.
    """
    return {
        path: (stat.st_size, stat.st_mtime_ns)
        for path in paths
        if (file := root / path).is_file() and (stat := file.stat())
    }


def standard(frame: FrameType) -> bool:
    """
    Whether `frame` runs a module of the standard library, the import
    machinery aside.
    """
    name = str(frame.f_globals.get("__name__"))

    return (
        name.partition(".")[0] in stdlib_module_names
        and not name.startswith("importlib._bootstrap")
    )


def written(*, flags: int, mode: str | None) -> bool:
    """
    Whether an `open` audit event in `mode`, or with `flags` where it names
    no mode, writes rather than reads.
    """
    if mode is None:
        return bool(flags & (O_TRUNC | O_WRONLY))

    return "w" in mode or "x" in mode or "a" in mode and "+" not in mode


@hookimpl(tryfirst=True)
def pytest_load_initial_conftests(early_config: Config):
    """
    Starts hearing reads ahead of the conftest files, where a record is
    named.
    """
    if early_config.known_args_namespace.reads is not None:
        listener = Listener(root=early_config.rootpath.resolve())
        listener.moved(listener.collection, None)
        listener.install()
        early_config.pluginmanager.register(listener, "reads-listener")


def joined(first: Mapping[str, Reads], second: Mapping[str, Reads]) -> dict[str, Reads]:
    """
    Joins the reads `first` and `second` each hold under a key.
    """
    return {key: first.get(key, Reads()) | second.get(
        key,
        Reads()
    ) for key in first.keys() | second.keys()}


@hookimpl(tryfirst=True)
def pytest_configure(config: Config):
    """
    Selects the test modules a changed file reaches, or takes every test,
    where a record is named, ahead of `pytest-testmon` reading its options,
    once the listener stops hearing reads until the collection starts.
    """
    if config.option.reads is None:
        return

    config.pluginmanager.get_plugin("reads-listener").moved(None, None)
    root = config.rootpath.resolve()
    if hasattr(config, "workerinput"):
        selector = Selector(
            kept      = config.option.reads,
            root      = root,
            selection = Selection.model_validate(config.workerinput["reads"])
        )
    else:
        record   = Ledger.read(config.option.reads)
        tree     = staged(config.option.staged, root)
        selector = Selector(
            bare     = config.option.bare,
            filtered = config.option.markexpr != configured(config) or any(
                entry.partition("=")[0] == "addopts"
                for entry in config.option.override_ini or ()
            ),
            kept = config.option.reads,
            lost = {
                checkout_relative(
                    path = config.invocation_params.dir / node.partition("::")[0],
                    root = root
                )
                for node in config.args
                if "::" in node
            },
            narrowed  = config.args_source is Config.ArgsSource.ARGS,
            record    = record,
            root      = root,
            selection = record.selected(root, tree) if record else Selection(
                reason = "no passing run is on record"
            ),
            tree = tree
        )

    if selector.selection.reason and config.getoption("testmon_forceselect", False):
        config.option.testmon_forceselect = False
        config.option.testmon_noselect    = True

    config.pluginmanager.register(selector, "reads-selector")


if __name__ == "__main__":
    exit(main(argv[1:]))
