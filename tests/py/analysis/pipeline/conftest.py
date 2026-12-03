"""
Defines the fixtures the pipeline's tests share, meaning `modules`, which
writes modules of steps a test poses beneath its own directory.
"""

from collections.abc import Callable, Mapping
from pathlib         import Path
from pytest          import MonkeyPatch, fixture


@fixture
def modules(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
) -> Callable[[Mapping[str, str]], Path]:
    """
    Hands a test the means to write modules of its own beneath `tmp_path`,
    which this fixture puts first on the import path.

    Returns:
        A function writing each text it is given to the path beneath
        `tmp_path` it is given under, making each directory between, and
        returning `tmp_path`.
    """
    monkeypatch.syspath_prepend(tmp_path)

    def write(texts: Mapping[str, str]) -> Path:
        """
        Writes each of `texts` to the path beneath `tmp_path` it is given
        under.
        """
        for name, text in texts.items():
            (path := tmp_path / name).parent.mkdir(exist_ok=True, parents=True)
            path.write_text(text, encoding="utf-8")

        return tmp_path

    return write
