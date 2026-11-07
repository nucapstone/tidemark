"""
Holds `Caption`, the label and the list `docs:render` writes beneath each
embedding of a committed drawing, the list naming each data product the
drawing is drawn from by the footnote marker citing its entry ahead of its
short name, read from the keys `mise draw` writes onto the drawing from
`FIGURES`.
"""

from pathlib               import Path
from pydantic              import BaseModel
from typing                import ClassVar, Self
from xml.etree.ElementTree import parse

from tidemark.site.citations.schemas import Bibliography
from tidemark.site.docs.outputs      import Output, Region


class Caption(BaseModel, extra="forbid", frozen=True):
    """
    The caption of one committed drawing, holding the key of each data
    product it is drawn from in the order `FIGURES` declares them.
    """

    cited   : tuple[str, ...]
    drawing : str

    folder: ClassVar[Path] = Path("docs/pages/figures")
    """
    The directory `mise draw` writes every drawing a page embeds to.
    """

    prefix: ClassVar[str] = "caption-"
    """
    What the name of the region holding a caption opens on, before the name
    of its drawing.
    """

    @property
    def embedding(self) -> list[Path]:
        """
        Lists every Markdown file git tracks that embeds the drawing.
        """
        return [
            page
            for page in Output.listed("*.md")
            if f"figures/{self.drawing}.svg)" in page.read_text(encoding="utf-8")
        ]

    @property
    def file(self) -> str:
        """
        Writes the path of the drawing below the repository's root.
        """
        return (self.folder / f"{self.drawing}.svg").as_posix()

    @classmethod
    def committed(cls) -> list[Self]:
        """
        Reads the caption of every committed drawing drawn from data, from
        the keys `mise draw` writes into its root's `data-cites` attribute,
        leaving out a drawing that carries none.
        """
        return [
            cls(cited=tuple(cited.split()), drawing=path.stem)
            for path in sorted(cls.folder.glob("*.svg"))
            if (cited := parse(path).getroot().get("data-cites"))
        ]

    def regions(self, bibliography: Bibliography) -> list[Region]:
        """
        Builds the region beneath each embedding of the drawing that holds
        its caption, a label over a list naming each product by the marker
        citing it ahead of its short name, so the page defines each citation
        in the same render.
        """
        sources = "\n".join(
            f"- {bibliography.datasets[key].marker}" for key in self.cited
        )
        return [
            Region(
                name     = f"{self.prefix}{self.drawing}",
                page     = page,
                rendered = lambda: f"Data from\n\n{sources}"
            )
            for page in self.embedding
        ]
