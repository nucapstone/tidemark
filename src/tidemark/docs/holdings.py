"""
Holds `Holdings`, each kind of data the project keeps beside the services
it is built from. `docs:render` writes them into the table the Data overview
opens on and the columns the tables join on beneath it, into the columns
of each table and the quality bands a column of one holds on the page
explaining each kind, into the services the records page sets out, and into
the file the site's drawings of a fresh clone, of the join columns, of the
codes a QARTOD column holds, and of the station catalog read.
"""

from functools         import cached_property
from itertools         import pairwise
from markdown_it       import MarkdownIt
from markdown_it.token import Token
from more_itertools    import map_reduce
from operator          import attrgetter
from pathlib           import Path
from pydantic          import AfterValidator, BaseModel
from re                import findall, sub
from typing            import Annotated, ClassVar, Literal, Self
from unicodedata       import normalize

from tidemark.citations.schemas  import Cited
from tidemark.credentials.logins import AvisoLogin, EarthdataLogin
from tidemark.docs.outputs       import Region, Table
from tidemark.docs.records       import Columns
from tidemark.docs.repository    import Tasks
from tidemark.gauges.catalog     import Catalog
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
from tidemark.gauges.schemas import (
    CoopsBenchmark,
    CoopsEntry,
    CoopsInventory,
    CoopsRoster,
    CoopsSheet,
    CoopsStation,
    CoopsStretch,
    ErddapCatalog,
    ErddapDataset,
    ErddapVariables,
    HohonuSensor,
    HohonuStation,
    Retrieved,
    UsgsLocation,
    UsgsLocations,
    UsgsPage,
    UsgsTimeSeries
)
from tidemark.gauges.series     import CoopsSeries
from tidemark.pipeline.config   import Level, Quality
from tidemark.pipeline.promises import Promises
from tidemark.pipeline.schemas  import DeclaredStep
from tidemark.storage.store     import Source, Store
from tidemark.swot.aviso        import AvisoPass
from tidemark.swot.frames       import PartSchema, PassSchema, SampleSchema, TrackSchema
from tidemark.swot.schedule     import Schedule
from tidemark.swot.schemas      import Granule, OpendapPass

type Side = Literal["gauge", "satellite"]


class Kept(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One table the project keeps, or one a step derives from what a fetch
    keeps.
    """

    model: type[TableSchema]
    """
    The schema the table is checked against.
    """

    codes: Annotated[list[QartodFlag], AfterValidator(sorted)] = []
    """
    The codes a QARTOD column of the table holds, sorted into the order of
    the codes, and none where the table carries no such column.
    """

    file: str | None = None
    """
    The file the table is kept in, as a path from the directory its kind of
    data sits in, where the table is one of several a kind of data keeps,
    each under a heading of its own.
    """

    flagged: ClassVar[str] = "flags"
    """
    The name of the region the table's codes sit in, which the site sets its
    scale of the codes over.
    """

    @property
    def bands(self) -> dict[str, str]:
        """
        Pairs each column of the table holding a quality band with the flag
        it is read from, and none where the table holds no such column.
        """
        return self.model.bands() if issubclass(self.model, PartSchema) else {}

    @property
    def coded(self) -> str:
        """
        Writes each code a QARTOD column of the table holds, in the order
        of the codes, beside the word the NERACOOS ERDDAP names it by and
        the manual's name and definition for it, between a line saying which
        columns hold the codes and the manual's citation.
        """
        return "\n\n".join(
            [
                "Each QARTOD column holds one of these codes on every reading of a "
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
                "The manual's name and definition for each code are quoted from Table "
                "2 of the [Manual for Real-Time Oceanographic Data Quality Control "
                "Flags](https://doi.org/10.25923/w8y6-d298), version 1.2, which the "
                "U.S. Integrated Ocean Observing System published in 2020."
            ]
        )

    @property
    def heading(self) -> str | None:
        """
        Names the file the table sits in as its section is headed, where the
        table is one of several a kind of data keeps.
        """
        return self.file and f"`{self.file}`"

    def flags(self, page: Path) -> list[Region]:
        """
        Builds the region of `page` setting out the codes a QARTOD column of
        the table holds, or none where the table carries no such column.
        """
        return (
            [Region(name=self.flagged, page=page, rendered=lambda: self.coded)]
            if self.codes
            else []
        )

    def indexed(self, heading: str, joins: list[str], page: str) -> dict[str, object]:
        """
        Sets out the table as the index of the tables reads it, meaning the
        heading its section opens on, as code where the heading names its
        file, the anchor of that section on `page`, what one row of it is,
        how many columns it holds, and each of `joins` it holds.
        """
        columns = self.model.columns()
        return {
            "anchor"  : anchored(heading),
            "code"    : bool(self.file),
            "columns" : len(columns),
            "keys"    : [join for join in joins if join in columns],
            "page"    : page,
            "row"     : self.model.row(),
            "schema"  : self.model.__name__,
            "title"   : heading
        }

    def region(self, joined: dict[str, str], name: str, page: Path) -> Region:
        """
        Builds the region of `page` named `name` that lists the table's
        columns, each column the tables join on holding what `joined` gives
        it.
        """
        return Region(name=name, page=page, rendered=lambda: self.section(joined))

    def section(self, joined: dict[str, str]) -> str:
        """
        Writes the table's columns, each column the tables join on holding
        what `joined` gives it. A table kept in a file of its own opens
        under that file as its heading, on the sentence its schema's
        docstring opens on.
        """
        headed = [
            f"{'#' * 3} {self.heading}",
            f"{DeclaredStep.summarized(self.model.__doc__)}."
        ] if self.heading else []
        return "\n\n".join([*headed, Columns(joined=joined, model=self.model).table])


class Publisher(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One service outside the project that publishes something a kind of data
    is built from, beside the records the package reads its answers through
    and the entry crediting it.
    """

    cited: tuple[str, ...]
    """
    The key of each entry in `docs/references.bib` citing what the service
    publishes, its own first and then that of each producer whose data it
    serves beside its own.
    """

    documented: str
    """
    Where the service documents what those records read, as the records
    page links it.
    """

    key: str
    """
    The service's short name, as the site's glossary spells it.
    """

    name: str
    """
    The service's name in the form it takes partway through a sentence.
    """

    records: list[type[Retrieved]]
    """
    Each record the package reads one of the service's answers through.
    """

    stamp: str
    """
    How the project reaches the service, as the stamp on its card reads.
    """

    account: str | None = None
    """
    The login a fetch from the service needs, where it needs one.
    """

    argument: str | None = None
    """
    The word a fetch of the data is given to read from the service, where
    the fetch reads from it only when given that word.
    """

    login: str | None = None
    """
    The task that saves that login.
    """

    source: str | None = None
    """
    The `source` the station table writes on each row the service supplies,
    where it supplies rows, whose gauge's series a fetch reads from the same
    service unless the row names a USGS monitoring location.
    """

    @property
    def credited(self) -> str:
        """
        Names the service partway through a sentence beside the footnote
        marker citing each entry `cited` names.
        """
        return self.name + Cited.marked(self.cited)

    @property
    def opening(self) -> str:
        """
        Names the service in the form it takes opening a sentence or a row
        of a table.
        """
        return self.name[:1].upper() + self.name[1:]

    @property
    def row(self) -> list[str]:
        """
        Writes the service's row of the records page's table of services,
        naming each record the package reads its answers through, linked to
        the record's section, beside where the service documents them.
        """
        return [
            self.opening,
            ", ".join(
                f"[`{record.__name__}`](#{anchored(record.__name__)})"
                for record in self.records
            ),
            self.documented
        ]

    @property
    def saving(self) -> str | None:
        """
        Writes the command that saves the login a fetch from the service
        needs, where it needs one.
        """
        return self.login and f"mise run {self.login}"


class Holding(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One kind of data the project keeps, meaning the side of the comparison
    it serves, what it is built from, where a clone keeps it, and the page
    that explains it and lists its columns.
    """

    built: list[str]
    """
    What the data is built from, each a service by its short name or
    another kind of data by its key.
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
    The kind of data's name, as the Data overview names it.
    """

    page: Path
    """
    The page that explains the data and lists the columns of each table it
    is kept as.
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

    cited: tuple[str, ...] = ()
    """
    The key of each entry in `docs/references.bib` citing the data the
    tables are computed from, where they are computed from another kind of
    data the project keeps.
    """

    derived: frozendict[str, Kept] = frozendict()
    """
    Each table a step derives from what a fetch keeps, under the name of
    the region of the data's page that lists its columns after `prefix`.
    """

    banded: ClassVar[str] = "bands"
    """
    The name of the region of the data's page setting out its quality
    bands.
    """

    prefix: ClassVar[str] = "tables-"
    """
    What the name of the region listing the columns of a table on the
    data's page opens on.
    """

    @property
    def address(self) -> str:
        """
        Writes the path of the page that explains the data beneath the
        site's pages, which is how the site names a page.
        """
        return self.page.relative_to("docs/pages").as_posix()

    @property
    def banding(self) -> str:
        """
        Writes each quality band a column of the data's tables holds, from
        good to bad, beside the values of the quality flag that fall in it.
        """
        return str(
            Table(
                headers = ["Band", "Flag Values"],
                rows    = [
                    [f"`{band}`", f"*{Table.cell(band.meaning)}*"]
                    for band in self.bands
                ]
            )
        )

    @property
    def bands(self) -> list[Quality]:
        """
        Lists the quality bands a column of the data's tables holds, from
        good to bad, and none where no table carries such a column.
        """
        return Quality.ranked() if any(kept.bands for kept in self.tables) else []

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
    def named(self) -> str:
        """
        Names the data in the form it takes partway through a sentence.
        """
        return self.name[0].lower() + self.name[1:]

    @cached_property
    def parsed(self) -> list[Token]:
        """
        Parses the page that explains the data into the tokens markdown-it
        reads it as.
        """
        return MarkdownIt().parse(self.page.read_text(encoding="utf-8"))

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
        return next(
            inline.content
            for opening, inline in pairwise(self.parsed)
            if opening.type == "heading_open" and opening.tag == "h1"
        )

    def fetch(self, argument: str | None = None) -> str:
        """
        Writes the command that fetches the data, given `argument` where the
        fetch takes one.
        """
        return f"{self.command} {argument}" if argument else self.command

    def headed(self, name: str) -> str:
        """
        Reads the words of the last heading above the comment opening the
        region of the page named `name`.
        """
        opens = next(
            index
            for index, token in enumerate(self.parsed)
            if token.content.strip() == Region.marker(name)
        )
        return [
            inline.content
            for opening, inline in pairwise(self.parsed[:opens])
            if opening.type == "heading_open"
        ][-1]

    def indexed(self, joins: list[str]) -> list[dict[str, object]]:
        """
        Sets out every table the data is kept as and every table a step
        derives from it as the index of the tables reads each, each named by
        its file where it is kept in one, and otherwise by the heading its
        region sits beneath, beside each of `joins` it holds.
        """
        return [
            kept.indexed(
                heading = kept.file or self.headed(f"{self.prefix}{name}"),
                joins   = joins,
                page    = self.address
            )
            for name, kept in [
                *((self.key, kept) for kept in self.tables),
                *self.derived.items()
            ]
        ]

    def regions(self, joined: dict[str, str]) -> list[Region]:
        """
        Builds the regions of the page that explains the data, meaning the
        columns of every table it is kept as, the codes a QARTOD column of
        one of them holds, the quality bands a column of them holds, and the
        columns of each table a step derives from it, each column the tables
        join on holding what `joined` gives it.
        """
        return [
            Region(
                name     = f"{self.prefix}{self.key}",
                page     = self.page,
                rendered = lambda: self.sections(joined)
            ),
            *(*kept.flags(self.page) for kept in self.tables),
            *(
                [Region(
                    name     = self.banded,
                    page     = self.page,
                    rendered = lambda: self.banding
                )]
                if self.bands
                else []
            ),
            *(
                kept.region(joined, f"{self.prefix}{name}", self.page)
                for name, kept in self.derived.items()
            )
        ]

    def sections(self, joined: dict[str, str]) -> str:
        """
        Writes the columns of every table the data is kept as, each column
        the tables join on holding what `joined` gives it.
        """
        return "\n\n".join(kept.section(joined) for kept in self.tables)


class Holdings(BaseModel, extra="forbid", frozen=True):
    """
    Every kind of data the project keeps, in the order a reader meets them,
    beside each service one of them is built from.
    """

    holdings   : list[Holding]
    publishers : list[Publisher]

    overview: Path = Path("docs/pages/data/index.md")

    shared: ClassVar[str] = "The Shared Key"
    """
    The heading of the overview's section setting out the columns the
    tables join on.
    """

    @property
    def document(self) -> dict[str, object]:
        """
        Gathers what the site's drawings read, meaning each kind of data
        with the commands a reader runs for it and each table it is kept
        as, named by its schema beside its columns and the codes a QARTOD
        column of it holds, each service one of them is built from with
        the commands that read it, and the columns the tables join on, each
        beside what it holds.
        """
        return {
            "holdings": [
                {
                    "built"  : holding.built,
                    "held"   : self.held(holding, commanded=False),
                    "holds"  : holding.holds,
                    "key"    : holding.key,
                    "name"   : holding.name,
                    "named"  : holding.named,
                    "page"   : holding.address,
                    "place"  : holding.directory,
                    "runs"   : self.runs(holding),
                    "ships"  : holding.ships,
                    "side"   : holding.side,
                    "title"  : holding.title,
                    "tables" : [
                        {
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
                            "schema"  : kept.model.__name__
                        }
                        for kept in holding.tables
                    ]
                }
                for holding in self.holdings
            ],

            "joins": self.joins,

            "tables": [
                *holding.indexed([join["name"] for join in self.joins])
                for holding in self.holdings
            ],

            "publishers": [
                publisher.model_dump(
                    exclude_none = True,
                    include      = {"key", "name", "source", "stamp"}
                )
                | {"runs": self.reads(publisher)}
                for publisher in self.publishers
            ]
        }

    @property
    def joins(self) -> list[dict[str, str]]:
        """
        Lists the columns the tables join on, the gauge's key first, each
        beside what it holds wherever it joins one table to another.
        """
        return [
            {"holds": catalog_key().description, "name": KEY},
            *Columns(model=PassSchema).listed
        ]

    @property
    def keys(self) -> str:
        """
        Writes one row per column the tables join on, beside what it holds.
        """
        return str(
            Table(
                headers = ["Column", "Holds"],
                rows    = [
                    [f"`{join['name']}`", f"*{Table.cell(join['holds'])}*"]
                    for join in self.joins
                ]
            )
        )

    @property
    def names(self) -> dict[str, str]:
        """
        Names each service and each kind of data in the form it takes
        partway through a sentence, under the key it is filed by, a kind of
        data a clone fetches named as what a fetch keeps.
        """
        return {publisher.key: publisher.name for publisher in self.publishers} | {
            holding.key: f"{holding.named} a fetch keeps"
            for holding in self.holdings
        }

    @property
    def services(self) -> str:
        """
        Writes one row per service a kind of data is built from, naming each
        record the package reads its answers through, linked to the record's
        section of the records page, beside where the service documents what
        those records read.
        """
        return str(
            Table(
                headers = ["Service", "Records", "Documented At"],
                rows    = [publisher.row for publisher in self.publishers]
            )
        )

    @property
    def table(self) -> str:
        """
        Writes one row per kind of data, linking the page that explains it,
        beside the side it serves and how a clone comes to hold it.
        """
        return str(
            Table(
                headers = ["Data", "Side", "How a Clone Holds It"],
                rows    = [self.row(holding) for holding in self.holdings]
            )
        )

    def computed(self, holding: Holding) -> bool:
        """
        Tells whether `holding` is computed from another kind of data the
        project keeps, rather than built from the services that publish it.
        """
        return any(other.key in holding.built for other in self.holdings)

    def fetched(
        self,
        argument  : str | None,
        commanded : bool,
        holding   : Holding,
        served    : list[Publisher]
    ) -> str:
        """
        Says which of the services `holding` is built from its fetch reads
        when given `argument`, beside the command and each login that fetch
        needs where the sentence is `commanded` to name them.
        """
        return "".join(
            [
                "from "
                + Promises.listed([self.naming(commanded)[one.key] for one in served]),
                f" by {self.ran(holding.fetch(argument), holding.task)}"
                if commanded
                else "",
                *(
                    f", with {one.account}"
                    + (
                        f", which {self.ran(one.saving, one.login)} saves"
                        if commanded
                        else ""
                    )
                    for one in served
                    if one.saving
                )
            ]
        )

    def held(self, holding: Holding, commanded: bool = True) -> str:
        """
        Says how a clone comes to hold `holding`, naming the directory it
        sits in and what it is built from, beside the command that rebuilds
        data the package ships and the check that compares it with a
        rebuild, or each fetch that writes the rest beside the services it
        reads from and each login it needs, each command linked to the group
        of the tasks page listing it.

        Args:
            holding   : The kind of data the sentence is about.
            commanded : Whether the sentence names the command behind the
                        rebuild, the check, the fetch, and the login, which
                        a sentence set above those commands leaves out.
        """
        place = f"`{holding.directory}`"
        if holding.ships:
            named = self.naming(commanded)
            built = Promises.listed([named[key] for key in holding.built])
            check = self.ran(holding.check, holding.task) if commanded else "its check"
            rebuilt = (
                f", rebuilt by {self.ran(holding.command, holding.task)},"
                if commanded
                else ","
            )
            if self.computed(holding):
                cited = Cited.marked(holding.cited) if commanded else ""
                return (
                    f"Ships with the clone in {place} as tables computed from {built}"
                    f"{cited}{rebuilt} and {check} compares them with a rebuild"
                )
            return (
                f"Ships with the clone in {place}{rebuilt} and {check} compares it "
                f"with {built}"
            )
        return f"Fetched into {place} " + ", and ".join(
            self.fetched(argument, commanded, holding, served)
            for argument, served in self.served(holding).items()
        )

    def joined(self, page: Path) -> dict[str, str]:
        """
        Points each column the tables join on at the overview's section
        setting them out, through a link written from `page`.
        """
        link = self.overview.relative_to(page.parent, walk_up=True).as_posix()
        said = f"A [shared key]({link}#{anchored(self.shared)}) the tables join on"
        return {join["name"]: said for join in self.joins}

    def linked(self, page: Path) -> str:
        """
        Writes the link the Data overview takes to `page`, relative to the
        overview itself.
        """
        return page.relative_to(self.overview.parent, walk_up=True).as_posix()

    def naming(self, commanded: bool) -> dict[str, str]:
        """
        Names each service and each kind of data as `names` does, each
        service beside the footnote marker citing it where the sentence is
        `commanded` to name the commands, which a sentence set above them
        leaves out.
        """
        return self.names | (
            {publisher.key: publisher.credited for publisher in self.publishers}
            if commanded
            else {}
        )

    def ran(self, command: str, task: str) -> str:
        """
        Writes `command` as a link to the group of the tasks page listing
        `task`, relative to the Data overview.
        """
        tasks   = Tasks()
        section = anchored(tasks.heading(tasks.group_of(task)))
        return f"[`{command}`]({self.linked(tasks.page)}#{section})"

    def reading(
        self,
        argument : str | None,
        holding  : Holding,
        served   : list[Publisher]
    ) -> list[str]:
        """
        Lists the command saving each login a fetch of `holding` given
        `argument` needs from `served`, the services it reads, ahead of that
        fetch itself.
        """
        return [*filter(None, (one.saving for one in served)), holding.fetch(argument)]

    def reads(self, publisher: Publisher) -> list[str]:
        """
        Lists the commands a reader runs that read `publisher`, which are
        the login it needs and the fetch given the word that reads from it,
        for the first kind of data fetched from it, or else the commands of
        the first kind of data the package builds from it.
        """
        first = min(
            (holding for holding in self.holdings if publisher.key in holding.built),
            key = attrgetter("ships")
        )
        if first.ships:
            return self.runs(first)
        return self.reading(publisher.argument, first, [publisher])

    def regions(self) -> list[Region]:
        """
        Builds the regions the Data overview opens on, the kinds of data and
        the columns the tables join on, then the regions of each page that
        explains a kind of data.
        """
        return [
            Region(name="holdings", page=self.overview, rendered=lambda: self.table),
            Region(name="joins", page=self.overview, rendered=lambda: self.keys),
            *(*holding.regions(self.joined(holding.page)) for holding in self.holdings)
        ]

    def row(self, holding: Holding) -> list[str]:
        """
        Writes the overview's row for `holding`, linking the page that
        explains it.
        """
        return [
            f"[{holding.name}]({self.linked(holding.page)})",
            holding.side.capitalize(),
            f"*{self.held(holding)}*"
        ]

    def runs(self, holding: Holding) -> list[str]:
        """
        Lists the commands a reader runs for `holding`, which are the check
        of data the package ships, or for each word its fetch is given, each
        login that fetch needs once before the fetch itself.
        """
        if holding.ships:
            return [holding.check]
        return [
            *self.reading(argument, holding, served)
            for argument, served in self.served(holding).items()
        ]

    def served(self, holding: Holding) -> dict[str | None, list[Publisher]]:
        """
        Gathers each service `holding` is built from under the word its
        fetch is given to read from that service, `None` where the fetch
        reads from it unless given another.
        """
        return map_reduce(
            (one for one in self.publishers if one.key in holding.built),
            attrgetter("argument")
        )

    @classmethod
    def shipped(cls) -> Self:
        """
        Declares every kind of data the project keeps, the gauge's side
        first, and each service one of them is built from, each gauge's
        series read from the service that supplied its row of the station
        table, or from the USGS Water Data API where the row names a USGS
        monitoring location, as `Catalog.series` reads it.
        """
        scheduled = [
            Kept(file=Schedule.destination(table).name, model=schema)
            for table, schema in Schedule.schemas().items()
        ]
        publishers = [
            Publisher(
                cited      = ("gmri2026",),
                documented = (
                    "The [ERDDAP documentation](https://data.neracoos.org/erddap/"
                    "information.html) on its `allDatasets` table and its `info` "
                    "responses"
                ),
                key     = "ERDDAP",
                name    = "the NERACOOS ERDDAP",
                records = [ErddapCatalog, ErddapDataset, ErddapVariables],
                source  = NERACOOS,
                stamp   = "Public ERDDAP"
            ),
            Publisher(
                cited      = ("coops2026",),
                documented = (
                    "The [CO-OPS Metadata API](https://api.tidesandcurrents.noaa.gov/"
                    "mdapi/prod/), the [bench mark sheets](https://tidesandcurrents."
                    "noaa.gov/benchmarks.html) CO-OPS publishes for each station, "
                    "which `CoopsSheet` reads, and the [CO-OPS web services](https://"
                    "opendap.co-ops.nos.noaa.gov/axis/) listing the Water Level/Met "
                    "Data Inventory the last two read"
                ),
                key     = "CO-OPS",
                name    = "NOAA CO-OPS",
                records = [
                    CoopsRoster, CoopsEntry, CoopsStation, CoopsBenchmark,
                    CoopsSheet, CoopsInventory, CoopsStretch
                ],
                source = COOPS,
                stamp  = "Public API"
            ),
            Publisher(
                cited      = ("hohonu2026",),
                documented = (
                    "No published interface, since the record reads the data a "
                    "station's [dashboard page](https://dashboard.hohonu.io/) embeds"
                ),
                key     = "Hohonu",
                name    = "the Hohonu dashboard",
                records = [HohonuStation, HohonuSensor],
                stamp   = "Public dashboard"
            ),
            Publisher(
                cited      = ("usgs1994",),
                documented = (
                    "The [USGS Water Data OGC API](https://api.waterdata.usgs.gov/"
                    "docs/ogcapi/) on its `monitoring-locations`, "
                    "`time-series-metadata`, and `continuous` collections"
                ),
                key     = "USGS",
                name    = "the USGS Water Data API",
                records = [UsgsLocations, UsgsLocation, UsgsTimeSeries, UsgsPage],
                stamp   = "Public API"
            ),
            Publisher(
                account    = "a free NASA Earthdata login",
                cited      = ("swot2025",),
                documented = (
                    "The [CMR Search API](https://cmr.earthdata.nasa.gov/search/site/"
                    "docs/search/api.html) on the UMM record NASA Earthdata's search "
                    "returns for each granule, and the [DAP4 specification]"
                    "(https://opendap.github.io/dap4-specification/DAP4.html) on the "
                    "metadata response PO.DAAC's OPeNDAP service answers for each pass"
                ),
                key     = "PO.DAAC",
                login   = EarthdataLogin.task,
                name    = "PO.DAAC",
                records = [Granule, OpendapPass],
                stamp   = "Free account"
            ),
            Publisher(
                account    = "a free AVISO+ login",
                argument   = Level.L3,
                cited      = ("aviso2024",),
                documented = (
                    "The THREDDS [Client Catalog Primer](https://docs.unidata.ucar.edu/"
                    "tds/current/userguide/basic_client_catalog.html) on the `urlPath` "
                    "of each `dataset` AVISO's THREDDS catalog lists, and the [DUACS "
                    "Level 3 handbook](https://www.aviso.altimetry.fr/fileadmin/"
                    "documents/data/tools/handbook_duacs_SWOT_L3.pdf) on the name each "
                    "file takes (§3.3)"
                ),
                key     = "AVISO",
                login   = AvisoLogin.task,
                name    = "AVISO",
                records = [AvisoPass],
                stamp   = "Free account"
            )
        ]
        return cls(
            holdings = [
                Holding(
                    built = ["ERDDAP", "CO-OPS", "Hohonu", "USGS"],
                    holds = (
                        "Where each gauge sits, who runs it, and what measures the "
                        "water there"
                    ),
                    key    = "catalog",
                    name   = "The station catalog",
                    page   = Path("docs/pages/data/stations.md"),
                    place  = Catalog.destination().parent,
                    side   = "gauge",
                    tables = [Kept(model=StationSchema)],
                    task   = "data:catalog"
                ),
                Holding(
                    built = [
                        *(one.key for one in publishers if one.source),
                        "USGS"
                    ],
                    holds = (
                        "Every water level a gauge has published, with its quality "
                        "flags"
                    ),
                    key    = "series",
                    name   = "Each gauge's series",
                    page   = Path("docs/pages/data/series.md"),
                    place  = Store().directory(Source.GAUGES),
                    side   = "gauge",
                    tables = [
                        Kept(codes=list(QartodFlag), model=SeriesSchema),
                        Kept(file=CoopsSeries.means_name, model=MeansSchema)
                    ],
                    task = "data:fetch:gauges"
                ),
                Holding(
                    built = ["PO.DAAC", "AVISO"],
                    holds = (
                        "The sea surface heights of every SWOT pass within reach of a "
                        "gauge"
                    ),
                    key     = "passes",
                    name    = "The SWOT passes",
                    page    = Path("docs/pages/data/swot.md"),
                    place   = Store().directory(Source.SWOT),
                    derived = {"tracks": Kept(model=TrackSchema)},
                    side    = "satellite",
                    tables  = [Kept(model=SampleSchema)],
                    task    = "data:fetch:swot"
                ),
                Holding(
                    built = ["passes"],
                    cited = ("swot2025",),
                    holds = (
                        "Which passes cover each gauge, when, and how far across the "
                        "swath"
                    ),
                    key    = "schedule",
                    name   = "The pass schedule",
                    page   = Path("docs/pages/methods/schedule.md"),
                    place  = Schedule.folder(),
                    side   = "satellite",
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
