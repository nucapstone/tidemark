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
from hamilton.caching.stores.file   import FileResultStore
from hamilton.caching.stores.memory import InMemoryMetadataStore
from hashlib            import sha256
from importlib.metadata import distributions
from importlib.util     import find_spec
from pathlib            import Path
from polars             import DataFrame
from sys                import version
from tempfile           import TemporaryDirectory
from typing             import Any, Self

from tidemark.storage.store import Fingerprint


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
            modules  : The dotted name of each module whose functions define
                       the steps.
            settings : The keyword arguments Hamilton's adapter takes, such
                       as the cache's `path` and each behavior.
        """
        super().__init__(**settings)
        self.modules = tuple(modules)

    @cached_property
    def basis(self) -> str:
        """
        Fingerprints what every step's result rests on beyond its own
        source, meaning the SHA-256 of every `.py` file of the package
        each module of `modules` belongs to under its path in that package,
        the name and version of each installed distribution, and the
        interpreter's version, read once per adapter.

        Returns:
            The fingerprint Hamilton takes of the three, as `hash_value`
            takes one of a mapping.
        """
        sources = {
            name: Fingerprint.digest(path)
            for package in {module.partition(".")[0] for module in self.modules}
            for name, path in self.located(package).items()
        }
        installed = {held.name: held.version for held in distributions()}

        return fingerprinting.hash_value(
            {"distributions": installed, "interpreter": version, "sources": sources}
        )

    @staticmethod
    def located(package: str) -> dict[str, Path]:
        """
        Finds the `.py` files of `package`, or the one file of a module
        that is no package, each under its path in the package, such as
        `tidemark/pipeline/keys.py`.
        """
        spec = find_spec(package)

        if spec.submodule_search_locations is None:
            origin = Path(spec.origin)
            return {origin.name: origin}

        return {
            f"{package}/{path.relative_to(root).as_posix()}": path
            for root in map(Path, spec.submodule_search_locations)
            for path in root.rglob("*.py")
        }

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
                recompute      = True,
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
