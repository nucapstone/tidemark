"""
Holds `Study`, one study in `docs/references.bib` and the footnote
definition citing it, beside `Bibliography`, every study the file holds.
The task behind `docs:render` writes every page's definitions through them,
and `tidemark cite` prints the definitions for an issue or a pull request
through them too, so the form `.github/CONTRIBUTING.md` → Citing a Study
sets out is written once, here.
"""

lazy from bibtexparser             import parse_file
lazy from bibtexparser.middlewares import LatexDecodingMiddleware, SeparateCoAuthors, SplitNameParts
lazy from bibtexparser.model       import Entry
from pathlib  import Path
from pydantic import BaseModel, Field
from typing   import ClassVar, Self

lazy from tidemark.storage.store import Store


class Study(BaseModel, extra="ignore", frozen=True):
    """
    One study's entry in `docs/references.bib`, holding the fields its
    citation reads.
    """

    # A `<surname><year>` key, with a letter after the year for a second study.
    form: ClassVar[str] = r"[a-z]+[0-9]{4}[a-z]?"

    doi      : str
    journal  : str
    pages    : str
    title    : str
    volume   : str
    year     : str
    number   : str | None = None
    surnames : list[str]  = Field(min_length=1)
    key      : str        = Field(pattern=rf"^{form}$")

    @property
    def authors(self) -> str:
        """
        Names the authors the way a citation does, meaning the surname alone
        for one author, the two surnames joined by an ampersand for two, and
        the first surname followed by `et al.` for three or more.
        """
        match self.surnames:
            case [only]          : return only
            case [first, second] : return f"{first} & {second}"
            case [first, *_]     : return f"{first} et al."

    @property
    def definition(self) -> str:
        """
        Writes the footnote definition citing the study, in the form
        `.github/CONTRIBUTING.md` → Citing a Study sets out. The title
        closes on a period unless it ends in a question mark or an
        exclamation mark of its own, and the issue number is left out where
        the entry has none.
        """
        issue = f"({self.number})" if self.number else ""
        stop  = "" if self.title.endswith(("?", "!")) else "."
        return (
            f'[^{self.key}]: {self.authors} {self.year}. "{self.title}{stop}" '
            f"*{self.journal}* {self.volume}{issue}: {self.pages}. "
            f"<https://doi.org/{self.doi}>"
        )

    @classmethod
    def from_entry(cls, entry: Entry) -> Self:
        """
        Reads a study out of the entry bibtexparser parsed, taking the
        surname of each author from the name parts `SplitNameParts`
        separates and keeping any particle, such as `van`, ahead of it. An
        entry naming no author fails validation, since `surnames` needs at
        least one.
        """
        fields = {field.key: field.value for field in entry.fields}
        return cls.model_validate(
            fields
            | {
                "key"      : entry.key,
                "surnames" : [
                    " ".join([*name.von, *name.last]) for name in fields.get(
                        "author",
                        []
                    )
                ]
            }
        )


class Bibliography(BaseModel, extra="forbid", frozen=True):
    """
    Every study `docs/references.bib` holds, under the key a footnote cites
    it by.
    """

    file: ClassVar[Path] = Path("docs", "references.bib")

    studies: frozendict[str, Study]

    @property
    def listed(self) -> list[dict[str, str]]:
        """
        Lists every study the way the site reads it, naming its key, its
        authors the way a citation names them, its year, its title, and the
        journal it appeared in.

        Returns:
            One entry per study, in the order of their keys.
        """
        return [
            {
                "authors" : study.authors,
                "journal" : study.journal,
                "key"     : key,
                "title"   : study.title,
                "year"    : study.year
            }
            for key, study in sorted(self.studies.items())
        ]

    def cite(self, *keys: str) -> str:
        """
        Writes the definition of each study `keys` names, in the order
        given, each on one line with a blank line between two of them.
        """
        return "\n\n".join(self.studies[key].definition for key in keys)

    @classmethod
    def located(cls) -> Path:
        """
        Locates `docs/references.bib` under the repository root.
        """
        return Store.repository() / cls.file

    @classmethod
    def read(cls, path: Path) -> Self:
        """
        Reads every study in the BibTeX file at `path`, first decoding
        the LaTeX each field is written in and then splitting each entry's
        authors into their names and each name into its parts. The decoding
        drops the braces an entry protects its capitals with and writes a
        page range's two hyphens as the en dash the citation shows.

        Raises:
            ValueError: Where the file holds a block bibtexparser could not
                        read, such as a second entry under a key the file
                        already holds, naming the line the block opens on.
        """
        library = parse_file(
            path,
            append_middleware = [
                LatexDecodingMiddleware(),
                SeparateCoAuthors(),
                SplitNameParts()
            ]
        )
        if library.failed_blocks:
            raise ValueError(
                "\n".join(
                    f"line {block.start_line + 1} of {path} holds a block bibtexparser "
                    f"could not read: {block.error}"
                    for block in library.failed_blocks
                )
            )
        return cls(
            studies = {entry.key: Study.from_entry(entry) for entry in library.entries}
        )

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the file `located` finds.
        """
        return cls.read(cls.located())

    def unknown(self, *keys: str) -> list[str]:
        """
        Names each of `keys` that no entry in the file holds.

        Returns:
            Each such key, in the order given, and an empty list where every
            key names an entry.
        """
        return [key for key in keys if key not in self.studies]
