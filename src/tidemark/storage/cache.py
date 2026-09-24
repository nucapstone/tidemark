"""
Resolves each source's directory under the repository's `data/` from any
working directory, and records in each fetched directory the `Request` that
filled it. A fetch whose request differs from the recorded one empties the
directory first. `tidemark clean`, which the `data:clean` task runs, removes
everything under `data/` except the stakeholder's files.
"""

from datetime           import date
from enum               import StrEnum, auto
from importlib.metadata import distribution
from json               import dumps as to_json
from pathlib            import Path
from pydantic           import BaseModel, Field
from shutil             import rmtree


class Request(BaseModel, extra="forbid", frozen=True, strict=True):
    """
    The parameters a fetch sends, which `Store.prepare` records as the
    `manifest.json` of the directory the fetch fills, with each fetch
    declaring a subclass that names its own fields.

    The record is strict, so a field typed as a list or a tuple refuses a
    `set` rather than converting it into a list in the set's own order, and
    a list of names is typed `list[str]` and filled with `sorted(...)`.
    """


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
    own directory and each fetch its own manifest.
    """

    root: Path = Field(default_factory=lambda: Store.repository() / "data")

    @property
    def provided(self) -> Path:
        """
        Returns the directory holding the files the stakeholder shares by
        hand, which `clean` leaves in place.
        """
        return self.directory(Source.PROVIDED)

    def clean(self):
        """
        Removes every entry under `data/` except `data/provided/`, which
        holds the stakeholder's files, and `.gitkeep`, which keeps the
        directory in git.

        A symlinked entry is removed as a link, leaving what it points to
        in place.
        """
        keep = {self.provided, self.root / ".gitkeep"}

        for path in self.root.iterdir():
            if path in keep:
                continue
            if path.is_dir(follow_symlinks=False):
                rmtree(path)
            else:
                path.unlink()

    def directory(self, source: Source) -> Path:
        """
        Returns `source`'s directory under `data/`, named for the member
        in lowercase.
        """
        return self.root / source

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
        manifest = directory / "manifest.json"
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
        Returns the clone that `uv sync` installed the package from, read
        from the install record that PEP 610 defines, which is what makes
        every directory below resolve the same from any working directory.
        """
        return Path.from_uri(distribution("tidemark").origin.url)


def to_text(value: object) -> str:
    """
    Returns the text a manifest records for `value`, a `date` or one of its
    subclasses `datetime` and `pd.Timestamp`, and raises `TypeError` for any
    other value JSON has no type for.

    A `set` is one such value, because Python salts the hash of a string
    with a random value in each process, so a set of strings prints its
    items in a different order from one run to the next. A list made
    from a set keeps that order, which is why a set enters a request as
    `sorted(...)`. `json.dumps` calls this for every value it cannot write
    itself, and since Python 3.14 it adds a note to the error naming the
    field that holds the value.
    """
    if isinstance(value, date):
        return str(value)
    raise TypeError(
        f"a manifest records JSON values and dates alone, not a value of "
        f"type {type(value).__module__}.{type(value).__qualname__}, and a set "
        f"enters a request as sorted(...)"
    )
