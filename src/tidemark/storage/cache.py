"""
Resolves each source's directory under the repository's `data/` from any
working directory, and records in each fetched directory the request that
filled it. A fetch whose request differs from the recorded one empties the
directory first. `tidemark clean`, which the `data:clean` task runs, removes
everything under `data/` except the stakeholder's files.
"""

from enum               import StrEnum, auto
from importlib.metadata import distribution
from json               import dumps as to_json
from pathlib            import Path
from pydantic           import BaseModel, Field
from shutil             import rmtree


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
        Locates the directory holding the files the stakeholder shares by
        hand.

        Returns:
            `data/provided/`, which `clean` leaves in place while it
            removes everything beside it.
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
        Places `source` under `data/` in a directory named for the member
        in lowercase.

        Args:
            source: The service, or the stakeholder, whose files land there.

        Returns:
            That source's directory, whether or not a fetch has created it
            yet.
        """
        return self.root / source

    def prepare(self, directory: Path, request: dict[str, object]):
        """
        Readies `directory` for the fetch `request` describes, removing the
        directory first when its `manifest.json` is missing or records a
        different request.

        It then writes `request` there as JSON with sorted keys, so a
        request repeated with the same values of the same types writes the
        same text. Every file in the directory therefore comes from one
        request, and a fetch that calls this before writing finds every
        file an earlier run of the same request wrote, including one an
        interrupted run left partial.

        Args:
            directory : A fetched directory under `data/`, such as a
                        collection's directory beneath the SWOT directory.
            request   : The parameters the fetch sends, each value a JSON
                        type or a value written as its `str`, such as a
                        `pd.Timestamp`, and never a `set`, whose `str`
                        orders its items differently from one run to the
                        next.
        """
        manifest = directory / "manifest.json"
        record   = to_json(request, default=str, indent=2, sort_keys=True)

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
