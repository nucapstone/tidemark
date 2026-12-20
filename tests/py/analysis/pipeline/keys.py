"""
Pins the key each step's result is kept under, covering what the code
version `StepCache` writes covers beside a step's own source, and the
fingerprint a polars frame takes.
"""

from collections.abc              import Callable, Mapping
from common.steps                 import MODULE
from concurrent.futures           import ThreadPoolExecutor
from hamilton.caching             import fingerprinting
from hamilton.caching.adapter     import HamiltonCacheAdapter
from hamilton.caching.stores.base import ResultRetrievalError
from hamilton.caching.stores.memory import InMemoryMetadataStore, InMemoryResultStore
from pathlib   import Path
from polars    import DataFrame, Expr, Int32, col
from pytest    import MonkeyPatch, mark, param, raises
from re        import fullmatch
from sqlite3   import Connection, ProgrammingError
from threading import get_ident
from types     import SimpleNamespace

from tidemark.analysis.pipeline.config import PipelineConfig
from tidemark.analysis.pipeline.graph  import Graph
from tidemark.analysis.pipeline.keys   import Metadata, StepCache, VerifiedResults, hash_frame
from tidemark.sources.storage          import store
from tidemark.sources.storage.store    import Fingerprint

TABLE = DataFrame({"pass_number": [214, 242], "station": ["8413320", "8418150"]})


def based(*modules: str) -> str:
    """
    Reads the basis of the key `StepCache` gives the steps `modules` define,
    through an adapter keeping its cache in memory.
    """
    return StepCache(
        modules,
        metadata_store = InMemoryMetadataStore(),
        result_store   = InMemoryResultStore()
    ).basis


def packaged(modules: Callable[[Mapping[str, str]], Path]) -> Path:
    """
    Writes a package of two modules, one of them a module of steps, beside a
    module outside any package, through `modules`.

    Returns:
        The directory the three are written beneath.
    """
    return modules(
        {
            name: f"NAME = {name!r}\n"
            for name in ("outside.py", "posed/helper.py", "posed/steps.py")
        }
    )


def test_a_frame_s_fingerprint_is_the_dispatch_hamilton_reads():
    """
    Asserts that Hamilton fingerprints a polars frame through `hash_frame`
    rather than through its own, which reads the rows alone.
    """
    assert fingerprinting.hash_value.dispatch(DataFrame) is hash_frame


@mark.parametrize(
    "changed",
    [
        param(col("pass_number").alias("pass"), id="renamed"),
        param(col("pass_number").cast(Int32), id="cast"),
        param(col("pass_number").reverse(), id="reordered")
    ]
)
def test_a_frame_s_fingerprint_moves_with_a_name_a_type_or_a_row(changed: Expr):
    """
    Asserts that a frame whose column is renamed, cast to a narrower integer
    type, or reordered takes another fingerprint, whereas the same frame
    built again takes the same one.
    """
    assert hash_frame(DataFrame(TABLE.to_dict(as_series=False))) == hash_frame(TABLE)
    assert hash_frame(TABLE.select(changed, "station")) != hash_frame(TABLE)


def test_a_module_outside_any_package_is_located_as_its_own_file(
    modules: Callable[[Mapping[str, str]], Path]
):
    """
    Asserts that a module of steps outside any package covers its own file
    alone, and that a package covers every `.py` file beneath it.
    """
    root = packaged(modules)

    assert Fingerprint.located("outside") == {"outside.py": root / "outside.py"}
    assert Fingerprint.located("posed") == {
        "posed/helper.py" : root / "posed" / "helper.py",
        "posed/steps.py"  : root / "posed" / "steps.py"
    }


@mark.parametrize(
    "name, value",
    [
        param(
            "distributions",
            lambda: [SimpleNamespace(name="polars", version="0.0.1")],
            id = "distribution"
        ),
        param("version", "3.99.0", id="interpreter")
    ]
)
def test_the_basis_moves_with_the_distributions_and_the_interpreter(
    monkeypatch : MonkeyPatch,
    name        : str,
    value       : object
):
    """
    Asserts that the basis of a step's key moves once the installed
    distributions or the interpreter's version read differently.
    """
    with monkeypatch.context() as patched:
        patched.setattr(store, name, value)
        moved = based(MODULE)

    assert based(MODULE) != moved


def test_connection_closes_on_its_creating_thread(tmp_path: Path):
    """
    Drop the store from a different thread while its owner stays alive.
    """
    closed = []

    class Tracked(Connection):

        def close(self):
            closed.append(get_ident())
            super().close()

    with ThreadPoolExecutor(1) as pool:
        owner = pool.submit(get_ident).result()
        store = pool.submit(Metadata, tmp_path, {"factory": Tracked}).result()
        del store
        assert not closed
    assert closed == [owner]


def test_every_metadata_connection_has_wal_and_bounded_busy_wait(tmp_path: Path):
    """
    A worker gets its own configured connection and closes it before
    exiting.
    """
    store = Metadata(tmp_path)
    def checked() -> Connection:
        connection = store.connection
        assert connection.execute("PRAGMA journal_mode").fetchone() == ("wal",)
        assert connection.execute("PRAGMA busy_timeout").fetchone() == (5000,)
        return connection

    main = checked()
    with ThreadPoolExecutor(1) as pool:
        worker = pool.submit(checked).result()
    assert worker is not main
    with raises(ProgrammingError, match="closed"):
        worker.execute("select 1")
    assert main.execute("select 1").fetchone() == (1,)


@mark.usefixtures("data")
def test_a_step_s_code_version_joins_hamilton_s_to_the_basis():
    """
    Asserts that the code version a run files a step's result under is
    the SHA-256 of Hamilton's own version of the step beside the basis, in
    hexadecimal, so the key it joins with hyphens stays readable.
    """
    graph = Graph.over(PipelineConfig(), MODULE)
    graph.compute("samples")
    adapter = graph.driver.cache
    code    = adapter.code_versions[adapter.last_run_id]["samples_raw"]

    assert fullmatch(r"[0-9a-f]{64}", code)
    assert code == adapter.version_code("samples_raw")
    assert code != HamiltonCacheAdapter.version_code(adapter, "samples_raw")


def test_the_basis_covers_every_file_of_the_package_and_no_file_beside_it(
    modules: Callable[[Mapping[str, str]], Path]
):
    """
    Asserts that the basis of a step's key moves once any module of the
    package its module of steps belongs to changes, and stays where only a
    module outside that package changes.
    """
    packaged(modules)
    before = based("posed.steps")

    modules({"outside.py": "NAME = 'moved'\n"})

    assert based("posed.steps") == before

    modules({"posed/helper.py": "NAME = 'moved'\n"})

    assert based("posed.steps") != before


def test_wrong_cached_value_is_refused(tmp_path: Path):
    """
    A readable result under another result's version cannot be reused.
    """
    results = VerifiedResults(tmp_path)
    key     = fingerprinting.hash_value("original")
    results.set(key, "substitute")
    with raises(ResultRetrievalError):
        results.get(key)
