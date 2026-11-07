"""
Holds `Kit`, the declaration each entry of the design kit under `docs/kit/`
keeps beside its code, which `docs:render` sets out as the region of
`.claude/docs/docs-site.md` listing each piece and when to reach for it and
as the region of the catalog page carrying each file the pieces are written
in.
"""

from more_itertools import map_reduce
from operator       import itemgetter
from pathlib        import Path
from pydantic       import BaseModel
from typing         import ClassVar, Self

from tidemark.analysis.pipeline.promises import Promises
from tidemark.site.docs.outputs          import Table


class Exhibit(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One example the catalog page sets a piece out working in.
    """

    name: str
    """
    The example's title on the catalog page.
    """

    says: str
    """
    What the example shows the piece doing.
    """


class Piece(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One piece of the kit, a building block every widget reaches for, beside
    the exports of its entry that make it up.
    """

    examples: list[Exhibit]
    """
    Every example the catalog page sets the piece out in.
    """

    exports: list[str]
    """
    The names its entry exports for it.
    """

    key: str
    """
    The piece's own name on the catalog page and in its address.
    """

    name: str
    """
    The piece's title.
    """

    replaces: str
    """
    What a widget wrote for itself before the piece stood in for it.
    """

    sources: list[str]
    """
    The files under its entry's folder that hold its exports.
    """

    use: str
    """
    When a widget reaches for the piece.
    """

    machine: str | None = None
    """
    The Zag.js machine the piece runs on, where one covers it.
    """


class KitEntry(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One entry the kit's `package.json` exports, as the `pieces.json` beside
    its code declares it.
    """

    name: str
    """
    The entry's title.
    """

    pieces: list[Piece]
    """
    Every piece the entry exports, in the order the catalog walks them.
    """

    says: str
    """
    What the entry holds.
    """


class Kit(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every entry of the kit under the name its module path ends on.
    """

    entries: frozendict[str, KitEntry]
    """
    Each entry under its folder's name, as in `controls`.
    """

    root: ClassVar[Path] = Path("docs/kit")
    """
    The kit's folder from the repository's root.
    """

    @property
    def pieces(self) -> list[tuple[str, Piece]]:
        """
        Pairs every piece with the folder of the entry it is reached
        through, entry by entry in the order of the folders' names and piece
        by piece as each entry declares them.
        """
        return [
            (folder, piece)
            for folder, entry in self.entries.items()
            for piece in entry.pieces
        ]

    @property
    def sources(self) -> str:
        """
        Writes each file the pieces are written in once, in the order
        `pieces` pairs them, as a line naming the file and the pieces it
        holds above the include VitePress sets the file through.
        """
        held = map_reduce(
            (
                (f"{folder}/{source}", f"**{piece.name}**")
                for folder, piece in self.pieces
                for source in piece.sources
            ),
            itemgetter(0),
            itemgetter(1)
        )
        return "\n\n".join(
            f"`{Kit.root / path}` holds {Promises.listed(names)}."
            f"\n\n<<< @/../kit/{path}"
            for path, names in held.items()
        )

    @property
    def table(self) -> str:
        """
        Writes one row per piece, naming the entry it is reached through,
        the exports that make it up, when to reach for it, and what it
        replaces.
        """
        return str(
            Table(
                headers = [
                    "Piece", "Entry", "Exports", "When to Reach for It", "In Place Of"
                ],
                rows = [
                    [
                        piece.name,
                        f"`@tidemark/kit/{folder}`",
                        ", ".join(f"`{name}`" for name in piece.exports),
                        Table.cell(piece.use),
                        Table.cell(piece.replaces)
                    ]
                    for folder, piece in self.pieces
                ]
            )
        )

    @classmethod
    def read(cls, root: Path = root) -> Self:
        """
        Reads the `pieces.json` each entry's folder under `root` holds, in
        the order of the folders' names.
        """
        return cls(
            entries = {
                path.parent.name: KitEntry.model_validate_json(path.read_bytes())
                for path in sorted(root.glob("*/pieces.json"))
            }
        )
