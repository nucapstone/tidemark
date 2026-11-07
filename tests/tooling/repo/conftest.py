"""
Defines the fixtures the tests of `tidemark.tooling.repo` share, meaning
`compiled`, which answers the lockfile `uv pip compile` writes in the format
PEP 751 sets out, and `tree`, which writes the files a case reads into a
scratch checkout.
"""

from common.tasks      import Compiler, TreeWriter
from datetime          import datetime
from pathlib           import Path
from pytest            import MonkeyPatch, fixture
from pytest_subprocess import FakeProcess
from tomlkit           import dumps


@fixture
def compiled(fp: FakeProcess) -> Compiler:
    """
    Answers `uv pip compile --format pylock.toml` through `fp`.

    Returns:
        A function registering a lockfile that pins each release it is
        given as its package's name and version, followed by the upload
        time of each wheel the release holds, as the answer to each of
        `occurrences` runs passing `flags`.
    """

    def answer(
        *releases   : tuple[str, str, *tuple[datetime, ...]],
        flags       : tuple[str, ...] = (),
        occurrences : int             = 1
    ):
        """
        Registers the lockfile pinning `releases` as the answer.
        """
        fp.register(
            [
                "uv", "pip", "compile", "--format",
                "pylock.toml", "--no-header", "--quiet", "--universal",
                *flags,
                "-"
            ],
            occurrences = occurrences,
            stdout      = dumps(
                {
                    "packages": [
                        {
                            "name"    : name,
                            "version" : version,
                            "wheels"  : [{"upload-time": time} for time in uploaded]
                        }
                        for name, version, *uploaded in releases
                    ]
                }
            )
        )

    return answer


@fixture
def tree(monkeypatch: MonkeyPatch, tmp_path: Path) -> TreeWriter:
    """
    Enters `tmp_path`, where a case writes the files the code under test
    reads.

    Returns:
        A writer putting the text it is given at the path it is given under
        `tmp_path`, making its folders, and returning that path.
    """
    monkeypatch.chdir(tmp_path)

    def write(path: str, text: str) -> Path:
        """
        Writes `text` at `path` under `tmp_path`.
        """
        written = tmp_path / path
        written.parent.mkdir(exist_ok=True, parents=True)
        written.write_text(text, encoding="utf-8")
        return written

    return write
