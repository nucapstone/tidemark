"""
Draws what a `tidemark` command prints in the terminal through Rich, in the
styles `Terminal` names. `Screen` holds the two consoles a command prints
through and the moment it started, and draws the bar while a step runs,
the log lines written meanwhile beneath it, whereas `Notice`, `Failure`,
`Choices`, and `Closing` each print as lines opening on the gutter every
line shares, a status word right-aligned in nine cells beside a one-cell
slot for a mark, the word in the color its `Status` names.
"""

from collections.abc    import Collection, Iterable, Iterator
from contextlib         import contextmanager
from dataclasses        import dataclass, field
from datetime           import timedelta
from enum               import Enum, StrEnum, auto
from hamilton.lifecycle import GraphExecutionHook, NodeExecutionHook
from importlib.metadata import metadata
from itertools          import zip_longest
from loguru             import logger
from math               import exp, pi, sin
from pathlib            import Path
from pydantic           import BaseModel
from rich               import box
from rich.color         import Color, blend_rgb
from rich.console       import Console, ConsoleOptions, Group, RenderResult, RenderableType
from rich.measure       import Measurement
from rich.progress      import Progress, ProgressColumn, Task, TaskID, TextColumn, TimeElapsedColumn
from rich.style         import Style
from rich.table         import Column, Table
from rich.text          import Text
from time               import monotonic
from typing             import Any, ClassVar, Self
from urllib.parse       import urlsplit

from tidemark.site.identity.schemas import Palette, Terminal


class Bar(Progress):
    """
    Rich's progress display with the newest `ROWS` log lines a command
    writes held beneath its bars, each whole however many rows it wraps to,
    so the bars keep the top of the display while the lines beneath them
    move.
    """

    ROWS: ClassVar[int] = 6

    def __init__(self, *columns: ProgressColumn, **settings: Any):
        """
        Opens the display over `columns`, holding no log line yet.
        """
        self.held: list[Text] = []
        super().__init__(*columns, **settings)

    def counting[T](self, items: Iterable[T], task: TaskID) -> Iterator[T]:
        """
        Yields each of `items`, counting one more toward the step `task`
        names once the item before it is done, which several threads may do
        toward one step at once.
        """
        for item in items:
            yield item
            self.advance(task)

    def get_renderables(self) -> Iterator[RenderableType]:
        """
        Yields the row of each step, then the newest log lines held.
        """
        yield self.make_tasks_table(self.tasks)
        yield from self.held[-self.ROWS:]

    def make_tasks_table(self, tasks: Iterable[Task]) -> Table:
        """
        Sets each step's columns in a row `fitted` to the terminal's width,
        so the status word, the count, and the time stay whole while the
        wave gives up the cells a narrow terminal leaves the row short. A
        display holding no step yet sets its empty table as it stands.
        """
        table = super().make_tasks_table(tasks)

        return fitted(
            console = self.console,
            options = self.console.options,
            table   = table
        ) if table.row_count else table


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
                    shown  = linked(documented("reproduce/tasks#data"), self.next),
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
    Something a command could not read or settle, or a long wait ahead,
    naming the item and the reason, which `Screen.noted` prints as one line
    beside a stripe in the cashmere ink.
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


class Wave(ProgressColumn):
    """
    Draws a step as `Water` in a channel 30 cells wide, which gives up cells
    where a narrow terminal leaves the bar's row too few, the water's colors
    read from `palette`.
    """

    def __init__(self, palette: Palette):
        """
        Holds the palette the water's colors are read from.
        """
        super().__init__()
        self.palette = palette

    def render(self, task: Task) -> Water:
        """
        Pours the water of `task`, the share of it done after the seconds it
        has run, or no share where it has no count.
        """
        return Water(
            palette = self.palette,
            share   = None if task.total is None else task.percentage / 100,
            time    = task.elapsed or 0
        )


class Water(BaseModel, extra="forbid", frozen=True):
    """
    The water a step's bar draws after `time` seconds, rising in a channel
    as wide as the row leaves it, up to `CELLS`. The `share` done stands
    in block elements as high as `surface` sets the water at each cell, the
    cell at the front risen by the share of it the water covers, and each
    cell of water takes the color `tinted` gives it. The bed still ahead
    lies flat in the dimmed muted ink. While a step has no count, a group of
    waves rolls along the bed instead.
    """

    BLOCKS : ClassVar[str]   = " ▁▂▃▄▅▆▇█"
    CELLS  : ClassVar[int]   = 30
    STILL  : ClassVar[float] = 3.4
    SWING  : ClassVar[float] = 1.4

    palette : Palette
    share   : float | None
    time    : float

    def __rich_console__(
        self,
        console : Console,
        options : ConsoleOptions
    ) -> RenderResult:
        """
        Draws each cell as the block of its height in its own style, across
        the width the row leaves the channel.
        """
        cells = min(self.CELLS, options.max_width)

        yield Text.assemble(
            *self.rolling(cells) if self.share is None else self.filling(cells)
        )

    def __rich_measure__(
        self,
        console : Console,
        options : ConsoleOptions
    ) -> Measurement:
        """
        Measures the channel as one cell at the narrowest and `CELLS` at
        the widest.
        """
        return Measurement(1, self.CELLS)

    def filling(self, cells: int) -> Iterator[tuple[str, Style | str]]:
        """
        Yields each of the `cells` of a channel whose water fills `share` of
        it from the back, as its block beside its style, each cell of water
        lit by where its height sits in its swing and by whether the surface
        rises toward the front there.
        """
        filled = cells * self.share
        whole  = int(filled)
        front  = whole if filled > whole else whole - 1

        heights = [self.surface(cell, cells, front) for cell in range(-1, cells + 1)]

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

    def rolling(self, cells: int) -> Iterator[tuple[str, Style | str]]:
        """
        Yields each of the `cells` of a channel whose step has no count, as
        its block beside its style, each cell the waves lift above the bed
        lit by where its height sits between one and four eighths.
        """
        for cell in range(cells):
            height = self.surface(cell, cells, None)
            level  = round(height)

            if level > 1:
                yield self.BLOCKS[level], self.tinted(cell, None, (height - 2.5) / 1.5)
            else:
                yield self.BLOCKS[1], "bed"

    def surface(self, cell: int, cells: int, front: int | None) -> float:
        """
        Measures the water's height in eighths of a cell at `cell` of a
        channel `cells` wide. Over a counted step, whose water reaches
        `front`, it stands `STILL` eighths high, swinging `SWING` either way
        as `rise` moves it, and up to 35% further over the last few cells
        before the front, the way a wave builds as it shoals. Over a step
        with no count, a group of waves rises out of a bed one eighth high,
        its middle running from ten cells before the channel to ten past its
        end at four cells a second.
        """
        if front is None:
            reach = exp(-(cell - (4 * self.time % (cells + 20) - 10)) ** 2 / 22)
            return 1 + reach * (2.4 + 1.1 * self.rise(cell, self.time))

        shoal = 1 + 0.35 * exp(-(front - cell) / 3) if cell <= front else 1

        return self.STILL + self.SWING * shoal * self.rise(cell, self.time)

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


class Unit(Enum):
    """
    Each thing a count names, as its singular beside its plural, the
    singular naming a count of one.
    """

    COASTLINE = ("coastline", "coastlines")
    ENTRY     = ("entry", "entries")
    GAUGE     = ("gauge", "gauges")
    GRID      = ("grid", "grids")
    MONTH     = ("month", "months")
    NODE      = ("node", "nodes")
    PASS      = ("pass", "passes")
    RANGE     = ("range", "ranges")
    RESPONSE  = ("response", "responses")
    STATION   = ("station", "stations")
    STEP      = ("step", "steps")
    TABLE     = ("table", "tables")
    YEAR      = ("year", "years")

    def __init__(self, *forms: str):
        """
        Holds the unit's two `forms`, its singular and then its plural.
        """
        self.one, self.many = forms

    def amount(self, count: int) -> str:
        """
        Writes `count` beside the unit's word for it, the thousands set
        apart by commas, as `1,234 passes`.
        """
        return f"{count:,} {self.counted(count)}"

    def counted(self, count: float) -> str:
        """
        Names the unit beside `count`, in the singular for one and in the
        plural for every other count.
        """
        return self.one if count == 1 else self.many


class Count(ProgressColumn):
    """
    Writes how much of a step is done beside its total and its unit, as
    `369 of 879 passes`, the count right-aligned in the width of the total
    so the slot holds still as it grows. A step added with a `unit` of its
    own counts in it, and every other step in the unit the bar counts. The
    slot holds 20 cells open, a step with no count leaving it empty, and
    `Bar` narrows it toward the count where a narrow terminal leaves the row
    too few.
    """

    CELLS: ClassVar[int] = 20

    def __init__(self, unit: Unit | None):
        """
        Holds the unit the step counts, or none for a step with no count.
        """
        super().__init__(table_column=Column(min_width=self.CELLS, no_wrap=True))
        self.unit = unit

    def render(self, task: Task) -> Text:
        """
        Writes the count, or nothing where the step has no total.
        """
        unit = task.fields.get("unit", self.unit)

        if task.total is None or unit is None:
            return Text("")

        total = f"{task.total:,.0f}"
        named = unit.counted(task.total)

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

    counted: int = 1
    """
    How many columns after the first hold counts, each right-aligned.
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
    leaves it, and a name longer than that prints whole on a line of its own
    above the rows.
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
        columns = [*self.columns(options.max_width)]
        table   = Table(
            *columns,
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
            name, *cells = item.cells

            if (first := columns[0].width) and name.cell_len > first:
                yield name
                name = Text()

            table.add_row(
                name,
                *cells,
                *[""] * (len(self.heads) - len(item.cells) - len(stamp)),
                *stamp
            )

        yield table

    def columns(self, width: int) -> Iterator[Column]:
        """
        Builds the sheet's columns for a line `width` cells wide. The names
        in the first column and the counts in the second each hold one line,
        and where the line is too short for the rest, the words of each
        later column wrap at their spaces. Where the sheet fixes the widths,
        every column holds its width on one line but the first, which
        narrows to what the others and the three cells before each leave it.
        """
        rest = sum(self.widths[1:]) + 3 * len(self.widths[1:])

        for index, (head, fixed) in enumerate(zip_longest(self.heads, self.widths)):
            yield Column(
                head,
                justify  = "right" if 0 < index <= self.counted else "left",
                no_wrap  = index < 2 or bool(fixed),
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

    @classmethod
    def fetches(cls, names: Iterable[str]) -> Self:
        """
        Sets the names of a ledger whose rows print one at a time as each
        gauge's series lands, the first column as wide as the longest of
        `names`, then the readings fetched, wide enough for the total of a
        whole fetch of every NOAA station, the months or the ranges fetched
        new and replaced as revised, and the days of the first and the
        newest reading the series holds.
        """
        return cls(
            counted = 3,
            heads   = ("gauge", "fetched", "new", "revised", "from", "to"),
            widths  = (max(map(len, names)), 10, 7, 7, 10, 10)
        )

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
    wrote, and the lines `guide` names, where it names any.
    """

    sheet : Sheet
    taken : str
    where : Path
    word  : str
    guide : Guide | None = None

    def __rich_console__(
        self,
        console : Console,
        options : ConsoleOptions
    ) -> RenderResult:
        """
        Sets `word` in the gutter beside the folder, the time taken at the
        right edge of the slot a step's bar timed itself in, the heading
        `fitted` to the width the line leaves it the way the bar's row is,
        then the ledger and the guide.
        """
        heading = gutter(
            Column(min_width=Water.CELLS + 1 + Count.CELLS, overflow="fold"),
            Column(justify="right", min_width=Elapsed.CELLS, no_wrap=True)
        )
        heading.add_row(
            *opening(self.word, Status.FINISHED),
            linked(self.where, relative(self.where)),
            self.taken
        )

        yield fitted(console, options, heading)
        yield indented(self.sheet)

        if self.guide:
            yield self.guide


@dataclass(frozen=True)
class Computing(GraphExecutionHook, NodeExecutionHook):
    """
    Hamilton's lifecycle hook moving a screen's `bar` while a graph runs,
    turning the step `task` from `Building`, which has no count, into
    `Computing`, which counts each node the run computes.
    """

    bar  : Progress
    task : TaskID

    def run_after_graph_execution(self, **_: Any):
        """
        Leaves the bar drawing until the screen clears it.
        """

    def run_after_node_execution(self, **_: Any):
        """
        Counts one more node computed.
        """
        self.bar.advance(self.task)

    def run_before_graph_execution(self, *, execution_path: Collection[str], **_: Any):
        """
        Counts the step toward every node on the run's `execution_path`,
        under `Computing`.
        """
        self.bar.update(self.task, description="Computing", total=len(execution_path))

    def run_before_node_execution(self, **_: Any):
        """
        Leaves the count where it stands until the node is computed.
        """


@dataclass(frozen=True)
class Screen:
    """
    The console a command prints through, the console it writes a failure
    through, the moment it started, the terminal styles whose palette
    its bar's water is drawn from, and whether it shows the log lines the
    analysis steps write as well as every warning, `verbose`.

    Its bar draws only where Rich finds an interactive terminal, so a pipe,
    a file, and `TERM=dumb` read the closing lines alone, and it clears
    once its step ends. Each log line reaches the screen through a queue,
    from this process or from a worker process `pool` opens. A line arriving
    while a bar draws, the bar `drawing` holds, shows beneath it and prints
    in order on the error console once it clears, and every other line
    prints on the error console as it arrives.
    """

    console  : Console
    errors   : Console
    drawing  : list[Bar] = field(default_factory=list, init=False)
    started  : float     = field(default_factory=monotonic)
    terminal : Terminal  = field(default_factory=Terminal.shipped)
    verbose  : bool      = False

    @property
    def colored(self) -> bool:
        """
        Tells whether the error console writes the escape codes of colors,
        which Rich decides from its stream, `TERM`, and `NO_COLOR`.
        """
        return self.errors.color_system is not None and not self.errors.no_color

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

    @contextmanager
    def bar(self, unit: Unit | None) -> Iterator[Bar]:
        """
        Draws this screen's bar while the block runs, counting `unit` where
        it is given, with the log lines written meanwhile beneath it. Once
        it clears, it waits for every line still queued to reach the screen,
        then prints each line it held on the error console.
        """
        drawn = Bar(*self.columns(unit), **self.settings)

        if not drawn.disable:
            self.drawing.append(drawn)

        try:
            with drawn:
                yield drawn
        finally:
            logger.complete()
            self.drawing.clear()

            for line in drawn.held:
                self.printed(line)

    def closed(
        self,
        *,
        sheet : Sheet,
        where : Path,
        word  : str,
        guide : Guide | None = None
    ):
        """
        Prints the closing a command that wrote a file ends on, its heading
        naming `where` beside the time since the command started, closing on
        `guide` where one is given.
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

    @contextmanager
    def computing(self) -> Iterator[Computing]:
        """
        Draws a bar from the moment the block starts, under `Building` with
        no count while a graph is put together, and yields the hook that
        counts each node the graph runs on it under `Computing`.
        """
        with self.bar(Unit.NODE) as drawn:
            yield Computing(bar=drawn, task=drawn.add_task("Building", total=None))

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

    def listen(self):
        """
        Sends each log line the screen shows to `logged`, in the escape
        codes of its colors, through a queue a thread of this process reads,
        which a worker process `pool` opens writes its lines to as well. A
        `verbose` screen shows the lines the analysis steps write and every
        warning, and any other shows every warning alone.
        """
        logger.remove()
        logger.add(
            self.logged,
            colorize = True,
            enqueue  = True,
            # Matches loguru 0.7.3's `LOGURU_FORMAT` in `loguru/_defaults.py`
            format = (
                "<green>{time:YYYY-MM-DD HH:mm:ss.SSS}</green> | "
                "<level>{level: <8}</level> | "
                "<cyan>{name}</cyan>:<cyan>{function}</cyan>:<cyan>{line}</cyan>"
                " - <level>{message}</level>"
            ),
            level = "DEBUG" if self.verbose else "WARNING"
        )

    def logged(self, message: str):
        """
        Shows one line loguru writes, in the colors its escape codes name,
        beneath the bar drawing now, or prints it where no bar draws.
        """
        line = Text.from_ansi(message.removesuffix("\n"))

        if self.drawing:
            self.drawing[-1].held.append(line)
        else:
            self.printed(line)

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

    def printed(self, line: Text):
        """
        Prints one log line on the error console, whole whatever the
        terminal's width, in its colors where the screen is `colored`.
        """
        self.errors.print(line if self.colored else line.plain, soft_wrap=True)

    def track[T](
        self,
        items : Iterable[T],
        *,
        unit  : Unit,
        word  : str,
        total : int | None = None
    ) -> Iterator[T]:
        """
        Yields each of `items` while a bar counts them under `word`, drawing
        no bar for a step with nothing to count, whose `total` is 0.

        Args:
            items: What the step works through.
            unit: What each item is.
            word: What the step is doing, such as `Fetching`.
            total: How many items there are, where `items` cannot say.
        """
        if total == 0:
            yield from items
            return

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


def fitted(console: Console, options: ConsoleOptions, table: Table) -> Table:
    """
    Narrows `table` to the width `options` leaves its rows on `console`.
    Where a row is wider, each column holding a slot open gives up the cells
    the row lacks, down to what it holds, so a word, a count, and a time
    stay whole while a column that folds, or the wave, gives up the cells
    still lacking. The row's width is the table's own measure.
    """
    lacking = table.__rich_measure__(console, options).maximum - options.max_width

    for column in table.columns:
        if column.min_width and lacking > 0:
            column.min_width = max(0, column.min_width - lacking)

    return table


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
