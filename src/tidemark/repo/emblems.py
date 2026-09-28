"""
Holds `EmblemCheck`, which holds each mark the palette declares to the file
drawing it and to the colors its fills take.
"""

from collections.abc import Iterator
from pathlib         import Path
from pydantic        import Field
from re              import findall

from tidemark.identity.schemas import Palette
from tidemark.repo.checks      import Check
from tidemark.repo.schemas     import Finding


class EmblemCheck(Check):
    """
    Every mark the palette declares is a file whose hexes are exactly the
    ones the palette names for it, and every drawing in a folder a declared
    mark sits in is one the palette declares.

    A fill is read as every hex the file carries, in either case and from
    three to eight digits, so a copy the palette no longer holds, a mark
    taking another hex, and a hex written with an alpha channel are each
    reported, while a fill written as a color name or as `rgb()` is not
    read.
    """

    palette: Palette = Field(default_factory=Palette.shipped)
    """
    The palette declaring each mark and the colors its fills take.
    """

    @property
    def strays(self) -> set[str]:
        """
        Gathers every drawing in a folder a declared mark sits in that the
        palette declares no mark for.
        """
        folders = {Path(path).parent for path in self.palette.emblems}
        return {
            str(drawing) for folder in folders for drawing in folder.glob("*.svg")
        } - self.palette.emblems.keys()

    def scan(self) -> Iterator[Finding]:
        """
        Names each mark whose file is missing or whose hexes differ from the
        ones the palette names for it, and each of `strays`.
        """
        for path, declared in self.palette.fills.items():
            if not Path(path).exists():
                yield Finding(
                    file    = Path(path),
                    message = "the palette declares a mark no file holds"
                )
                continue

            carried = set(findall(r"#[0-9A-Fa-f]{3,8}\b", self.tree.read(path)))
            if carried != declared:
                yield Finding(
                    file    = Path(path),
                    message = f"the mark's fills set {self.serial(sorted(carried))} "
                    f"where the palette names {self.serial(sorted(declared))}"
                )

        yield from self.listed(self.strays, "drawings the palette declares no mark for")
