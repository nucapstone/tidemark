"""
Holds `StepCache`, Hamilton's cache adapter keying each analysis step's
result on the code the step runs, beside `hash_frame`, the fingerprint
Hamilton takes of a polars frame. `Graph` builds its driver over the
adapter, so `tidemark run` and `tidemark schedule` read back each result
nothing it depends on has changed since, which `tidemark cache` reports on.
"""

from collections.abc          import Iterable, Iterator
from contextlib               import contextmanager
from functools                import cached_property
from hamilton.caching         import fingerprinting
from hamilton.caching.adapter import HamiltonCacheAdapter
from hamilton.caching.stores.base   import ResultRetrievalError
from hamilton.caching.stores.file   import FileResultStore
from hamilton.caching.stores.memory import InMemoryMetadataStore
from hamilton.caching.stores.sqlite import SQLiteMetadataStore
from hashlib   import sha256
from pathlib   import Path
from polars    import DataFrame
from sqlite3   import Connection
from tempfile  import TemporaryDirectory
from threading import local
from typing    import Any, Self
from weakref   import ref

from tidemark.sources.storage.store import Fingerprint, Snapshot

CONNECTIONS = local()


class Metadata(SQLiteMetadataStore):
    """
    Hamilton creates one connection per thread with check_same_thread=False.
    """

    def _close_connection(self):
        """
        Release only the connection owned by the calling thread. A store may
        be collected elsewhere while this thread still has work.
        """
        if hasattr(self._thread_local, "connection"):
            connection = self._thread_local.connection
            owners     = getattr(CONNECTIONS, "owners", [])
            for owner in owners:
                if owner.connection is connection:
                    owner.close()
                    owners.remove(owner)
                    del self._thread_local.connection
                    return
            super()._close_connection()

    def _get_connection(self) -> Connection:

        if not hasattr(self._thread_local, "connection"):
            connection = super()._get_connection()
            try:
                connection.execute("PRAGMA busy_timeout=5000")
                if connection.execute("PRAGMA journal_mode=WAL").fetchone() != ("wal",):
                    raise RuntimeError("Hamilton metadata requires SQLite WAL mode")
                owners             = getattr(CONNECTIONS, "owners", [])
                CONNECTIONS.owners = [
                    owner for owner in owners if owner.store() is not None
                ] + [OwnedConnection(connection, self)]
            except BaseException:
                self._close_connection()
                raise
        return self._thread_local.connection


class StepCache(HamiltonCacheAdapter):
    """
    Hamilton's cache adapter, which files each step's result under a key
    joining the step's code version to the data version of every input it
    reads, the code version here covering the code the step calls as well as
    its own source.

    Hamilton's own code version hashes the source of the function
    defining the step alone, and Hamilton's caching guide, at
    https://hamilton.apache.org/concepts/caching/, says it does not version
    the calls that function makes, nor the libraries it runs on. Each
    code version here is the SHA-256, in hexadecimal, of Hamilton's beside
    `basis`, so a change to any module of the package, to an installed
    library, or to the interpreter computes every step again.
    """

    def __init__(self, modules: Iterable[str], **settings: Any):
        """
        Builds the adapter for the steps `modules` define.

        Args:
            modules: The dotted name of each module whose functions define
                     the steps.
            settings: The keyword arguments Hamilton's adapter takes, such
                      as the cache's `path` and each behavior.
        """
        if "path" in settings:
            settings["metadata_store"] = Metadata(settings["path"])
            settings["result_store"]   = VerifiedResults(settings["path"])
        super().__init__(**settings)
        self.modules = tuple(modules)

    @cached_property
    def basis(self) -> str:
        """
        Fingerprints what every step's result rests on beyond its own
        source, as `Fingerprint.code` reads it of `modules`, once per
        adapter.
        """
        return Fingerprint.code(self.modules)

    def _execute_node(self, *, node_kwargs: dict[str, Any], **settings: Any) -> Any:
        """
        Reject a changed input after the step reads it, before Hamilton
        caches its result.
        """
        with self.reading(node_kwargs):
            return super()._execute_node(node_kwargs=node_kwargs, **settings)

    @staticmethod
    @contextmanager
    def reading(node_kwargs: dict[str, Any]) -> Iterator[None]:
        """
        Check snapshots after a successful read, preserving any step error.
        """
        yield
        for value in node_kwargs.values():
            for item in value if isinstance(value, (list, tuple)) else (value,):
                if isinstance(item, Snapshot):
                    item.verify()

    @classmethod
    @contextmanager
    def scratch(cls, directory: Path, modules: Iterable[str]) -> Iterator[Self]:
        """
        Builds an adapter for the steps `modules` define that keeps its
        keys in memory and its results in a directory of its own beneath
        `directory`, removed once the block ends, so a cache there stays as
        it stood, every step computing again.
        """
        # Hamilton's in-memory result store lacks the `_materialized_path` its
        # adapter reads for a step kept in a format, so the results go to files.
        with TemporaryDirectory(dir=directory) as folder:
            yield cls(
                modules,
                metadata_store = InMemoryMetadataStore(),
                result_store   = FileResultStore(folder)
            )

    def version_code(self, node_name: str, run_id: str | None = None) -> str:
        """
        Versions the code of the step `node_name` as the SHA-256 of
        Hamilton's own version of it beside `basis`.

        Returns:
            The version, in hexadecimal, since a cache key joins its parts
            with hyphens.
        """
        own = super().version_code(node_name, run_id)

        return sha256(f"{own}{self.basis}".encode()).hexdigest()


class VerifiedResults(FileResultStore):
    """
    Treat a mismatched result as a cache miss so Hamilton recomputes it.
    """

    def get(self, data_version: str) -> Any:
        result = super().get(data_version)
        if fingerprinting.hash_value(result) != data_version:
            raise ResultRetrievalError(f"Cached result differs from {data_version}")
        return result


class OwnedConnection:
    """
    Close a thread-local connection on thread exit, even when the driver
    survives.
    """

    def __del__(self):
        self.close()

    def __init__(self, connection: Connection, store: Metadata):
        self.store      = ref(store)
        self.connection = connection

    def close(self):

        if self.connection is not None:
            self.connection.close()
            self.connection = None


@fingerprinting.hash_value.register(DataFrame)
def hash_frame(frame: DataFrame, *args: Any, **kwargs: Any) -> str:
    """
    Fingerprints a polars frame from each column's name and type beside
    every row, in order.

    Hamilton's own fingerprint of a polars frame hashes its rows alone, so a
    frame whose column is renamed or cast to another integer type keeps the
    fingerprint it had, and every step reading it is read back.

    Returns:
        The fingerprint, as Hamilton writes one.
    """
    return fingerprinting.hash_bytes(
        str(frame.schema).encode() + (
            frame.hash_rows()
                 .to_numpy()
                 .tobytes()
        )
    )
