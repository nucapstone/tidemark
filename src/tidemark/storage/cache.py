"""
Resolves each source's directory under the repository's `data/` from any
working directory, and records in each fetched directory the `Request` that
filled it. A fetch whose request differs from the recorded one empties the
directory first. `tidemark clean`, which the `data:clean` task runs, removes
everything under `data/` except the stakeholder's files and the record of
each run.
"""

from datetime           import date
from enum               import StrEnum, auto
from importlib.metadata import distribution
from json               import dumps as to_json
from pathlib            import Path
from pydantic           import BaseModel, Field, ValidationError
from shutil             import rmtree
from typing             import Self


class Request(BaseModel, extra="forbid", frozen=True, strict=True):
    """
    The parameters every file a fetch writes into one directory shares,
    which `Store.prepare` records as the `manifest.json` of that directory,
    with each fetch declaring a subclass that names its own fields.

    The record is strict, so a field typed as a list or a tuple refuses a
    `set` rather than converting it into a list in the set's own order. Two
    shapes still reach that order, and each has a form that closes it:

    - A list made from a set, which a field typed as `Names` from
      `tidemark.pipeline.config` refuses, accepting only the sorted list
      `sorted(...)` returns
    - A set inside a plain `BaseModel` nested in the request, which a
      nested record avoids by subclassing `Request` too
    """

    @classmethod
    def recorded(cls, directory: Path) -> Self | None:
        """
        Reads the request `Store.prepare` recorded in `directory`.

        Returns:
            That request, or `None` where the directory holds no
            `manifest.json` or one this record cannot read, either of which
            `Store.prepare` treats as a different request.
        """
        try:
            return cls.model_validate_json(Store.manifest(directory).read_bytes())
        except (FileNotFoundError, ValidationError):
            return None


class Source(StrEnum):
    """
    Names each source whose files land in their own directory under `data/`,
    `PROVIDED` holding the files the stakeholder shares by hand and every
    other member holding what a fetch wrote.
    """

    COOPS    = auto()
    GAUGES   = auto()
    PROVIDED = auto()
    SWOT     = auto()


class Store(BaseModel, extra="forbid"):
    """
    The repository's `data/` directory, under which each source keeps its
    own directory, each fetch its own manifest, and each run its record
    under `runs/`.
    """

    root: Path = Field(default_factory=lambda: Store.repository() / "data")

    @property
    def provided(self) -> Path:
        """
        Locates the directory holding the files the stakeholder shares by
        hand.

        Returns:
            `data/provided/`, which `clean` leaves in place while it
            removes everything beside it.
        """
        return self.directory(Source.PROVIDED)

    @property
    def runs(self) -> Path:
        """
        Locates the directory holding the record of each run `tidemark run`
        computed.

        Returns:
            `data/runs/`, which `clean` leaves in place beside
            `data/provided/`.
        """
        return self.root / "runs"

    def clean(self):
        """
        Removes every entry under `data/` except `data/provided/`, which
        holds the stakeholder's files, `data/runs/`, which holds the record
        of each run, and `.gitkeep`, which keeps the directory in git.

        A symlinked entry is removed as a link, leaving what it points to
        in place.
        """
        keep = {self.provided, self.root / ".gitkeep", self.runs}

        for path in self.root.iterdir():
            if path in keep:
                continue
            if path.is_dir(follow_symlinks=False):
                rmtree(path)
            else:
                path.unlink()

    def directory(self, source: Source) -> Path:
        """
        Places `source` under `data/` in a directory named for the member
        in lowercase.

        Args:
            source: The service, or the stakeholder, whose files land there.

        Returns:
            That source's directory, whether or not a fetch has created it
            yet.
        """
        return self.root / source

    @staticmethod
    def manifest(directory: Path) -> Path:
        """
        Locates the file recording the request that filled `directory`.

        Returns:
            The `manifest.json` of that directory, whether or not a fetch
            has written it yet.
        """
        return directory / "manifest.json"

    def prepare(self, directory: Path, request: Request):
        """
        Readies `directory` for the fetch `request` describes, removing the
        directory first when its `manifest.json` is missing or records a
        different request.

        It then writes the fields of `request` there as JSON with sorted
        keys, so the same request writes the same text on every run. A fetch
        that calls this before writing therefore finds the files an earlier
        run of the same request left, including a partial one.

        A value JSON has no type for passes through `to_text`, which refuses
        a set, whereas `model_dump_json` would write the set in its own
        order.

        Args:
            directory : A fetched directory under `data/`, such as a
                        collection's directory beneath the SWOT directory.
            request   : The record of what the fetch sends, each value a
                        JSON type or a date, which `to_text` writes as its
                        `str`.

        Raises:
            TypeError: When `request` holds a `set` or another value that
                       is neither a JSON type nor a date, before anything in
                       `directory` is removed.
        """
        manifest = Store.manifest(directory)
        record   = to_json(
            request.model_dump(),
            default   = to_text,
            indent    = 2,
            sort_keys = True
        )

        if manifest.is_file() and manifest.read_text(encoding="utf-8") == record:
            return
        if directory.exists():
            rmtree(directory)
        directory.mkdir(parents=True)
        manifest.write_text(record, encoding="utf-8")

    @classmethod
    def repository(cls) -> Path:
        """
        Finds the clone that `uv sync` installed the package from, reading
        the install record that PEP 610 defines.

        Returns:
            The repository root, which is what makes every directory below
            it resolve the same from any working directory.
        """
        return Path.from_uri(distribution("tidemark").origin.url)


def to_text(value: object) -> str:
    """
    Converts a `date` or a `datetime` for the manifest, and raises
    `TypeError` for any other value JSON has no type for.

    A `set` is one such value, because Python salts the hash of a string
    with a random value in each process, so a set of strings prints its
    items in a different order from one run to the next. `json.dumps` calls
    this for every value it cannot write itself, and since Python 3.14 it
    adds a note to the error naming the field that holds the value.

    Returns:
        The value's `str`, such as `2024-01-01` for a date or
        `2024-02-01 00:00:00+00:00` for a UTC `datetime`.
    """
    if isinstance(value, date):
        return str(value)
    raise TypeError(
        f"a manifest records JSON values and dates alone, not a value of "
        f"type {type(value).__module__}.{type(value).__qualname__}, and a set "
        f"enters a request as sorted(...)"
    )
