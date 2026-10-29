"""
Holds `Study`, one study in `docs/references.bib`, and `Dataset`, one data
product the site shows, each beside the footnote definition citing it, with
`Bibliography`, every entry the file holds, and `Resolved`, the citation the
DOI resolver answers for an entry's DOI. `docs:render` writes every page's
definitions through them, and `tidemark cite` prints them and holds each
DOI to its resolver, so the forms `.github/CONTRIBUTING.md` → Citing a Study
sets out are written once, here.
"""

from abc          import abstractmethod
from bibtexparser import parse_file
from bibtexparser.middlewares       import LatexDecodingMiddleware, SeparateCoAuthors, SplitNameParts
from bibtexparser.middlewares.names import NameParts
from bibtexparser.model             import Entry
from collections.abc                import Callable, Iterable, Sequence
from functools   import cache
from html        import unescape
from pathlib     import Path
from pydantic    import AliasPath, BaseModel, Field, model_validator
from re          import sub
from requests    import HTTPError, Session
from typing      import ClassVar, Self
from unicodedata import combining, normalize

from tidemark.services.schemas import Fetched, Retrieved
from tidemark.storage.store    import Store


class Named(Retrieved):
    """
    One author the DOI resolver names, as a person's family name or as the
    literal name of an organization.
    """

    family: str | None = None
    """
    A person's family name, as the resolver writes it.
    """

    literal: str | None = None
    """
    An organization's name, written whole.
    """

    @property
    def name(self) -> str:
        """
        Reads the name an entry holds for the author, the family name of a
        person or the whole name of an organization.
        """
        return self.family or self.literal or ""


class Resolved(Fetched, coerce_numbers_to_str=True):
    """
    The citation the DOI resolver answers for one DOI as CSL-JSON, which
    `doi.org` sends on from the registration agency behind the DOI.
    """

    service: ClassVar[str] = "https://doi.org/"

    title: str
    """
    The title of the study or the data product.
    """

    authors: list[Named] = Field([], validation_alias="author")
    """
    Each author, in the order the citation names them.
    """

    issue: str | None = None
    """
    The journal's issue, where the work appeared in one.
    """

    journal: str | None = Field(None, validation_alias="container-title")
    """
    The journal the study appeared in, which CSL-JSON names its container.
    """

    publisher: str | None = None
    """
    Who publishes the work.
    """

    version: str | None = None
    """
    The version of a data product, where the agency records one.
    """

    volume: str | None = None
    """
    The journal's volume, where the work appeared in one.
    """

    year: str = Field(validation_alias=AliasPath("issued", "date-parts", 0, 0))
    """
    The year the work was issued, the first part of its first date.
    """

    @property
    def names(self) -> list[str]:
        """
        Names each author as an entry holds them.
        """
        return [author.name for author in self.authors]

    @staticmethod
    @cache
    def opened(thread: int) -> Session:
        """
        Opens the session one thread's requests go through, asking the
        resolver for CSL-JSON, the one format every registration agency
        behind `doi.org` answers in alike.

        Args:
            thread: The number `threading.get_ident` gives the thread.
        """
        session = Session()
        session.headers["Accept"] = "application/vnd.citationstyles.csl+json"

        return session


class Cited(BaseModel, extra="ignore", frozen=True):
    """
    One entry in `docs/references.bib`, under the key a footnote cites it
    by, holding the fields every kind of entry shares.
    """

    # A `<name><year>` key, with a letter after the year for a second entry.
    form: ClassVar[str] = r"[a-z]+[0-9]{4}[a-z]?"

    title : str
    year  : str
    doi   : str | None = None
    names : list[str]  = Field(min_length=1)
    key   : str        = Field(pattern=rf"^{form}$")

    @property
    def authors(self) -> str:
        """
        Names the authors the way a citation does, meaning the name alone
        for one author, the two names joined by an ampersand for two, and
        the first name followed by `et al.` for three or more.
        """
        match self.names:
            case [only]          : return only
            case [first, second] : return f"{first} & {second}"
            case [first, *_]     : return f"{first} et al."

    @property
    def credited(self) -> list[str]:
        """
        Lists each passage a credits file sets for the entry, its citation
        alone.
        """
        return [self.reference]

    @property
    def definition(self) -> str:
        """
        Writes the footnote definition citing the entry, its reference under
        its key.
        """
        return f"[^{self.key}]: {self.reference}"

    @property
    def quoted(self) -> str:
        """
        Writes the title in double quotes, closed on a period unless it ends
        in a question mark or an exclamation mark of its own.
        """
        return f'"{self.title}{"" if self.title.endswith(("?", "!")) else "."}"'

    @property
    @abstractmethod
    def reference(self) -> str:
        """
        Writes the citation the definition holds, in the form
        `.github/CONTRIBUTING.md` → Citing a Study sets out for the kind
        of entry.
        """

    def checked(self) -> list[str]:
        """
        Holds the entry to the citation the DOI resolver answers for its
        DOI, as `drift` compares them.

        Returns:
            Each line `drift` writes, or one line naming the DOI and how the
            resolver refused it.
        """
        try:
            return self.drift(Resolved.fetched(str(self.doi)))
        except HTTPError as error:
            return [f"{self.key} carries the DOI {self.doi}, which {error}"]

    @abstractmethod
    def compared(self, resolved: Resolved) -> list[tuple[str, object, object]]:
        """
        Pairs each field the DOI resolver answers for with the entry's own.

        Returns:
            Each field's name, the entry's value, and the resolver's.
        """

    def drift(self, resolved: Resolved) -> list[str]:
        """
        Compares the entry with the citation the resolver answers for its
        DOI, reading two values as one wherever they differ only in case, in
        accents, in markup, or in the dash or the quotation mark set, since
        an entry keeps a title in title case and its authors' accents where
        an agency need not.

        Returns:
            One line for each field the two read differently, naming the
            entry, the field, its value in the entry, and the resolver's.
        """
        return [
            f"{self.key} carries {field} as {mine!r} where doi.org reads {theirs!r}"
            for field, mine, theirs in self.compared(resolved)
            if self.plain(mine) != self.plain(theirs)
        ]

    @classmethod
    def from_entry(cls, entry: Entry) -> Self:
        """
        Reads an entry out of the one bibtexparser parsed, naming each of
        its authors as `named` writes them. An entry naming no author fails
        validation, since `names` needs at least one.
        """
        fields = {field.key: field.value for field in entry.fields}
        return cls.model_validate(
            fields
            | {
                "key"   : entry.key,
                "names" : [cls.named(name) for name in fields.get("author", [])]
            }
        )

    @staticmethod
    def marked(keys: Iterable[str]) -> str:
        """
        Writes the footnote marker citing the entry under each of `keys`,
        one straight after another, as a run of citations reads.
        """
        return "".join(f"[^{key}]" for key in keys)

    @staticmethod
    @abstractmethod
    def named(name: NameParts) -> str:
        """
        Writes one author's name as the citation shows it.
        """

    @staticmethod
    def plain(value: object) -> str:
        """
        Reduces `value` to the text two citations of one work share, meaning
        its markup and its accents dropped, every dash a hyphen and every
        quotation mark a straight one, its runs of space single, and the
        whole in lower case.
        """
        decomposed = normalize("NFKD", unescape(sub(r"<[^>]+>", "", str(value))))
        letters    = "".join(char for char in decomposed if not combining(char))
        return " ".join(
            letters.translate(str.maketrans("‐‑‒–—’‘”“", "-----''\"\"")).split()
        ).casefold()


class Dataset(Cited):
    """
    One data product's entry in `docs/references.bib`, holding the fields
    its citation reads and the short name a figure's caption shows.
    """

    shorthand: str
    """
    The short name of the producer and the publisher a caption shows, such as
    `AVISO/DUACS, CNES`.
    """

    addendum: str | None = None
    """
    The acknowledgment the publisher's terms ask work using the product to
    carry, as they word it, where they word one.
    """

    publisher: str | None = None
    """
    Who publishes the product, where it is not its producer.
    """

    url: str | None = None
    """
    Where the product is read from, for a product with no DOI.
    """

    version: str | None = None
    """
    The version of the product, where its producer numbers one.
    """

    @property
    def credited(self) -> list[str]:
        """
        Lists the product's citation followed by the acknowledgment its
        publisher's terms ask work using it to carry, where they ask one.
        """
        return [self.reference, *filter(None, [self.addendum])]

    @property
    def marker(self) -> str:
        """
        Writes the footnote marker citing the product ahead of the short
        name a caption shows.
        """
        return f"[^{self.key}] {self.shorthand}"

    @property
    def reference(self) -> str:
        """
        Writes the citation of the product, its producers, its year, its
        quoted title, its version and publisher where it has them, and its
        DOI, or else its address.
        """
        return " ".join(
            filter(
                None,
                [
                    f"{self.authors} {self.year}.",
                    self.quoted,
                    self.version and f"Version {self.version}.",
                    self.publisher and f"*{self.publisher}*.",
                    f"<https://doi.org/{self.doi}>." if self.doi else f"<{self.url}>."
                ]
            )
        )

    def compared(self, resolved: Resolved) -> list[tuple[str, object, object]]:
        """
        Pairs the title, the year, and the producers with the resolver's,
        beside the version and the publisher wherever both sides hold one.
        """
        return [
            ("title", self.title, resolved.title),
            ("year", self.year, resolved.year),
            ("producers", self.names, resolved.names),
            *(
                (field, mine, theirs)
                for field, mine, theirs in (
                    ("version", self.version, resolved.version),
                    ("publisher", self.publisher, resolved.publisher)
                )
                if mine and theirs
            )
        ]

    @model_validator(mode="after")
    def located(self) -> Self:
        """
        Holds the entry to a DOI or to an address.

        Raises:
            ValueError: Where the entry holds neither.
        """
        if not (self.doi or self.url):
            raise ValueError(f"{self.key} holds neither a DOI nor a url")

        return self

    @staticmethod
    def named(name: NameParts) -> str:
        """
        Writes a producer's name whole, as an organization's is written.
        """
        return name.merge_first_name_first


class Study(Cited):
    """
    One study's entry in `docs/references.bib`, holding the fields its
    citation reads.
    """

    doi     : str
    journal : str
    volume  : str
    number  : str | None = None
    pages   : str | None = None

    @property
    def reference(self) -> str:
        """
        Writes the citation of the study, its authors, its year, its quoted
        title, and the journal it appeared in with its volume, its issue
        and its pages or article number where the entry has them, closing on
        its DOI.
        """
        issue = f"({self.number})" if self.number else ""
        pages = f": {self.pages}" if self.pages else ""
        return (
            f"{self.authors} {self.year}. {self.quoted} *{self.journal}* "
            f"{self.volume}{issue}{pages}. <https://doi.org/{self.doi}>"
        )

    def compared(self, resolved: Resolved) -> list[tuple[str, object, object]]:
        """
        Pairs the title, the journal, the year, the volume, the issue, the
        first author, and the count of authors with the resolver's, leaving
        out the pages, which some agencies leave out or give as the count of
        a study's pages.
        """
        return [
            ("title", self.title, resolved.title),
            ("journal", self.journal, resolved.journal),
            ("year", self.year, resolved.year),
            ("volume", self.volume, resolved.volume),
            ("number", self.number, resolved.issue),
            ("first author", self.names[0], next(iter(resolved.names), None)),
            ("author count", len(self.names), len(resolved.names))
        ]

    @staticmethod
    def named(name: NameParts) -> str:
        """
        Writes an author's surname, keeping any particle, such as `van`,
        ahead of it.
        """
        return " ".join([*name.von, *name.last])


class Bibliography(BaseModel, extra="forbid", frozen=True):
    """
    Every study and every data product `docs/references.bib` holds, each
    under the key a footnote cites it by.
    """

    file: ClassVar[Path] = Path("docs", "references.bib")

    studies  : frozendict[str, Study]
    datasets : frozendict[str, Dataset] = frozendict()

    kinds: ClassVar[dict[str, type[Cited]]] = {"article": Study, "dataset": Dataset}
    """
    The kind of entry each BibTeX entry type reads as.
    """

    @property
    def credits(self) -> str:
        """
        Writes the list of every data product whose publisher's terms ask
        work using it to carry an acknowledgment, in the order of their
        keys, each item naming the product by its short name beside the
        footnote marker citing it, ahead of the acknowledgment as the terms
        word it.
        """
        return "\n".join(
            f"- **{dataset.shorthand}**[^{key}], *{dataset.addendum}*"
            for key, dataset in sorted(self.datasets.items())
            if dataset.addendum
        )

    @property
    def entries(self) -> frozendict[str, Cited]:
        """
        Gathers every entry the file holds, studies and data products alike,
        under its key.
        """
        return self.studies | self.datasets

    @property
    def listed(self) -> list[dict[str, str]]:
        """
        Lists every study the way the site reads it, naming its key, its
        authors the way a citation names them, its year, its title, and the
        journal it appeared in, leaving out every data product.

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
        Writes the definition of each entry `keys` names, in the order
        given, each on one line with a blank line between two of them.
        """
        return "\n\n".join(self.entries[key].definition for key in keys)

    def covers(self, name: str) -> bool:
        """
        Tells whether a data product's entry names `name` among its
        producers or as its short name.
        """
        return any(
            name in dataset.names or name == dataset.shorthand
            for dataset in self.datasets.values()
        )

    def drift(
        self,
        *keys : str,
        track : Callable[[Sequence[Cited]], Iterable[Cited]] = iter
    ) -> list[str]:
        """
        Holds each entry carrying a DOI to the citation the DOI resolver
        answers for it, or only those `keys` names where it names any,
        requesting every one at once and waiting on each as `track` hands it
        over, which a bar counting the entries passes through.

        Returns:
            One line for each field an entry reads differently from its
            resolver, or for a DOI the resolver refuses, in the order of the
            keys.
        """
        held = [
            entry
            for key, entry in sorted(self.entries.items())
            if entry.doi and (not keys or key in keys)
        ]
        with Fetched.pool(len(held)) as pool:
            sent = {entry.key: pool.submit(entry.checked) for entry in held}
            return [*sent[entry.key].result() for entry in track(held)]

    @classmethod
    def located(cls) -> Path:
        """
        Locates `docs/references.bib` under the repository root.
        """
        return Store.repository() / cls.file

    @classmethod
    def read(cls, path: Path) -> Self:
        """
        Reads every study and every data product in the BibTeX file at
        `path`, first decoding the LaTeX each field is written in and then
        splitting each entry's authors into their names and each name into
        its parts. The decoding drops the braces an entry protects its
        capitals and its organizations with and writes a page range's two
        hyphens as the en dash the citation shows.

        Raises:
            ValueError: Where the file holds a block bibtexparser could not
                        read, such as a second entry under a key the file
                        already holds, or an entry of a type the file reads
                        no form for, naming the line the block opens on.
        """
        library = parse_file(
            path,
            append_middleware = [
                LatexDecodingMiddleware(),
                SeparateCoAuthors(),
                SplitNameParts()
            ]
        )
        failures = [
            f"line {block.start_line + 1} of {path} holds a block bibtexparser could "
            f"not read: {block.error}"
            for block in library.failed_blocks
        ] + [
            f"line {entry.start_line + 1} of {path} holds an @{entry.entry_type} "
            "entry, which the file reads no form for"
            for entry in library.entries
            if entry.entry_type not in cls.kinds
        ]
        if failures:
            raise ValueError("\n".join(failures))

        read = {
            kind: {
                entry.key: model.from_entry(entry)
                for entry in library.entries
                if entry.entry_type == kind
            }
            for kind, model in cls.kinds.items()
        }
        return cls(datasets=read["dataset"], studies=read["article"])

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
        return [key for key in keys if key not in self.entries]
