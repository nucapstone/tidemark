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
from shutil             import rmtree

# The install record PEP 610 defines points at the clone `uv sync` installed from.
data = Path.from_uri(distribution("tidemark").origin.url) / "data"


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

    @property
    def directory(self) -> Path:
        """
        Returns the source's directory under `data/`, named for the member
        in lowercase.
        """
        return data / self


def clean():
    """
    Removes every entry under `data/` except `data/provided/`, which holds
    the stakeholder's files, and `.gitkeep`, which keeps the directory in
    git.

    A symlinked entry is removed as a link, leaving what it points to in
    place.
    """
    for path in data.iterdir():
        if path.name in {".gitkeep", Source.PROVIDED}:
            continue
        if path.is_dir(follow_symlinks=False):
            rmtree(path)
        else:
            path.unlink()


def prepare(directory: Path, request: dict[str, object]):
    """
    Readies `directory` for the fetch `request` describes, removing the
    directory first when its `manifest.json` is missing or records a
    different request.

    It then writes `request` there as JSON with sorted keys, so a request
    repeated with the same values of the same types writes the same text.
    Every file in the directory therefore comes from one request, and a
    fetch that calls this before writing finds every file an earlier run of
    the same request wrote, including one an interrupted run left partial.

    Args:
        directory : A fetched directory under `data/`, such as a
                    collection's directory beneath `Source.SWOT.directory`.
        request   : The parameters the fetch sends, each value a JSON
                    type or a value written as its `str`, such as a
                    `pd.Timestamp`, and never a `set`, whose `str` orders
                    its items differently from one run to the next.
    """
    manifest = directory / "manifest.json"
    record   = to_json(request, default=str, indent=2, sort_keys=True)

    if manifest.is_file() and manifest.read_text(encoding="utf-8") == record:
        return
    if directory.exists():
        rmtree(directory)
    directory.mkdir(parents=True)
    manifest.write_text(record, encoding="utf-8")
