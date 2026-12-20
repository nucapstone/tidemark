"""
Holds `Licensing`, every license and every data source `licenses.toml`
declares, beside `License`, one license's terms and what they cover,
`Family`, one font family under a license, `Holder`, the packages or the
copied files under a license that share copyright lines, and `DataSource`,
one source's terms and where its data ship. `tidemark pack` writes the
release's `NOTICE.md` through them, `docs:render` writes the data page's
credits, each source's entry in the Credits widget, the README's list
of licenses, and the site's `CREDITS.md`, and `repo:audit` compares the
checkout with them.
"""

from collections.abc import Collection, Iterable, Mapping
from pathlib         import Path, PurePosixPath
from pydantic        import BaseModel, Field, model_validator
from tomllib         import loads
from typing          import ClassVar, Literal, Self, get_args

from tidemark.site.citations.schemas import Bibliography, Cited, Dataset
from tidemark.sources.storage.store  import Store
from tidemark.tooling.repo.checks    import Check

type Kind = Literal[
    "Gauges", "Satellites", "Datums", "Survey Marks", "Coastlines", "Seafloor"
]
"""
Each kind of source the Credits widget sets apart, in the order it sets them.
"""


class Covering(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The files and the release assets one entry of the declaration covers,
    the files as glob patterns over paths below the repository's root and
    the assets by name.
    """

    assets: tuple[str, ...] = ()
    """
    Each release asset the entry covers.
    """

    files: tuple[str, ...] = ()
    """
    Each file the wheel or the site ships that the entry covers, among them
    each drawing and each document made from a source's data.
    """

    def carries(self, asset: str) -> bool:
        """
        Tells whether `assets` names or globs the release asset `asset`.
        """
        return any(PurePosixPath(asset).full_match(pattern) for pattern in self.assets)

    def covers(self, path: str) -> bool:
        """
        Tells whether a pattern in `files` matches `path`.
        """
        return any(PurePosixPath(path).full_match(pattern) for pattern in self.files)


class Family(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One font family under a license, under the name `Faces` gives it.
    """

    copyright: str
    """
    The line each copy of the family keeps, as its license text opens on it.
    """

    family: str
    """
    The family's name.
    """

    reserved: str | None = None
    """
    The Reserved Font Name its copyright line declares, where it declares
    one.
    """


class Holder(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The packages whose code or data the site's bundle carries, or the files
    the repository copies from another project, under a license that share
    one set of copyright lines.
    """

    copyrights: tuple[str, ...] = ()
    """
    The lines each copy keeps, as the package or the project states them.
    """

    embedded: bool = False
    """
    Whether the lines sit inside the package's own files, such as a font's
    name table, rather than in the license text `bundled.json` reads.
    """

    files: tuple[str, ...] = ()
    """
    Each file the repository copies from the project, by its path below the
    repository's root.
    """

    packages: tuple[str, ...] = ()
    """
    Each package's name, as `bundled.json` records it.
    """

    @property
    def line(self) -> str:
        """
        Writes the holder's item in a notice, naming each package and then
        each file ahead of its copyright lines.
        """
        names = ", ".join(f"`{name}`" for name in (*self.packages, *self.files))
        return f"- {names}: {' '.join(self.copyrights)}".removesuffix(": ")

    @model_validator(mode="after")
    def named(self) -> Self:
        """
        Holds the holder to a package or a file.

        Raises:
            ValueError: Where it names neither.
        """
        if not (self.packages or self.files):
            raise ValueError("a holder names neither a package nor a file")

        return self


class Seal(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The badge a source whose license requires a visible credit takes on the
    data page, holding what its entry in `references.bib` lacks.
    """

    changed: str
    """
    What the project changed in the data, as the source's acknowledgment or
    its modifications word it.
    """

    license: str
    """
    The license's name, without its version.
    """

    term: str
    """
    The term of the license requiring the credit.
    """

    doi: str | None = Field(default=None, pattern=r"^10\.[0-9]{4,9}/\S+$")
    """
    The DOI of the data, where the entry's DOI names an article about them.
    """

    publisher: str | None = None
    """
    Who published the data, as DataCite records it for the data's DOI,
    where the entry names no publisher of its own.
    """

    rim: str | None = None
    """
    The license as the seal's rim reads it, where it is shorter than
    `license`.
    """

    version: str | None = None
    """
    The license's version, where it carries one.
    """

    @property
    def under(self) -> str:
        """
        Writes the license the rim reads along its foot, with its version
        where it carries one.
        """
        return " ".join(filter(None, [self.rim or self.license, self.version]))


class DataSource(Covering):
    """
    One data source, under the key of the entry in `references.bib` citing
    it, beside the terms a copy of its data keeps.
    """

    kind: Kind
    """
    The kind of source the Credits widget sets it under.
    """

    name: str
    """
    The source, as a credits file's heading names it.
    """

    producer: str
    """
    Who produced the data and who distributes them, as the source names them.
    """

    provides: str
    """
    What the project reads from the source, as the README's line grouping
    the sources by it opens.
    """

    redistribution: str
    """
    Whether the source's terms permit redistribution, and on what condition.
    """

    short: str
    """
    The source, as the README's line names it.
    """

    acknowledgment: str | None = None
    """
    The acknowledgment the terms ask work using the data to carry, as they
    word it, or worded from what they ask acknowledged where they give no
    wording.
    """

    license: str | None = None
    """
    The identifier of the license in the declaration the data fall under,
    where a license covers them.
    """

    modified: str | None = None
    """
    Each modification the project makes to the data before a copy is shared,
    where the terms ask a share to state them.
    """

    quoted: tuple[str, ...] = ()
    """
    Each passage of the terms a copy shared onward keeps, quoted as the terms
    state it.
    """

    seal: Seal | None = None
    """
    The badge the data page credits the source with, where its license
    requires a visible credit.
    """

    terms: str | None = None
    """
    The address the source publishes its terms at, which stays `None` until
    those terms are established.
    """

    @property
    def established(self) -> bool:
        """
        Tells whether the source's terms are known.
        """
        return self.terms is not None

    @property
    def linked(self) -> str:
        """
        Writes the source's short name, as a link to its terms where it
        has them.
        """
        return f"[{self.short}]({self.terms})" if self.established else self.short

    def credit(self, entry: Cited, key: str) -> dict[str, object]:
        """
        Writes the source's entry in the Credits widget, under `key` and
        its kind, by its short name beside the year of `entry`, with the
        citation `entry` writes, its acknowledgment, and its producer.
        """
        return {
            "acknowledgment" : self.acknowledgment,
            "citation"       : entry.reference,
            "key"            : key,
            "kind"           : self.kind,
            "producer"       : self.producer,
            "short"          : self.short,
            "year"           : entry.year
        }

    def credited(self, key: str) -> str:
        """
        Writes the source's item on the data page, its name beside the
        footnote marker citing the entry `key`, above who produced the
        data, the acknowledgment in italics where the terms ask one, each
        modification where the terms ask them stated, and the terms' address
        beside each passage they quote.
        """
        located = (
            f"The terms at <{self.terms}> read, in part, "
            + " ".join(f'*"{passage}"*' for passage in self.quoted)
            if self.quoted
            else f"The terms are at <{self.terms}>."
        )
        return " ".join(
            [
                f"- **{self.name}**[^{key}]. {self.producer}",
                *(f"*{each}*" for each in filter(None, [self.acknowledgment])),
                *filter(None, [self.modified]),
                *([located] if self.established else [])
            ]
        )

    def notice(self, reference: str) -> list[str]:
        """
        Lists the paragraphs a copy of the data keeps, meaning who produced
        them, the citation `reference` holds, the acknowledgment where the
        terms ask one, each modification where the terms ask them stated,
        and the terms' address above each passage they quote.
        """
        located = (
            f"The terms at <{self.terms}> read, in part:"
            if self.quoted
            else f"The terms are at <{self.terms}>."
        )
        return [
            self.producer, reference,
            *filter(None, [self.acknowledgment, self.modified]),
            *([located] if self.established else []),
            *(f"> {passage}" for passage in self.quoted)
        ]

    @model_validator(mode="after")
    def quotes_its_change(self) -> Self:
        """
        Holds what a seal says changed to a passage the source's
        acknowledgment or its modifications state word for word.

        Raises:
            ValueError: Where neither holds it.
        """
        stated = [self.acknowledgment or "", self.modified or ""]
        if self.seal and not any(self.seal.changed in each for each in stated):
            raise ValueError(
                f"{self.name}'s seal quotes a change its notice never states"
            )

        return self

    def sealed(
        self,
        address : str | None,
        entry   : Dataset,
        key     : str
    ) -> dict[str, object]:
        """
        Writes the source's badge under `key`, its rim reading the producers
        and year of `entry` over the license, and its record linking the
        data's title to the seal's DOI, the entry's, or its address, and
        the license to `address` or the terms, beside the term requiring the
        credit and what changed.

        Raises:
            ValueError: Where the source takes no seal.
        """
        if self.seal is None:
            raise ValueError(f"{self.name} takes no seal")

        doi = self.seal.doi or entry.doi

        return {
            "changed"   : self.seal.changed,
            "creators"  : Check.serial(entry.names),
            "doi"       : doi,
            "key"       : key,
            "license"   : self.seal.license,
            "link"      : f"https://doi.org/{doi}" if doi else entry.url,
            "over"      : entry.authors,
            "publisher" : self.seal.publisher or entry.publisher or entry.authors,
            "short"     : self.short,
            "term"      : self.seal.term,
            "terms"     : address or self.terms,
            "title"     : entry.title,
            "under"     : self.seal.under,
            "version"   : self.seal.version,
            "year"      : entry.year
        }


class License(Covering):
    """
    One license, under its SPDX identifier in the declaration, beside what
    it asks of a copy and what it permits. Its terms sit in `text`, at
    `address`, or in both.
    """

    asks: str
    """
    What the license asks of a copy.
    """

    name: str
    """
    The license's full name.
    """

    redistribution: str
    """
    Whether the license permits redistribution, and on what condition.
    """

    scope: str
    """
    What the license covers, as a reader names it.
    """

    address: str | None = None
    """
    Where the license is published, where its terms accept an address.
    """

    families: tuple[Family, ...] = ()
    """
    Each font family under the license.
    """

    holders: tuple[Holder, ...] = ()
    """
    Each set of packages the site's bundle carries, or of files the
    repository copies, under the license.
    """

    offer: str | None = None
    """
    The sentence a page drawing from data under the license sets, offering a
    free copy or the command making it, where the terms ask one.
    """

    text: tuple[str, ...] = ()
    """
    The pattern of each file holding the license's full text.
    """

    def identified(self, key: str) -> str:
        """
        Writes the license's identifier `key`, as a link to its address
        where it has one.
        """
        return f"[{key}]({self.address})" if self.address else key

    @model_validator(mode="after")
    def located(self) -> Self:
        """
        Holds the license to a text or an address.

        Raises:
            ValueError: Where it holds neither.
        """
        if not (self.text or self.address):
            raise ValueError(f"{self.name} holds neither a text nor an address")

        return self

    def notice(self, root: Path) -> list[str]:
        """
        Lists the paragraphs a copy under the license keeps, meaning what it
        covers beside what it asks, then its full text where its terms take
        no address, each font family's copyright line above one body, the
        license texts of the families differing only in those lines and the
        address they name, and last each package the license holds.
        """
        where   = f", <{self.address}>," if self.address else ""
        kept    = [f"The {self.name}{where} covers {self.scope}. {self.asks}"]
        holding = (
            ["\n".join(each.line for each in self.holders)] if self.holders else []
        )

        if self.address:
            return [*kept, *holding]

        text = min(root.glob(self.text[0])).read_text(encoding="utf-8")

        if not self.families:
            return [*kept, text.strip(), *holding]

        _, _, body = text.partition("\n")
        return [
            *kept,
            *(each.copyright for each in self.families),
            f"```text\n{body.strip()}\n```",
            *holding
        ]

    def opening(self, root: Path) -> list[str]:
        """
        Reads the line each of the license's texts below `root` opens on, in
        sorted order.
        """
        return sorted(
            path.read_text(encoding="utf-8").partition("\n")[0]
            for pattern in self.text
            for path in root.glob(pattern)
        )


class Licensing(BaseModel, extra="forbid", frozen=True):
    """
    Every license and every data source the package, the site, and the
    releases carry, as `licenses.toml` declares them.
    """

    bundled: ClassVar[tuple[str, ...]] = (
        "docs/.vitepress/lib", "docs/.vitepress/theme", "docs/assets",
        "docs/kit", "docs/pages", "docs/public"
    )
    """
    The folders the site's bundle ships a file of the repository's from.
    """

    file: ClassVar[Path] = Path("src/tidemark/site/citations/tables/licenses.toml")

    licenses : frozendict[str, License]
    root     : Path
    sources  : frozendict[str, DataSource]

    @property
    def attribution(self) -> str:
        """
        Writes the README's line naming each license, in the declaration's
        order, above a line for what the project reads, in the order the
        declaration first lists each, naming each source it reads that from.
        """
        provided = {
            each.provides: [
                other.linked
                for other in self.sources.values()
                if other.provides == each.provides
            ]
            for each in self.sources.values()
        }
        named = [each.identified(key) for key, each in self.licenses.items()]

        return "\n".join(
            [
                f"The licenses are {Check.serial(named)}.",
                "",
                *(
                    f"- {provides} come from {Check.serial(sources)}."
                    for provides, sources in provided.items()
                )
            ]
        )

    @property
    def code(self) -> str:
        """
        Names the license the code is under, the declaration's first.
        """
        return next(iter(self.licenses))

    @property
    def credits(self) -> str:
        """
        Writes the data page's list of every source, one item for each, in
        the order of their keys, as `DataSource.credited` writes it.
        """
        return "\n".join(
            source.credited(key) for key, source in sorted(self.sources.items())
        )

    @property
    def entries(self) -> list[Covering]:
        """
        Lists each entry a file or an asset can fall under, meaning every
        license and every source whose terms are established.
        """
        return [
            *self.licenses.values(),
            *(source for source in self.sources.values() if source.established)
        ]

    @property
    def families(self) -> dict[str, list[str]]:
        """
        Maps each font family a license lists to that license's identifier
        and the family's copyright line.
        """
        return {
            each.family: [key, each.copyright]
            for key, entry in self.licenses.items()
            for each in entry.families
        }

    @property
    def offered(self) -> str:
        """
        Writes the sentence a page drawing from data under a license sets,
        for each license whose terms ask one.
        """
        return " ".join(filter(None, (each.offer for each in self.licenses.values())))

    @property
    def packaged(self) -> dict[str, list[str]]:
        """
        Maps each package a license lists to that license's identifier
        and the copyright lines of its license text, which `bundled.json`
        records.
        """
        return {
            package: [key, *holder.copyrights]
            for key, entry in self.licenses.items()
            for holder in entry.holders
            if not holder.embedded
            for package in holder.packages
        }

    @property
    def packages(self) -> set[str]:
        """
        Names each package a license lists, whether or not its copyright
        lines sit in its license text.
        """
        return {
            package
            for entry in self.licenses.values()
            for holder in entry.holders
            for package in holder.packages
        }

    @property
    def seals(self) -> list[str]:
        """
        Lists the key of each source whose terms require its credit, which
        the Credits set out as a seal, in the order of their keys.
        """
        return sorted(key for key, source in self.sources.items() if source.seal)

    def credited(self, bibliography: Bibliography) -> dict[str, object]:
        """
        Writes what the Credits widget sets, each kind in its order, each
        sealed source's badge, as `DataSource.sealed` writes it, and every
        other source's entry, as `DataSource.credit` writes it, each in the
        order of their keys.
        """
        entries = bibliography.entries
        return {
            "kinds"   : list(get_args(Kind.__value__)),
            "seals"   : [
                self.sources[key].sealed(
                    self.licenses[license].address
                    if (license := self.sources[key].license) else None,
                    bibliography.datasets[key],
                    key
                )
                for key in self.seals
            ],
            "sources" : [
                source.credit(entries[key], key)
                for key, source in sorted(self.sources.items())
                if not source.seal
            ]
        }

    def expression(self, shipped: Collection[str]) -> str:
        """
        Writes the license expression the wheel declares, joining the
        identifier of each license covering a file in `shipped`, in the
        declaration's order.
        """
        return " AND ".join(self.wheel(shipped))

    def holding(self, asset: str) -> dict[str, DataSource]:
        """
        Picks out each source the declaration lists the release asset
        `asset` under, by key.
        """
        return {
            key: source
            for key, source in self.sources.items()
            if source.carries(asset)
        }

    def lacking(self, *, assets: Iterable[str], files: Iterable[str]) -> list[str]:
        """
        Names each of `files` and `assets` that falls under no entry.

        Returns:
            Each file, then each asset, in the order given.
        """
        entries = self.entries

        return [
            *(path for path in files if not any(e.covers(path) for e in entries)),
            *(name for name in assets if not any(e.carries(name) for e in entries))
        ]

    @model_validator(mode="after")
    def licensed(self) -> Self:
        """
        Holds each source's license to an entry of the declaration.

        Raises:
            ValueError: Where a source names a license the declaration
                        lacks.
        """
        for key, source in self.sources.items():
            if source.license and source.license not in self.licenses:
                raise ValueError(
                    f"{key} names {source.license}, which no license holds"
                )

        return self

    def notice(self, bibliography: Bibliography, cuts: Mapping[str, str]) -> str:
        """
        Writes the file a release carries beside its tars, holding the
        notice of every source whose terms are established and of every
        license, then a section for each tar `cuts` names, its heading the
        tar's name above how the fetch cut the files it holds.
        """
        return self.written(
            title    = "Notices for Every Source and License",
            sections = [
                *self.sections(
                    bibliography = bibliography,
                    licenses     = self.licenses.values(),
                    sources      = {
                        key: source
                        for key, source in self.sources.items()
                        if source.established
                    }
                ),
                *(f"## {asset}\n\n{cut}" for asset, cut in cuts.items())
            ]
        )

    def pointed(self, asset: str, bibliography: Bibliography, sources: str) -> str:
        """
        Writes the credits file of `asset` with its licenses' notices alone,
        below the sentence `sources` naming where each source's stands.
        """
        return self.written(
            title    = "Credits for the Site",
            sections = [
                sources,
                *self.sections(
                    bibliography = bibliography,
                    licenses     = [
                        each for each in self.licenses.values() if each.carries(asset)
                    ],
                    sources = {}
                )
            ]
        )

    @classmethod
    def read(cls, root: Path) -> Self:
        """
        Reads the declaration in the checkout at `root`, whose license texts
        sit below that same folder.
        """
        return cls.model_validate(
            {**loads((root / cls.file).read_text(encoding="utf-8")), "root": root}
        )

    def refused(self, asset: str) -> list[str]:
        """
        Names each source `asset` holds whose terms are not established.
        """
        return [
            source.name
            for source in self.holding(asset).values()
            if not source.established
        ]

    def sections(
        self,
        *,
        bibliography : Bibliography,
        licenses     : Iterable[License],
        sources      : Mapping[str, DataSource]
    ) -> list[str]:
        """
        Lists a section for each of `sources` and then each of `licenses`,
        each a heading above its notice, citing each source as its entry in
        `bibliography` gives it.
        """
        entries = bibliography.entries
        return [
            *(
                "\n\n".join(
                    [f"## {source.name}", *source.notice(entries[key].reference)]
                )
                for key, source in sources.items()
            ),
            *(
                "\n\n".join([f"## {each.name}", *each.notice(self.root)])
                for each in licenses
            )
        ]

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the declaration in the repository's checkout.
        """
        return cls.read(Store.repository())

    def texts(self, shipped: Collection[str]) -> list[str]:
        """
        Lists the pattern of each license text the wheel ships, for each
        license covering a file in `shipped`, in the declaration's order.
        """
        return [
            pattern
            for key in self.wheel(shipped)
            for pattern in self.licenses[key].text
        ]

    def wheel(self, shipped: Collection[str]) -> list[str]:
        """
        Names each license covering a file in `shipped`, in the
        declaration's order.
        """
        return [
            key
            for key, each in self.licenses.items()
            if any(each.covers(path) for path in shipped)
        ]

    @staticmethod
    def written(sections: Iterable[str], title: str) -> str:
        """
        Writes a Markdown file holding `sections` under `title`.
        """
        return "\n\n".join([f"# {title}", *sections]) + "\n"
