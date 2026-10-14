"""
Holds `Holdings`, each kind of data the project keeps beside the services
it is built from. `docs:render` writes them into the table the Data Sources
overview opens on, into one section of the data tables page for each kind,
and into the file the site's drawings of a fresh clone, of the tables, of
the codes a QARTOD column holds, and of the station catalog read.
"""

from functools   import cached_property
from itertools   import pairwise
from markdown_it import MarkdownIt
from pathlib     import Path
from pydantic    import AfterValidator, BaseModel
from re          import findall, sub
from typing      import Annotated, ClassVar, Literal, Self
from unicodedata import normalize

from tidemark.docs.outputs   import Region, Table
from tidemark.docs.records   import Columns
from tidemark.gauges.catalog import Catalog
from tidemark.gauges.frames     import (
    COOPS,
    KEY,
    MeansSchema,
    NERACOOS,
    QartodFlag,
    SeriesSchema,
    StationSchema,
    TableSchema,
    catalog_key
)
from tidemark.gauges.series     import CoopsSeries
from tidemark.pipeline.promises import Promises
from tidemark.pipeline.schemas  import DeclaredStep
from tidemark.storage.store     import Source, Store
from tidemark.swot.frames       import Half, PassSchema, SampleSchema
from tidemark.swot.schedule     import Schedule

type Side = Literal["gauge", "satellite"]


class Kept(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One table the project keeps, beside what one of its rows stands for.
    """

    model: type[TableSchema]
    """
    The schema the table is checked against.
    """

    row: str
    """
    What one row of the table stands for, as the index of the data tables
    names it.
    """

    codes: Annotated[list[QartodFlag], AfterValidator(sorted)] = []
    """
    The codes a QARTOD column of the table holds, sorted into the order of
    the codes, and none where the table carries no such column.
    """

    file: str | None = None
    """
    The file the table is kept in, where the table is one of several a kind
    of data keeps, each under a heading of its own.
    """

    flagged: ClassVar[str] = "flags"
    """
    The name of the region the table's codes sit in, which the data tables
    page sets its scale of the codes over.
    """

    @property
    def coded(self) -> list[str]:
        """
        Writes the region setting out each code a QARTOD column of the
        table holds, in the order of the codes, beside the word the NERACOOS
        ERDDAP names it by and the manual's name and definition for it,
        between a line saying which columns hold the codes and the manual's
        citation, or nothing where the table holds no codes.
        """
        return [
            Region.marker(self.flagged),
            "Each QARTOD column above holds one of these codes on every reading of a "
            "gauge whose dataset publishes it.",
            str(
                Table(
                    headers = [
                        "Code", "Meaning", "Manual's Name", "Manual's Definition"
                    ],
                    rows = [
                        [
                            str(flag.value),
                            f"*{flag.meaning}*",
                            flag.manual,
                            f'*"{flag.says}"*'
                        ]
                        for flag in self.codes
                    ]
                )
            ),
            "The manual's name and definition for each code are quoted from Table 2 "
            "of the [Manual for Real-Time Oceanographic Data Quality Control "
            "Flags](https://doi.org/10.25923/w8y6-d298), version 1.2, which the U.S. "
            "Integrated Ocean Observing System published in 2020.",
            Region.marker(self.flagged, closing=True)
        ] if self.codes else []

    @property
    def heading(self) -> str | None:
        """
        Names the file the table sits in as its section is headed, where the
        table is one of several a kind of data keeps.
        """
        return self.file and f"`{self.file}`"

    @property
    def section(self) -> str:
        """
        Writes the table's columns, then the region of the codes a QARTOD
        column holds, where the table carries such columns. A table kept
        in a file of its own opens under that file as its heading, on the
        sentence its schema's docstring opens on.
        """
        headed = [
            f"{'#' * 3} {self.heading}",
            f"{DeclaredStep.summarized(self.model.__doc__)}."
        ] if self.heading else []
        return "\n\n".join([*headed, Columns(model=self.model).table, *self.coded])


class Publisher(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One service outside the project that publishes something a kind of data
    is built from.
    """

    key: str
    """
    The service's short name, as the site's glossary spells it.
    """

    name: str
    """
    The service's name in the form it takes partway through a sentence.
    """

    stamp: str
    """
    How the project reaches the service, as the stamp on its card reads.
    """

    account: str | None = None
    """
    The login a fetch from the service needs, where it needs one.
    """

    login: str | None = None
    """
    The task that saves that login.
    """

    source: str | None = None
    """
    The `source` the station table writes on each row the service supplies,
    where it supplies rows, whose gauge's series a fetch reads from the same
    service.
    """


class Holding(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One kind of data the project keeps, meaning the side of the comparison
    it serves, what it is built from, where a clone keeps it, and the pages
    that explain it and list its columns.
    """

    built: list[str]
    """
    What the data is built from, each a service by its short name or
    another kind of data by its key.
    """

    heading: str
    """
    The heading of the section of the data tables page that lists its
    columns.
    """

    holds: str
    """
    What the data holds.
    """

    key: str
    """
    The name the site files the kind of data under.
    """

    name: str
    """
    The kind of data's name, as the Data Sources overview names it.
    """

    page: Path
    """
    The page that explains the data.
    """

    place: Path
    """
    The directory a clone keeps the data in.
    """

    side: Side
    """
    The side of the comparison the data serves.
    """

    tables: list[Kept]
    """
    Each table the data is kept as.
    """

    task: str
    """
    The task that fetches or builds the data.
    """

    @property
    def anchor(self) -> str:
        """
        Names the section of the data tables page that lists the data's
        columns by the anchor the site gives its heading.
        """
        return anchored(self.heading)

    @property
    def check(self) -> str:
        """
        Writes the command that compares data the package ships with what a
        rebuild would write, without writing anything.
        """
        return f"{self.command} -- --check"

    @property
    def command(self) -> str:
        """
        Writes the command that fetches or builds the data.
        """
        return f"mise run {self.task}"

    @property
    def directory(self) -> str:
        """
        Writes the directory a clone keeps the data in, closed by a slash.
        """
        return f"{self.place.relative_to(Store.repository()).as_posix()}/"

    @property
    def headed(self) -> list[tuple[str, Kept]]:
        """
        Pairs each table the data is kept as with the heading its section
        takes, which is the file the table sits in where the data keeps
        several, and the data's own heading otherwise.
        """
        return [(kept.heading or self.heading, kept) for kept in self.tables]

    @property
    def named(self) -> str:
        """
        Names the data in the form it takes partway through a sentence.
        """
        return self.name[0].lower() + self.name[1:]

    @property
    def ships(self) -> bool:
        """
        Tells whether the package ships the data, rather than a fetch
        writing it under `data/`.
        """
        return not self.place.is_relative_to(Store().root)

    @cached_property
    def title(self) -> str:
        """
        Reads the title of the page that explains the data, which is the
        words of the page's first-level heading.
        """
        tokens = MarkdownIt().parse(self.page.read_text(encoding="utf-8"))
        return next(
            inline.content
            for opening, inline in pairwise(tokens)
            if opening.type == "heading_open" and opening.tag == "h1"
        )

    def sections(self) -> str:
        """
        Writes the columns of every table the data is kept as, for the
        section of the data tables page that lists them.
        """
        return "\n\n".join(kept.section for kept in self.tables)


class Holdings(BaseModel, extra="forbid", frozen=True):
    """
    Every kind of data the project keeps, in the order a reader meets them,
    beside each service one of them is built from.
    """

    prefix: ClassVar[str] = "tables-"
    """
    What the name of each region the data tables page carries opens with.
    """

    holdings   : list[Holding]
    publishers : list[Publisher]

    overview : Path = Path("docs/pages/sources/index.md")
    page     : Path = Path("docs/pages/reference/tables.md")

    @property
    def document(self) -> dict[str, object]:
        """
        Gathers what the site's drawings read, meaning each kind of data
        with the commands a reader runs for it and each table it is kept as,
        named by its schema beside its columns and the codes a QARTOD column
        of it holds, each service one of them is built from, and the columns
        the tables join on, each beside what it holds.
        """
        return {
            "holdings": [
                {
                    "built"   : holding.built,
                    "heading" : holding.heading,
                    "held"    : self.held(holding, commanded=False),
                    "holds"   : holding.holds,
                    "key"     : holding.key,
                    "name"    : holding.name,
                    "page"    : holding.page.relative_to("docs/pages").as_posix(),
                    "named"   : holding.named,
                    "place"   : holding.directory,
                    "runs"    : self.runs(holding),
                    "ships"   : holding.ships,
                    "side"    : holding.side,
                    "title"   : holding.title,
                    "tables"  : [
                        {
                            "anchor"  : anchored(heading),
                            "codes"   : [
                                {
                                    "code"    : flag.value,
                                    "grading" : flag.grading,
                                    "manual"  : flag.manual,
                                    "meaning" : flag.meaning,
                                    "says"    : flag.says
                                }
                                for flag in kept.codes
                            ],
                            "columns" : Columns(model=kept.model).listed,
                            "heading" : heading,
                            "row"     : kept.row,
                            "schema"  : kept.model.__name__
                        }
                        for heading, kept in holding.headed
                    ]
                }
                for holding in self.holdings
            ],

            "joins": [
                {"holds": catalog_key().description, "name": KEY},
                *Columns(model=PassSchema).listed
            ],

            "publishers": [
                publisher.model_dump(
                    exclude_none = True,
                    include      = {"key", "name", "source", "stamp"}
                )
                for publisher in self.publishers
            ]
        }

    @property
    def names(self) -> dict[str, str]:
        """
        Names each service and each kind of data in the form it takes
        partway through a sentence, under the key it is filed by, a kind of
        data a clone fetches named as what the clone has fetched.
        """
        return {publisher.key: publisher.name for publisher in self.publishers} | {
            holding.key: f"{holding.named} the clone has fetched"
            for holding in self.holdings
        }

    @property
    def table(self) -> str:
        """
        Writes one row per kind of data, linking the page that explains it
        and the section that lists its columns, beside the side it serves
        and how a clone comes to hold it.
        """
        return str(
            Table(
                headers = ["Data", "Side", "How a Clone Holds It", "Columns"],
                rows    = [self.row(holding) for holding in self.holdings]
            )
        )

    def held(self, holding: Holding, commanded: bool = True) -> str:
        """
        Says how a clone comes to hold `holding`, naming the directory it
        sits in and what it is built from, beside the command that rebuilds
        data the package ships and the check that compares it with a
        rebuild, or the fetch that writes the rest and the login it needs.

        Args:
            holding   : The kind of data the sentence is about.
            commanded : Whether the sentence names the command behind the
                        rebuild, the check, the fetch, and the login, which
                        a sentence set above those commands leaves out.
        """
        built = Promises.listed([self.names[key] for key in holding.built])
        place = f"`{holding.directory}`"
        if holding.ships:
            check   = f"`{holding.check}`" if commanded else "its check"
            rebuilt = f", rebuilt by `{holding.command}`," if commanded else ","
            return (
                f"Ships with the clone in {place}{rebuilt} and {check} compares it "
                f"with {built}"
            )
        fetch  = f" by `{holding.command}`" if commanded else ""
        logins = [
            f", with {publisher.account}"
            + (f", which `mise run {publisher.login}` saves" if commanded else "")
            for publisher in self.logins(holding)
        ]
        return "".join([f"Fetched from {built} into {place}{fetch}", *logins])

    def linked(self, page: Path) -> str:
        """
        Writes the link the Data Sources overview takes to `page`, relative
        to the overview itself.
        """
        return page.relative_to(self.overview.parent, walk_up=True).as_posix()

    def logins(self, holding: Holding) -> list[Publisher]:
        """
        Lists each service `holding` is fetched from that needs a login.
        """
        return [
            publisher
            for publisher in self.publishers
            if publisher.key in holding.built and publisher.login
        ]

    def regions(self) -> list[Region]:
        """
        Builds the region the Data Sources overview opens on, then one
        region of the data tables page per kind of data, each holding the
        columns of every table that kind is kept as.
        """
        return [
            Region(name="holdings", page=self.overview, rendered=lambda: self.table),
            *Region.each(
                self.page,
                self.prefix,
                {holding.key: holding.sections for holding in self.holdings}
            )
        ]

    def row(self, holding: Holding) -> list[str]:
        """
        Writes the overview's row for `holding`, linking the page that
        explains it and the section of the data tables page that lists its
        columns.
        """
        return [
            f"[{holding.name}]({self.linked(holding.page)})",
            holding.side.capitalize(),
            f"*{self.held(holding)}*",
            f"[{holding.heading}]({self.linked(self.page)}#{holding.anchor})"
        ]

    def runs(self, holding: Holding) -> list[str]:
        """
        Lists the commands a reader runs for `holding`, which are the check
        of data the package ships, or each login a fetch needs once before
        the fetch itself.
        """
        if holding.ships:
            return [holding.check]
        return [
            *(f"mise run {publisher.login}" for publisher in self.logins(holding)),
            holding.command
        ]

    @classmethod
    def shipped(cls) -> Self:
        """
        Declares every kind of data the project keeps, the gauge's side
        first, and each service one of them is built from, each gauge's
        series read from the service that supplied its row of the station
        table, as `Catalog.series` reads it.
        """
        rows = {
            "counts"        : "A gauge, counting the passes that cover it",
            "cycles"        : "A cycle of the 21-day orbit",
            "distances"     :
                f"A gauge and a pass whose track runs within {Half.OUTER / 1000:g} km",
            "ground_tracks" : "A line of a pass's nadir track",
            "looks"         : "A cycle of a pass over a gauge"
        }
        scheduled = [
            Kept(file=Schedule.destination(table).name, model=schema, row=rows[table])
            for table, schema in Schedule.schemas().items()
        ]
        publishers = [
            Publisher(
                key    = "ERDDAP",
                name   = "the NERACOOS ERDDAP",
                source = NERACOOS,
                stamp  = "Public ERDDAP"
            ),
            Publisher(
                key    = "CO-OPS",
                name   = "NOAA CO-OPS",
                source = COOPS,
                stamp  = "Public API"
            ),
            Publisher(
                key   = "Hohonu",
                name  = "the Hohonu dashboard",
                stamp = "Public dashboard"
            ),
            Publisher(
                account = "a free NASA Earthdata login",
                key     = "PO.DAAC",
                login   = "data:login:earthdata",
                name    = "PO.DAAC",
                stamp   = "Free account"
            )
        ]
        return cls(
            holdings = [
                Holding(
                    built   = ["ERDDAP", "CO-OPS", "Hohonu"],
                    heading = "The Station Catalog",
                    holds   = (
                        "Where each gauge sits, who runs it, and what measures the "
                        "water there"
                    ),
                    key    = "catalog",
                    name   = "The station catalog",
                    page   = Path("docs/pages/sources/stations.md"),
                    place  = Catalog.destination().parent,
                    side   = "gauge",
                    tables = [Kept(model=StationSchema, row="A gauge")],
                    task   = "data:catalog"
                ),
                Holding(
                    built = [
                        publisher.key for publisher in publishers if publisher.source
                    ],
                    heading = "The Gauge Series",
                    holds   = (
                        "Every water level a gauge has published, with its quality "
                        "flags"
                    ),
                    key    = "series",
                    name   = "Each gauge's series",
                    page   = Path("docs/pages/sources/series.md"),
                    place  = Store().directory(Source.GAUGES),
                    side   = "gauge",
                    tables = [
                        Kept(
                            codes = list(QartodFlag),
                            model = SeriesSchema,
                            row   = "A reading at a gauge"
                        ),
                        Kept(
                            file  = CoopsSeries.means_name,
                            model = MeansSchema,
                            row   = "A month at a NOAA station"
                        )
                    ],
                    task = "data:fetch:gauges"
                ),
                Holding(
                    built   = ["PO.DAAC"],
                    heading = "The Samples",
                    holds   = (
                        "The sea surface heights of every SWOT pass within reach of a "
                        "gauge"
                    ),
                    key    = "samples",
                    name   = "The SWOT samples",
                    page   = Path("docs/pages/sources/swot.md"),
                    place  = Store().directory(Source.SWOT),
                    side   = "satellite",
                    tables = [Kept(
                        model = SampleSchema,
                        row   = "A SWOT sample within reach of a gauge"
                    )],
                    task = "data:fetch:swot"
                ),
                Holding(
                    built   = ["samples"],
                    heading = "The Pass Schedule",
                    holds   = (
                        "Which passes cover each gauge, when, and how far across the "
                        "swath"
                    ),
                    key   = "schedule",
                    name  = "The pass schedule",
                    page  = Path("docs/pages/methods/schedule.md"),
                    place = Schedule.destination(next(iter(Schedule.schemas()))).parent,
                    side  = "satellite",
                    tables = scheduled,
                    task   = "data:schedule"
                )
            ],
            publishers = publishers
        )


def anchored(heading: str) -> str:
    """
    Names the anchor the site gives a section headed `heading`, as VitePress
    slugs a heading, meaning its accents and control characters dropped,
    each run of its characters between its spaces and its punctuation joined
    by a hyphen, an underscore set ahead of a leading digit, and the whole
    in lower case.
    """
    bare = sub(r"[\u0300-\u036f\x00-\x1f]", "", normalize("NFKD", heading))
    return sub(
        r"^(\d)",
        r"_\1",
        "-".join(findall(r"[^\s~`!@#$%^&*()\-_+=[\]{}|\\;:\"'“”‘’<>,.?/]+", bare))
    ).lower()
