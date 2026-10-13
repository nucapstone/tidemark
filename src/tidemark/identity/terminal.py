"""
Draws what a `tidemark` command prints in the terminal through Rich, in the
styles `Terminal` names. `Screen` holds the two consoles a command prints
through and the moment it started, and draws the bar while a step runs,
whereas `Notice`, `Failure`, `Choices`, and `Closing` each print as lines
opening on the gutter every line shares, a status word right-aligned in nine
cells beside a one-cell slot for a mark, the word in the color its `Status`
names.
"""

from collections.abc import Iterable, Iterator
from contextlib      import contextmanager
from dataclasses     import dataclass, field
from datetime        import timedelta
from enum            import Enum, StrEnum, auto
from hamilton.plugins.h_rich import RichProgressBar
from importlib.metadata      import metadata
from itertools               import zip_longest
from math          import exp, pi, sin
from pathlib       import Path
from pydantic      import BaseModel
from rich          import box
from rich.color    import Color, blend_rgb
from rich.console  import Console, ConsoleOptions, Group, RenderResult, RenderableType
from rich.progress import Progress, ProgressColumn, Task, TextColumn, TimeElapsedColumn
from rich.style    import Style
from rich.table    import Column, Table
from rich.text     import Text
from time          import monotonic
from typing        import ClassVar, Self
from urllib.parse  import urlsplit

from tidemark.identity.schemas import Palette, Terminal


class Choices(BaseModel, extra="forbid", frozen=True):
    """
    The names a failure's remedy picks from, listed on one line under a
    status word in the failure's color, such as every step a graph declares
    beneath a name it declares no step for.
    """

    names : tuple[str, ...]
    word  : str

    def __rich__(self) -> Table:
        """
        Sets the names two spaces apart beside the word in the gutter.
        """
        return indented("  ".join(self.names), status=Status.FAILURE, word=self.word)


class Elapsed(TimeElapsedColumn):
    """
    Rich's own time a step has run, as `0:01:37`, right-aligned in a slot
    of seven cells, the slot whose right edge a closing's time taken also
    sits at.
    """

    CELLS: ClassVar[int] = 7

    def __init__(self):
        """
        Fixes the slot's width.
        """
        super().__init__(
            table_column = Column(justify="right", min_width=self.CELLS, no_wrap=True)
        )


class Failure(BaseModel, extra="forbid", frozen=True):
    """
    One failure a command meets, printed as one line on the error console
    beside a stripe in the apricot ink, naming the failing item, what is
    wrong with it, and after a dot the fixed remedy, which opens the page or
    the file `link` names where it names one.
    """

    problem : str
    remedy  : str
    item    : str               = ""
    link    : Path | str | None = None

    def __rich__(self) -> Table:
        """
        Sets the item, the problem, and the remedy two spaces apart beside
        `Failed` in the gutter.
        """
        said = Text("  ").join(Text(part) for part in (self.item, self.problem) if part)
        said.append("  · ").append_text(linked(self.link, self.remedy))
        return indented(
            shown   = said,
            status  = Status.FAILURE,
            striped = True,
            word    = "Failed"
        )


class Guide(BaseModel, extra="forbid", frozen=True):
    """
    The lines a closing ends on, the page on tidemark.fyi that explains what
    the command wrote and, where the docs name one, the command that reads
    it next, each a link.
    """

    read : str
    next : str | None = None

    def __rich__(self) -> Group:
        """
        Sets `Read` beside the page's address without its scheme or its
        section, and `Next` beside the command, which opens the section of
        the tasks page every command named next sits in, each in the gutter.
        """
        page = urlsplit(documented(self.read))
        read = linked(page.geturl(), page.netloc + page.path)

        return Group(
            indented(read, status=Status.GUIDE, word="Read"),
            *(
                [indented(
                    shown  = linked(documented("reference/tasks#data"), self.next),
                    status = Status.GUIDE,
                    word   = "Next"
                )]
                if self.next else []
            )
        )


class Item(BaseModel, extra="forbid", frozen=True):
    """
    One row of a ledger, naming what it counts beside the count and the
    cells after it, the name opening the file or the folder `link` names
    where it names one.
    """

    count : int
    label : str
    link  : Path | None     = None
    rest  : tuple[str, ...] = ()

    @property
    def cells(self) -> tuple[Text, ...]:
        """
        Writes the row's cells in order, the count with its thousands set
        apart by commas.
        """
        return (
            linked(self.link, self.label),
            Text(f"{self.count:,}"),
            *map(Text, self.rest)
        )


class Notice(BaseModel, extra="forbid", frozen=True):
    """
    Something a command could not read or settle, naming the item and the
    reason, which `Screen.noted` prints as one line beside a stripe in the
    cashmere ink.
    """

    item   : str
    reason : str


class Status(StrEnum):
    """
    The kind of status word a line opens on, each kind naming the style a
    word of that kind takes.
    """

    FAILURE   = auto()
    FINISHED  = auto()
    GUIDE     = auto()
    NOTICE    = auto()
    UNCHANGED = auto()
    UNDERWAY  = auto()


class Unit(Enum):
    """
    Each thing a bar counts, as its singular beside its plural, the singular
    naming a count of one.
    """

    GAUGE   = ("gauge", "gauges")
    NODE    = ("node", "nodes")
    PASS    = ("pass", "passes")
    STATION = ("station", "stations")

    def __init__(self, *forms: str):
        """
        Holds the unit's two `forms`, its singular and then its plural.
        """
        self.one, self.many = forms

    def counted(self, count: float) -> str:
        """
        Names the unit beside `count`, in the singular for one and in the
        plural for every other count.
        """
        return self.one if count == 1 else self.many


class Wave(ProgressColumn):
    """
    Draws a step as water rising in a channel of 30 cells. The share done
    stands in block elements as high as `surface` sets the water at each
    cell, the cell at the front risen by the share of it the water covers,
    and each cell of water takes the color `tinted` gives it. The bed still
    ahead lies flat in the dimmed muted ink. While a step has no count, a
    group of waves rolls along the bed instead.
    """

    BLOCKS : ClassVar[str]   = " ▁▂▃▄▅▆▇█"
    CELLS  : ClassVar[int]   = 30
    STILL  : ClassVar[float] = 3.4
    SWING  : ClassVar[float] = 1.4

    def __init__(self, palette: Palette):
        """
        Fixes the channel's width and holds the palette the water's colors
        are read from.
        """
        super().__init__(table_column=Column(no_wrap=True, width=self.CELLS))
        self.palette = palette

    def filling(self, share: float, time: float) -> Iterator[tuple[str, Style | str]]:
        """
        Yields each cell of a step whose water fills `share` of the channel
        from the back after `time` seconds, as its block beside its style,
        each cell of water lit by where its height sits in its swing and by
        whether the surface rises toward the front there.
        """
        filled = self.CELLS * share
        whole  = int(filled)
        front  = whole if filled > whole else whole - 1

        heights = [self.surface(cell, front, time) for cell in range(
            -1,
            self.CELLS + 1
        )]

        for cell, height in enumerate(heights[1:-1]):
            if cell > front:
                yield self.BLOCKS[1], "bed"
                continue

            level = round(height if cell < whole else (filled - whole) * height)

            yield (
                self.BLOCKS[max(1, level)],
                self.tinted(
                    cell,
                    front,
                    (height - self.STILL) / self.SWING,
                    (heights[cell + 2] - heights[cell]) / 2
                )
            )

    def render(self, task: Task) -> Text:
        """
        Draws each cell as the block of its height in its own style.
        """
        time = task.elapsed or 0

        return Text.assemble(
            *(
                self.rolling(time) if task.total is None
                else self.filling(task.percentage / 100, time)
            )
        )

    @staticmethod
    def rise(cell: int, time: float) -> float:
        """
        Measures how far the surface stands above or below its middle at
        `cell` after `time` seconds, from about -1 to 1, where a swell 13
        cells long rolling toward the front at 2.4 cells a second meets a
        weaker backwash 8.5 cells long sliding back at 1.6 cells a second,
        so each crest rises and sinks in place.
        """
        return (
            0.62 * sin(2 * pi * (cell - 2.4 * time) / 13)
            + 0.38 * sin(2 * pi * (cell + 1.6 * time) / 8.5 + 1.3)
        )

    def rolling(self, time: float) -> Iterator[tuple[str, Style | str]]:
        """
        Yields each cell of a step with no count after `time` seconds, as
        its block beside its style, each cell the waves lift above the bed
        lit by where its height sits between one and four eighths.
        """
        for cell in range(self.CELLS):
            height = self.surface(cell, None, time)
            level  = round(height)

            if level > 1:
                yield self.BLOCKS[level], self.tinted(cell, None, (height - 2.5) / 1.5)
            else:
                yield self.BLOCKS[1], "bed"

    def surface(self, cell: int, front: int | None, time: float) -> float:
        """
        Measures the water's height in eighths of a cell at `cell` after
        `time` seconds. Over a counted step, whose water reaches `front`, it
        stands `STILL` eighths high, swinging `SWING` either way as `rise`
        moves it, and up to 35% further over the last few cells before
        the front, the way a wave builds as it shoals. Over a step with
        no count, a group of waves rises out of a bed one eighth high, its
        middle running from ten cells before the channel to ten past its end
        at four cells a second.
        """
        if front is None:
            reach = exp(-(cell - (4 * time % (self.CELLS + 20) - 10)) ** 2 / 22)
            return 1 + reach * (2.4 + 1.1 * self.rise(cell, time))

        shoal = 1 + 0.35 * exp(-(front - cell) / 3) if cell <= front else 1

        return self.STILL + self.SWING * shoal * self.rise(cell, time)

    def tinted(
        self,
        cell  : int,
        front : int | None,
        lift  : float,
        slope : float = 0
    ) -> Style:
        """
        Colors one cell of water by its place, by `lift`, where its height
        sits in its swing from about -1 at a trough to 1 at a crest, and by
        `slope`, how fast the surface rises toward the front there.

        The water is Toronto, blended toward Seacaller as it shallows toward
        the cell at its leading edge, `front`, by the cell's share of the
        way there raised to the power 1.6, where the water has a leading
        edge. A crest lightens it toward white by up to 32% and a trough
        deepens it toward the navy `#0b1530` by up to 38%, a face rising
        toward the front lightens it by up to 12% more, and a crest past
        0.82 of its swing foams up to 55% of the way to white.
        """
        color = Color.parse(self.palette.colors["toronto"]).triplet
        white = Color.parse("#ffffff").triplet

        if front:
            color = blend_rgb(
                color,
                Color.parse(self.palette.colors["seacaller"]).triplet,
                min(1, cell / front) ** 1.6
            )

        color = (
            blend_rgb(color, white, 0.32 * min(1, lift)) if lift >= 0
            else blend_rgb(color, Color.parse("#0b1530").triplet, 0.38 * min(1, -lift))
        )

        if slope > 0:
            color = blend_rgb(color, white, 0.12 * min(1, slope))

        return Style(
            color = Color.from_triplet(
                blend_rgb(color, white, 0.55 * min(1, max(0, (lift - 0.82) / 0.25)))
            )
        )


class Count(ProgressColumn):
    """
    Writes how much of a step is done beside its total and its unit, as
    `369 of 879 passes`, the count right-aligned in the width of the total
    so the slot holds still as it grows. A step with no count leaves the
    slot empty.
    """

    CELLS: ClassVar[int] = 20

    def __init__(self, unit: Unit | None):
        """
        Holds the unit the step counts, or none for a step with no count.
        """
        super().__init__(table_column=Column(no_wrap=True, width=self.CELLS))
        self.unit = unit

    def render(self, task: Task) -> Text:
        """
        Writes the count, or nothing where the step has no total.
        """
        if task.total is None or self.unit is None:
            return Text("")

        total = f"{task.total:,.0f}"
        named = self.unit.counted(task.total)

        return Text(f"{task.completed:>{len(total)},.0f} of {total} {named}")


class Sheet(BaseModel, extra="forbid", frozen=True):
    """
    A ledger's items set in columns each named once over a rule, a count
    standing under its column's name with no unit word beside it, and the
    count right-aligned in the second column. A sheet whose rows print one
    at a time fixes each column's width, so each row lines up under the
    names printed before it.
    """

    heads: tuple[str, ...]
    """
    The name of each column, in order.
    """

    items: list[Item] = []
    """
    The rows the sheet sets.
    """

    named: bool = True
    """
    Whether the names and the rule print above the rows.
    """

    taken: str | None = None
    """
    The time a command took, right-aligned in the last column of the one row
    a total sets.
    """

    widths: tuple[int, ...] = ()
    """
    The width of each column, or none to size each to what it holds. The
    first column, which names each row, narrows to what a narrow terminal
    leaves it, folding a name onto a second line.
    """

    def __rich_console__(
        self,
        console : Console,
        options : ConsoleOptions
    ) -> RenderResult:
        """
        Sets the items under the names, in the `head` style, and the rule
        beneath them, in the `rule` style, each column three cells from the
        next, in the width the line leaves the sheet.
        """
        table = Table(
            *self.columns(options.max_width),
            border_style = "rule",
            box          = box.SIMPLE_HEAD,
            header_style = "head",
            pad_edge     = False,
            padding      = (0, 1),
            show_edge    = False,
            show_header  = self.named
        )

        stamp = [Text(self.taken, justify="right")] if self.taken else []

        for item in self.items:
            table.add_row(
                *item.cells,
                *[""] * (len(self.heads) - len(item.cells) - len(stamp)),
                *stamp
            )

        yield table

    def columns(self, width: int) -> Iterator[Column]:
        """
        Builds the sheet's columns for a line `width` cells wide. Where the
        sheet fixes the widths, every column but the first holds its width
        on one line, and the first narrows to what the others and the three
        cells before each leave it.
        """
        rest = sum(self.widths[1:]) + 3 * len(self.widths[1:])

        for index, (head, fixed) in enumerate(zip_longest(self.heads, self.widths)):
            yield Column(
                head,
                justify  = "right" if index == 1 else "left",
                no_wrap  = bool(index and fixed),
                overflow = "fold",
                width    = min(
                    fixed,
                    max(1, width - rest)
                ) if fixed and not index else fixed
            )

    @classmethod
    def counts(cls, items: list[Item]) -> Self:
        """
        Sets `items` as counts, each row naming what it counts, the count,
        what each one is, and a note.
        """
        return cls(heads=("", "count", "each", "note"), items=items)

    def row(self, item: Item, *, taken: str | None = None) -> Self:
        """
        Narrows the sheet to `item` alone, without the names, with `taken`
        right-aligned in the last column of a total row.
        """
        return self.model_copy(update={"named": False, "taken": taken, "items": [item]})

    @classmethod
    def tables(cls, items: list[Item]) -> Self:
        """
        Sets `items` as the tables a command wrote, each row naming a
        table's file, how many rows it holds, what one row is, and a note.
        """
        return cls(heads=("table", "rows", "each row", "note"), items=items)


class Closing(BaseModel, extra="forbid", frozen=True):
    """
    What a command that writes a file ends on: a heading naming where it
    wrote beside the time the command took, `taken`, the ledger of what it
    wrote, and the lines `guide` names.
    """

    guide : Guide
    sheet : Sheet
    taken : str
    where : Path
    word  : str

    def __rich__(self) -> Group:
        """
        Sets `word` in the gutter beside the folder, the time taken at the
        right edge of the slot a step's bar timed itself in, then the ledger
        and the guide.
        """
        heading = gutter(
            Column(min_width=Wave.CELLS + 1 + Count.CELLS, overflow="fold"),
            Column(justify="right", min_width=Elapsed.CELLS, no_wrap=True)
        )
        heading.add_row(
            *opening(self.word, Status.FINISHED),
            linked(self.where, relative(self.where)),
            self.taken
        )

        return Group(heading, indented(self.sheet), self.guide)


@dataclass(frozen=True)
class Screen:
    """
    The console a command prints through, the console it writes a failure
    through, the moment it started, and the terminal styles whose palette
    its bar's water is drawn from.

    Its bar draws only where Rich finds an interactive terminal, so a pipe,
    a file, and `TERM=dumb` read the closing lines alone, and it clears once
    its step ends.
    """

    console  : Console
    errors   : Console
    started  : float    = field(default_factory=monotonic)
    terminal : Terminal = field(default_factory=Terminal.shipped)

    @property
    def settings(self) -> dict[str, object]:
        """
        Gathers what every bar is drawn with, beyond its columns.
        """
        return {
            "console"            : self.console,
            "disable"            : not self.console.is_interactive,
            "refresh_per_second" : 20,
            "transient"          : True
        }

    @property
    def taken(self) -> str:
        """
        Writes the time since the command started the way Rich's own elapsed
        column writes a step's, as `0:01:37`.
        """
        return str(timedelta(seconds=int(monotonic() - self.started)))

    def bar(self, unit: Unit | None) -> Progress:
        """
        Builds a progress display drawing this screen's bar, counting `unit`
        where it is given.
        """
        return Progress(*self.columns(unit), **self.settings)

    def closed(
        self,
        *,
        guide : Guide,
        sheet : Sheet,
        where : Path,
        word  : str
    ):
        """
        Prints the closing a command that wrote a file ends on, its heading
        naming `where` beside the time since the command started.
        """
        self.console.print(
            Closing(
                guide = guide,
                sheet = sheet,
                taken = self.taken,
                where = where,
                word  = word
            )
        )

    def columns(self, unit: Unit | None) -> list[ProgressColumn]:
        """
        Lays a bar out on the gutter, the step's word in the gutter in the
        color of a step under way and an empty mark slot, then the wave
        tinted from the terminal's palette, the count of `unit`, and the
        time.
        """
        return [
            TextColumn(
                "{task.description}",
                justify      = "right",
                markup       = False,
                style        = Status.UNDERWAY,
                table_column = gutter().columns[0]
            ),
            TextColumn("", table_column=gutter().columns[1]),
            Wave(self.terminal.palette),
            Count(unit),
            Elapsed()
        ]

    def computing(self) -> RichProgressBar:
        """
        Builds Hamilton's own progress hook drawing this bar, counting each
        node the graph runs under `Computing`.
        """
        return RichProgressBar(
            run_desc = "Computing",
            columns  = self.columns(Unit.NODE),
            **self.settings
        )

    def drifted(self, differences: list[str]) -> int:
        """
        Prints each line a check found drifting, whole whatever the
        terminal's width.

        Returns:
            The status the check exits with, 1 where anything differs and 0
            otherwise.
        """
        if differences:
            self.console.print("\n".join(differences), soft_wrap=True)

        return 1 if differences else 0

    def noted(self, notices: Iterable[Notice]):
        """
        Prints each notice as one line beside `Notice` in the gutter, the
        items aligned in one column.
        """
        table = gutter(Column(no_wrap=True), Column(overflow="fold"))

        for notice in notices:
            table.add_row(
                *opening("Notice", Status.NOTICE, striped=True),
                notice.item,
                notice.reason
            )

        if table.row_count:
            self.console.print(table)

    def track[T](
        self,
        items : Iterable[T],
        *,
        unit  : Unit,
        word  : str,
        total : int | None = None
    ) -> Iterator[T]:
        """
        Yields each of `items` while a bar counts them under `word`.

        Args:
            items : What the step works through.
            unit  : What each item is.
            word  : What the step is doing, such as `Fetching`.
            total : How many items there are, where `items` cannot say.
        """
        with self.bar(unit) as progress:
            yield from progress.track(items, description=word, total=total)

    @contextmanager
    def waiting(self, word: str) -> Iterator[None]:
        """
        Draws a bar with no count under `word` while the block runs.
        """
        with self.bar(None) as progress:
            progress.add_task(word, total=None)
            yield


def documented(page: str) -> str:
    """
    Addresses `page` on the site, under the `Documentation` address the
    manifest names.
    """
    addresses = dict(
        url.split(", ") for url in metadata("tidemark").get_all("Project-URL")
    )
    return addresses["Documentation"] + page


def gutter(*columns: Column) -> Table:
    """
    Lays out a grid whose rows open on a status word right-aligned in nine
    cells and a one-cell slot for a mark, beside `columns`, one cell apart.
    Each call builds fresh columns, since a table keeps the cells of the
    columns it holds.
    """
    return Table.grid(
        Column(justify="right", no_wrap=True, width=9),
        Column(no_wrap=True, width=1),
        *columns,
        padding = (0, 1)
    )


def linked(target: Path | str | None, text: str) -> Text:
    """
    Writes `text` as a link a terminal opens to `target`, a path opening its
    file. The link spans the words alone, so the spaces a column pads them
    with open nothing.
    """
    return Text.assemble(
        (text, Style(link=target.as_uri() if isinstance(target, Path) else target))
    )


def relative(path: Path) -> str:
    """
    Writes `path` as a reader pastes it, relative to the working directory
    where it sits under it, a folder closing on a slash.
    """
    shown = path.relative_to(Path.cwd()) if path.is_relative_to(Path.cwd()) else path
    return f"{shown}/" if path.is_dir() else str(shown)


def indented(
    shown   : RenderableType,
    *,
    status  : Status | None = None,
    striped : bool          = False,
    word    : str           = ""
) -> Table:
    """
    Sets `shown` in the gutter's indent, beside `word` in the gutter in the
    color its `status` names, with a stripe beside it on a `striped` line. A
    word too long for the line folds onto the next line whole.
    """
    whole = gutter(Column(overflow="fold"))
    whole.add_row(*opening(word, status, striped=striped), shown)
    return whole


def opening(
    word    : str,
    status  : Status | None = None,
    *,
    striped : bool = False
) -> tuple[Text, Text]:
    """
    Writes the two cells a line opens on, `word` in the style its `status`
    names and, on a `striped` line such as a notice or a failure, a stripe
    in the same style in the mark slot.
    """
    style = status or ""
    return Text(word, style=style), Text("▌" if striped else " ", style=style)
