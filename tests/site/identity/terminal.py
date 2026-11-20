"""
Pins what every `tidemark` command prints in the terminal, covering the
bar's wave, count, and time, the ledger a command closes on, the notice and
failure lines, and the screen that draws them.
"""

from collections.abc import Callable, Iterable
from common.cli      import Drawn
from dataclasses     import replace
from functools       import partial
from io              import StringIO
from loguru          import logger
from pathlib         import Path
from pytest          import MonkeyPatch, Subtests, fixture, mark, param
from re              import findall, fullmatch
from rich.color      import Color
from rich.progress   import Task, TaskID
from rich.style      import Style
from rich.text       import Text
from unittest.mock   import MagicMock
from warnings        import warn

from tidemark.site.identity         import terminal as screens
from tidemark.site.identity.logs    import pool, route
from tidemark.site.identity.schemas import Palette, Terminal
from tidemark.site.identity.terminal import (
    Choices,
    Closing,
    Count,
    Failure,
    Guide,
    Item,
    Notice,
    Screen,
    Sheet,
    Status,
    Unit,
    Water,
    Wave,
    documented,
    indented,
    linked,
    relative
)
from tidemark.sources.credentials.logins import AvisoLogin
from tidemark.sources.gauges.catalog     import Catalog
from tidemark.sources.gauges.frames      import KEY
from tidemark.sources.swot.samples       import Samples
from tidemark.sources.swot.schedule      import Schedule
from tidemark.sources.swot.schemas       import Subset, Tally

pytestmark = mark.reads("src/tidemark")


@fixture(scope="module")
def palette(styled: Terminal) -> Palette:
    """
    Reads the palette the session's shipped terminal holds.
    """
    return styled.palette


@fixture
def coded(palette: Palette) -> Callable[[str], str]:
    """
    Hands a test the means to write a color of the session's palette as the
    escape code a terminal of 24-bit color reads it in.

    Returns:
        A function writing the color it is named as `red;green;blue`.
    """
    def code(color: str) -> str:
        """
        Writes `color` as `red;green;blue`.
        """
        return ";".join(map(str, Color.parse(palette.colors[color]).triplet))

    return code


@fixture
def screened(styled: Terminal) -> Callable[..., Screen]:
    """
    Hands a test the means to open a screen printing both streams to one
    console, built as the app builds its own, that writes into a string.

    Returns:
        A function opening the screen, its console interactive where
        `interactive` is set, writing every escape code a terminal of
        24-bit color reads where `terminal` is set, and eighty columns wide
        unless a case names another `width`, with whatever else the screen
        takes.
    """
    def screen(
        interactive : bool = False,
        terminal    : bool = False,
        width       : int  = 80,
        **fields    : object
    ) -> Screen:
        """
        Opens the screen.
        """
        console = styled.console(
            color_system      = "truecolor" if terminal else None,
            file              = StringIO(),
            force_interactive = interactive,
            force_terminal    = terminal,
            width             = width
        )
        return Screen(console=console, errors=console, **fields)

    return screen


@fixture
def tasked() -> Callable[..., Task]:
    """
    Hands a test the means to pose a step a bar draws.

    Returns:
        A function building Rich's record of a step with the total, the count
        done, the seconds run, and the fields it is given.
    """
    def task(
        total     : int | None,
        completed : int   = 0,
        seconds   : float = 0,
        **fields  : object
    ) -> Task:
        """
        Poses a step with `total`, `completed` of it done, after `seconds`,
        carrying `fields`.
        """
        posed = Task(
            TaskID(0),
            "Fetching",
            total,
            completed,
            _get_time = lambda: seconds,
            fields    = fields
        )
        posed.start_time = 0
        return posed

    return task


@fixture
def water(palette: Palette) -> Callable[..., Water]:
    """
    Hands a test the means to pour water from the session's palette.

    Returns:
        A function building the water a bar draws with the share and the
        seconds it is given.
    """
    return partial(Water, palette=palette)


@mark.parametrize("unit", list(Unit))
@mark.parametrize("count, singular", [(0, False), (1, True), (2, False)])
def test_a_unit_takes_its_singular_for_a_count_of_one_alone(
    count    : int,
    singular : bool,
    unit     : Unit
):
    """
    Asserts that each unit names a count of one in the singular declared
    beside its plural and every other count in the plural.
    """
    assert unit.counted(count) == (unit.one if singular else unit.many)


@mark.parametrize(
    "count, amount",
    [param(1, "1 pass", id="one"), param(1234, "1,234 passes", id="thousands")]
)
def test_an_amount_sets_its_thousands_apart_beside_its_unit(count: int, amount: str):
    """
    Asserts that an amount writes its count with the thousands set apart by
    commas, beside the unit's word for that count.
    """
    assert Unit.PASS.amount(count) == amount


@mark.parametrize("status", list(Status))
def test_each_kind_of_status_word_names_a_style_the_terminal_declares(
    status : Status,
    styled : Terminal
):
    """
    Asserts that every kind of status word names a bold style the shipped
    terminal declares, so a line opening on it prints in its kind's color.
    """
    assert styled.styles[status].bold


@mark.parametrize(
    "total, completed, fields, shown",
    [
        param(879, 369, {}, "369 of 879 passes", id="many"),
        param(1, 0, {}, "0 of 1 pass", id="one"),
        param(1_234, 5, {}, "    5 of 1,234 passes", id="thousands"),
        param(1_561, 369, {"unit": Unit.MONTH}, "  369 of 1,561 months", id="own unit"),
        param(None, 0, {}, "", id="no count")
    ]
)
def test_a_count_names_the_share_done_in_the_width_of_its_total(
    completed : int,
    fields    : dict[str, Unit],
    shown     : str,
    tasked    : Callable[..., Task],
    total     : int | None
):
    """
    Asserts that the count beside a bar names how much is done of the
    total in its unit, or in the unit a step was added with, the count
    right-aligned in the width of the total, and that a step with no count
    leaves the slot empty.
    """
    assert Count(Unit.PASS).render(tasked(total, completed, **fields)).plain == shown


@mark.parametrize(
    "completed, filled",
    [(0, 0), (10, 10), (15, 15), (30, 30)],
    ids = ["empty", "partway", "half", "full"]
)
def test_the_wave_fills_the_share_done_over_the_bed_still_ahead(
    completed : int,
    drawn     : Drawn,
    filled    : int,
    palette   : Palette,
    tasked    : Callable[..., Task]
):
    """
    Asserts that the wave draws as many cells of water as the share done
    fills, from the back of the channel, and the flat bed in the `bed` style
    over the rest, 30 cells wide where the line leaves it room.
    """
    poured = Wave(palette).render(tasked(100, completed * 100 // 30, 1.5))
    cells  = list(poured.filling(Water.CELLS))

    assert drawn(poured) == "".join(block for block, _ in cells) + "\n"
    assert [style for _, style in cells].count("bed") == Water.CELLS - filled
    assert {block for block, _ in cells[filled:]} <= {Water.BLOCKS[1]}


@mark.parametrize(
    "front, low, high",
    [param(29, 1.5, 5.3, id="counted"), param(None, 1, 4.5, id="no count")]
)
@mark.parametrize("seconds", [0, 0.7, 3.1])
def test_the_surface_stays_within_its_swell(
    front   : int | None,
    high    : float,
    low     : float,
    seconds : float,
    water   : Callable[..., Water]
):
    """
    Asserts that the water a counted step draws swings about 3.4 eighths
    high, at most 1.4 either way and 35% more where it shoals, and that the
    waves a step with no count rolls rise from a bed one eighth high to at
    most 4.5 eighths.
    """
    poured  = water(share=None, time=seconds)
    heights = [poured.surface(cell, Water.CELLS, front) for cell in range(Water.CELLS)]

    assert low <= min(heights)
    assert max(heights) <= high


@mark.parametrize(
    "cell, front, color",
    [
        param(0, 29, "toronto", id="behind"),
        param(29, 29, "seacaller", id="leading edge"),
        param(5, None, "toronto", id="no leading edge")
    ]
)
def test_the_water_shallows_from_toronto_to_seacaller_toward_its_front(
    cell    : int,
    color   : str,
    front   : int | None,
    palette : Palette,
    water   : Callable[..., Water]
):
    """
    Asserts that still water at the middle of its swing takes Toronto behind
    and Seacaller at its leading edge, and Toronto wherever it has no edge.
    """
    assert water(share=1, time=0).tinted(cell, front, 0).color == Color.parse(
        palette.colors[color]
    )


@mark.parametrize(
    "darker, lighter",
    [
        param((-1, 0), (0, 0), id="trough"),
        param((0, 0), (0.8, 0), id="crest"),
        param((0.8, 0), (1, 0), id="foam"),
        param((0, 0), (0, 1), id="rising face")
    ]
)
def test_the_water_lightens_toward_a_crest_and_deepens_toward_a_trough(
    darker  : tuple[float, float],
    lighter : tuple[float, float],
    water   : Callable[..., Water]
):
    """
    Asserts that water lightens from a trough to the middle of its swing and
    on to a crest, foams paler still at the top of a crest, and lightens on
    a face rising toward the front, so the light moves with the waves.
    """
    poured = water(share=None, time=0)

    assert sum(poured.tinted(0, None, *darker).color.triplet) < sum(
        poured.tinted(0, None, *lighter).color.triplet
    )


@mark.parametrize(
    "widths, shown",
    [
        param((), "table   rows   note", id="sized to fit"),
        param((14, 9, 4), "table                 rows   note", id="fixed")
    ]
)
def test_a_sheet_names_its_columns_three_cells_apart(
    drawn  : Drawn,
    shown  : str,
    widths : tuple[int, ...]
):
    """
    Asserts that a sheet names each column once above its rows, three cells
    from the next and indented past the gutter, sizing each to fit or to the
    widths it fixes.
    """
    sheet = Sheet(heads=("table", "rows", "note"), widths=widths)

    assert drawn(indented(sheet)).splitlines()[0].rstrip() == f"{' ' * 12}{shown}"


def said(lines: Iterable[str]) -> list[str]:
    """
    Reads the message out of each line loguru writes in its own format, past
    the ` - ` the message opens after.
    """
    return [line.rpartition(" - ")[2] for line in lines]


@mark.parametrize("width", [80, 120])
def test_a_fixed_sheet_prints_a_name_too_long_for_its_first_column_above_its_row(
    catalog : Catalog,
    drawn   : Drawn,
    width   : int
):
    """
    Asserts that a sheet printed a row at a time keeps whole each name of
    a gauge the station catalog lists and a count as large as a whole fetch
    of every NOAA station's readings beside its months, the name on its
    row where the first column holds it and on a line of its own above the
    row where the terminal leaves that column too narrow, with every fixed
    column whole, each row lined up under the names, and each count set
    flush with the right edge of its column's name.
    """
    names = catalog.stations[KEY].to_list()
    sheet = Sheet.fetches(names)
    lines = drawn(
        indented(sheet),
        *(
            indented(
                sheet.row(
                    Item(
                        count = 11_300_000,
                        label = name,
                        rest  = ("1,561", "1,561", "2026-04-27", "2026-10-11")
                    )
                )
            )
            for name in names
        ),
        width = width
    ).splitlines()

    assert {*names, "11,300,000"} <= set(" ".join(lines).split())
    assert {line.index("2026-10-11") for line in lines if "2026-10-11" in line} == {
        lines[0].index("to")
    }
    assert {
        (line.index("1,561") + 5, line.rindex("1,561") + 5)
        for line in lines
        if "1,561" in line
    } == {tuple(lines[0].index(head) + len(head) for head in ("new", "revised"))}


@mark.parametrize("width", [60, 80])
@mark.parametrize(
    "closing",
    [
        param(lambda: Catalog.shipped().ledger, id="catalog"),
        param(
            lambda: Tally(
                empty     = 178,
                failed    = 0,
                fetched   = 880,
                folder    = Samples.folder(),
                kept      = 0,
                listed    = 891,
                reach     = Subset.over().reach,
                refreshed = 0,
                replaced  = 11,
                samples   = 2_207_635
            ).ledger,
            id = "fetch swot"
        ),
        param(lambda: Schedule.shipped().ledger, id="schedule"),
        param(
            lambda: Sheet.counts(
                [
                    Item(count=12, label="computed", rest=("step",)),
                    Item(count=4, label="saved", rest=("table",))
                ]
            ),
            id = "run"
        )
    ]
)
def test_a_ledger_keeps_each_name_and_each_word_whole_on_a_narrow_terminal(
    closing : Callable[[], Sheet],
    drawn   : Drawn,
    width   : int
):
    """
    Asserts that a ledger a command closes on keeps each name, each count,
    and each word of its other cells whole on one line, the words wrapping
    at their spaces where the terminal is too narrow for a row.
    """
    sheet = closing()
    cells = " ".join(cell.plain for item in sheet.items for cell in item.cells)

    assert set(cells.split()) <= set(drawn(indented(sheet), width=width).split())


def test_a_bar_counts_each_item_toward_one_step_once_it_is_done(
    screened: Callable[..., Screen]
):
    """
    Asserts that a bar counting items toward a step yields each in order,
    counting one more only once the item before it is done, so the step
    counts every item once the last is done.
    """
    with screened().bar(Unit.MONTH) as drawn:
        counted = drawn.counting("abc", drawn.add_task("Fetching", total=3))
        seen    = [(item, drawn.tasks[0].completed) for item in counted]

    assert (seen, drawn.tasks[0].completed) == ([("a", 0), ("b", 1), ("c", 2)], 3)


def test_a_bar_holds_each_line_in_its_colors_and_shows_the_newest_six(
    screened: Callable[..., Screen]
):
    """
    Asserts that a bar keeps each line loguru hands its screen while it
    draws in the colors its escape codes name, and draws the newest six
    beneath its rows.
    """
    screen = screened(interactive=True)

    with screen.bar(Unit.PASS) as drawn:
        for index in range(8):
            screen.logged(f"\x1b[1;34mline {index}\x1b[0m\n")

        beneath = [line.plain for line in [*drawn.get_renderables()][1:]]

    assert drawn.held[0].spans[0].style == Style(bold=True, color=Color.from_ansi(4))
    assert beneath == [f"line {index}" for index in range(2, 8)]


def test_a_bar_prints_its_word_under_way_its_bed_dimmed_and_its_time_in_plain_ink(
    coded    : Callable[[str], str],
    screened : Callable[..., Screen]
):
    """
    Asserts that a bar's step word prints bold in Toronto, the color of a
    step under way, the bed still ahead of the water dimmed in the muted
    ink, and the time in the terminal's own ink rather than the yellow
    Rich's elapsed column prints in.
    """
    screen = screened(terminal=True)

    with screen.bar(Unit.PASS) as drawn:
        drawn.add_task("Fetching", total=10)
        screen.console.print(drawn.get_renderable())

    shown = screen.console.file.getvalue()

    assert f"1;38;2;{coded('toronto')}m Fetching" in shown
    assert f"2;38;2;{coded('muted-ink')}m{Water.BLOCKS[1]}" in shown
    assert findall(r"\x1b\[[\d;]*m0:00:00", shown) == []


@mark.parametrize(
    "shown, line",
    [
        param(
            Failure(item="nowhere", problem="not a step", remedy="tidemark run STEP"),
            "   Failed ▌ nowhere  not a step  · tidemark run STEP",
            id = "failure"
        ),
        param(
            Choices(names=("anchors", "catalog"), word="Steps"),
            "    Steps   anchors  catalog",
            id = "choices"
        ),
        param(
            Guide(
                next = "mise run data:browse",
                read = "methods/graph#each-run-s-record"
            ),
            "     Read   tidemark.fyi/methods/graph\n     Next   mise run data:browse",
            id = "guide"
        )
    ]
)
def test_each_line_opens_on_its_word_right_aligned_in_the_gutter(
    drawn : Drawn,
    line  : str,
    shown : Failure | Choices | Guide
):
    """
    Asserts that a failure, the names its remedy picks from, and the guide
    a closing ends on each open on a status word right-aligned in nine cells
    beside the mark slot, the stripe sitting there beside a failure alone.
    """
    assert "\n".join(text.rstrip() for text in drawn(shown).splitlines()) == line


@mark.parametrize("width", [80, 60])
def test_a_closing_sets_the_time_taken_where_the_bar_timed_itself(
    drawn       : Drawn,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path,
    width       : int
):
    """
    Asserts that a closing heading names the folder written relative to the
    working directory and sets the time the command took at the right edge
    of the slot a step's bar timed itself in, column 71, or at the right
    edge of a narrower terminal, where the bar's row narrows to the same
    edge, above the ledger and the page that explains it.
    """
    monkeypatch.chdir(tmp_path)
    (tmp_path / "data").mkdir()
    closing = Closing(
        guide = Guide(read="data/swot"),
        sheet = Sheet(heads=("", "count"), items=[Item(count=2, label="listed")]),
        taken = "0:01:37",
        where = tmp_path / "data",
        word  = "Fetched"
    )

    assert [line.rstrip() for line in drawn(closing, width=width).splitlines()] == [
        f"  Fetched   data/{' ' * (min(width, 71) - 24)}0:01:37",
        "                     count",
        f"{' ' * 12}{'─' * 14}",
        "            listed       2", "     Read   tidemark.fyi/data/swot"
    ]


@mark.parametrize(
    "shown, opened",
    [
        param(linked(Path("/tmp/data"), "data/"), ["file:///tmp/data"], id="path"),
        param(
            linked("https://tidemark.fyi/methods/graph", "methods"),
            ["https://tidemark.fyi/methods/graph"],
            id = "address"
        ),
        param(linked(None, "listed"), [], id="nothing"),
        param(
            Item(
                count = 6,
                label = "stations.parquet",
                link  = Path("/tmp/stations.parquet")
            ).cells[0],
            ["file:///tmp/stations.parquet"],
            id = "ledger row"
        )
    ]
)
def test_a_link_spans_its_words_alone(opened: list[str], shown: Text):
    """
    Asserts that a link opens its address, a path's as a file address,
    and spans the words alone, so the spaces a column pads them with open
    nothing, and that words given no address open nothing, the name on a
    ledger's row among them.
    """
    assert [(span.start, span.end, span.style.link) for span in shown.spans] == [
        (0, len(shown), address) for address in opened
    ]


def test_a_bar_waits_for_every_queued_line_before_printing_the_lines_it_held(
    monkeypatch : MonkeyPatch,
    screened    : Callable[..., Screen]
):
    """
    Asserts that a bar, once it clears, waits for loguru to hand the screen
    every line still queued while the bar still holds the lines arriving,
    before it prints the lines it held.
    """
    screen  = screened(interactive=True)
    holding = []
    queued  = MagicMock(wraps=logger)
    queued.complete.side_effect = lambda: holding.append([*screen.drawing])
    monkeypatch.setattr("tidemark.site.identity.terminal.logger", queued)

    with screen.bar(Unit.PASS) as drawn:
        queued.complete.assert_not_called()

    assert holding == [[drawn]]


def test_a_check_prints_each_drifted_line_whole_and_exits_on_whether_any_drifted(
    screened: Callable[..., Screen]
):
    """
    Asserts that a check prints each line it found drifting on a line of its
    own however much longer than the terminal it runs, exiting 1, and that a
    check that found none prints nothing and exits 0.
    """
    drifted, steady = screened(), screened()
    lines           = [f"looks holds {'0' * 100}", "cycles holds 56"]

    assert (drifted.drifted(lines), steady.drifted([])) == (1, 0)
    assert drifted.console.file.getvalue().splitlines() == lines
    assert steady.console.file.getvalue() == ""


@mark.parametrize("folder", [True, False], ids=["folder", "file"])
def test_a_path_reads_relative_to_the_working_directory_where_it_sits_under_it(
    folder      : bool,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a path under the working directory reads relative to it, a
    folder closing on a slash, and that a path elsewhere reads whole.
    """
    inside = tmp_path / "data" / "swot"
    inside.mkdir(parents=True) if folder else None
    monkeypatch.chdir(tmp_path)

    assert relative(inside) == ("data/swot/" if folder else "data/swot")
    assert relative(Path("/elsewhere/swot")) == "/elsewhere/swot"


def test_a_failure_folds_a_word_too_long_for_its_line_rather_than_cutting_it(
    drawn: Drawn
):
    """
    Asserts that an address longer than the line a failure leaves it folds
    onto the next line whole, rather than losing its end to an ellipsis.
    """
    shown = drawn(
        Failure(problem="rejected", remedy=f"register at {AvisoLogin.registration}")
    )

    assert "…" not in shown
    assert AvisoLogin.registration in "".join(
        line.strip() for line in shown.splitlines()
    )


@mark.parametrize("terminal", [True, False], ids=["terminal", "pipe"])
def test_a_terminal_reads_a_link_where_its_console_writes_escape_codes(
    drawn    : Drawn,
    terminal : bool
):
    """
    Asserts that a remedy's link reaches a terminal as the link its escape
    codes name, and that a pipe reads the words alone.
    """
    failure = Failure(link="https://tidemark.fyi/", problem="p", remedy="r")

    assert ("\x1b]8;" in drawn(failure, terminal=terminal)) == terminal


@mark.parametrize("interactive", [True, False], ids=["terminal", "pipe"])
def test_a_screen_draws_its_bar_on_an_interactive_terminal_alone(
    interactive : bool,
    screened    : Callable[..., Screen]
):
    """
    Asserts that a screen's bar draws only where its console is an
    interactive terminal, and clears once its step ends.
    """
    screen = screened(interactive)

    assert screen.settings == {
        "console"            : screen.console,
        "disable"            : not interactive,
        "refresh_per_second" : 20,
        "transient"          : True
    }


def test_a_guide_links_the_page_it_names_and_the_tasks_a_next_command_sits_among(
    drawn: Drawn
):
    """
    Asserts that a terminal reads the `Read` line as a link to the page it
    names, section and all, and the `Next` line as a link to the section
    of the tasks page every command named next sits in, each spanning its
    words.
    """
    shown = drawn(
        Guide(next="mise run data:browse", read="methods/graph#each-run-s-record"),
        terminal = True
    )

    assert findall(r"\x1b\]8;id=\d+;([^\x1b]+)\x1b\\([^\x1b]+)", shown) == [
        (
            "https://tidemark.fyi/methods/graph#each-run-s-record",
            "tidemark.fyi/methods/graph"
        ),
        ("https://tidemark.fyi/reproduce/tasks#data", "mise run data:browse")
    ]


def test_a_page_is_addressed_under_the_documentation_the_manifest_names():
    """
    Asserts that a page on the site is addressed under the `Documentation`
    address the manifest names.
    """
    assert documented("data/swot") == "https://tidemark.fyi/data/swot"


def test_a_screen_computes_under_building_until_a_graph_starts_then_counts_its_nodes(
    screened: Callable[..., Screen]
):
    """
    Asserts that a screen computing a graph opens its bar under `Building`
    with no count, and that the hook it yields turns the step into
    `Computing` once the graph starts, counting toward every node on the
    run's path and one more as each node is computed.
    """
    with screened().computing() as hook:
        building = [(task.description, task.total) for task in hook.bar.tasks]
        hook.run_before_graph_execution(execution_path=["catalog", "stations"])
        hook.run_before_node_execution()
        hook.run_after_node_execution()
        hook.run_after_graph_execution()
        computing = [
            (task.description, task.total, task.completed) for task in hook.bar.tasks
        ]

    assert building == [("Building", None)]
    assert computing == [("Computing", 2, 1)]


@mark.parametrize("seconds", [0, 0.7, 3.1])
def test_each_cell_of_water_is_tinted_by_the_surface_either_side_of_it(
    seconds : float,
    water   : Callable[..., Water]
):
    """
    Asserts that each cell of a full channel is tinted by where its own
    height sits in its swing and by how the surface rises from the cell
    behind it to the cell ahead of it.
    """
    poured  = water(share=1, time=seconds)
    heights = [
        poured.surface(cell, Water.CELLS, 29) for cell in range(-1, Water.CELLS + 1)
    ]

    assert [style for _, style in poured.filling(Water.CELLS)] == [
        poured.tinted(
            cell,
            29,
            (heights[cell + 1] - Water.STILL) / Water.SWING,
            (heights[cell + 2] - heights[cell]) / 2
        )
        for cell in range(Water.CELLS)
    ]


@mark.parametrize(
    "status, color",
    [
        param(Status.FAILURE, "apricot-ink", id="failure"),
        param(Status.FINISHED, "seacaller", id="finished"),
        param(Status.GUIDE, "ube", id="guide"),
        param(Status.NOTICE, "cashmere-ink", id="notice"),
        param(Status.UNCHANGED, "muted-ink", id="unchanged"),
        param(Status.UNDERWAY, "toronto", id="underway")
    ]
)
def test_each_kind_of_status_word_prints_bold_in_its_own_color(
    coded  : Callable[[str], str],
    color  : str,
    drawn  : Drawn,
    status : Status
):
    """
    Asserts that a status word prints bold in the color its kind takes, its
    padding in the gutter and all: a failure in the apricot ink, a finished
    step in Seacaller, the Read and Next lines in Ube, a notice in the
    cashmere ink, a step that found nothing new in the muted ink, and a step
    under way in Toronto.
    """
    shown = drawn(indented("x", status=status, word="Word"), terminal=True)

    assert f"1;38;2;{coded(color)}m{'Word':>9}" in shown


def test_a_screen_draws_no_bar_for_a_step_with_nothing_to_count(
    monkeypatch : MonkeyPatch,
    screened    : Callable[..., Screen]
):
    """
    Asserts that a tracked step whose total is 0 yields nothing and opens no
    bar, even on an interactive terminal.
    """
    bar = MagicMock()
    monkeypatch.setattr(Screen, "bar", bar)
    tracked = screened(interactive=True).track(
        iter(()),
        total = 0,
        unit  = Unit.PASS,
        word  = "Fetching"
    )

    assert list(tracked) == []
    bar.assert_not_called()


def test_a_screen_prints_notices_with_their_items_aligned(styled: Terminal):
    """
    Asserts that a screen prints each notice on a line of its own beside the
    stripe, the reasons lined up after the longest item, and nothing where
    the rebuild noticed nothing.
    """
    console = styled.console(file=StringIO(), width=80)
    screen  = Screen(console=console, errors=console)
    screen.noted([])
    screen.noted(
        [
            Notice(item="RKL", reason="sensor unread"),
            Notice(item="BOOTHBAY", reason="apart")
        ]
    )

    assert [line.rstrip() for line in console.file.getvalue().splitlines()] == [
        "   Notice ▌ RKL      sensor unread", "   Notice ▌ BOOTHBAY apart"
    ]


def test_a_screen_tracks_each_item_it_is_handed(screened: Callable[..., Screen]):
    """
    Asserts that a tracked step yields each item in turn, whether its bar
    draws or not.
    """
    tracked = screened().track(iter("abc"), total=3, unit=Unit.PASS, word="Fetching")

    assert list(tracked) == ["a", "b", "c"]


@mark.parametrize(
    "width, total, cells",
    [
        param(80, None, 30, id="80 building"),
        param(80, 37, 30, id="80 computing"),
        param(60, None, 30, id="60 building"),
        param(60, 37, 25, id="60 computing")
    ]
)
def test_a_bar_keeps_its_word_count_and_time_whole_on_a_narrow_terminal(
    cells    : int,
    screened : Callable[..., Screen],
    total    : int | None,
    width    : int
):
    """
    Asserts that a bar's row keeps its word, its count, and its time whole
    and the time at the same column whether or not the step has a count, the
    wave 30 cells wide where the row fits and giving up the cells a narrow
    terminal leaves it short, once the count's slot has narrowed to the
    count, with no cell cut to an ellipsis.
    """
    screen = screened(width=width)

    with screen.bar(Unit.NODE) as drawn:
        drawn.add_task("Computing", completed=32, total=total)
        screen.console.print(drawn.get_renderable())

    row  = screen.console.file.getvalue().rstrip("\n")
    word = row.split()

    assert "…" not in row
    assert len(row) == min(width, 71)
    assert len(word[1]) == cells
    assert [word[0], *word[2:]] == [
        "Computing",
        *(["32", "of", "37", "nodes"] if total else []),
        "0:00:00"
    ]


@mark.parametrize(
    "verbose, shown",
    [
        param(True, ["a line a step wrote", "a warning"], id="verbose"),
        param(False, ["a warning"], id="quiet")
    ]
)
@mark.usefixtures("logged")
def test_a_screen_shows_the_steps_lines_where_verbose_and_every_warning_regardless(
    screened : Callable[..., Screen],
    shown    : list[str],
    verbose  : bool
):
    """
    Asserts that a screen prints loguru's lines on its error console, the
    lines the analysis steps write only where it is `verbose` and every
    warning whether it is or not.
    """
    screen = screened(verbose=verbose)
    screen.listen()
    logger.debug("a line a step wrote")
    logger.warning("a warning")
    logger.complete()

    assert said(screen.errors.file.getvalue().splitlines()) == shown


@mark.usefixtures("logged")
def test_a_screen_writes_each_log_line_with_its_time_to_the_millisecond_and_no_zone(
    screened: Callable[..., Screen]
):
    """
    Asserts that a screen prints each log line as loguru 0.7.3's default
    format writes it, the time to the millisecond with no zone, then the
    level padded to eight, the place that logged it, and the message.
    """
    screen = screened()
    screen.listen()
    logger.warning("a warning")
    logger.complete()

    assert fullmatch(
        (
            r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3} \| "
            r"WARNING  \| \S+:\S+:\d+ - a warning"
        ),
        screen.errors.file.getvalue().removesuffix("\n")
    )


@mark.parametrize(
    "terminal, no_color, escaped",
    [
        param(True, "", True, id="terminal"),
        param(True, "1", False, id="NO_COLOR"),
        param(False, "", False, id="no color system")
    ]
)
@mark.usefixtures("logged")
def test_a_screen_colors_its_log_lines_where_its_error_console_writes_colors(
    escaped     : bool,
    monkeypatch : MonkeyPatch,
    no_color    : str,
    screened    : Callable[..., Screen],
    terminal    : bool
):
    """
    Asserts that the log lines a screen prints on its error console carry
    the escape codes of their colors where that console writes colors, and
    none where `NO_COLOR` is set or the console finds no color system, as on
    a pipe or under `TERM=dumb`.
    """
    monkeypatch.setenv("NO_COLOR", no_color)
    screen = screened(terminal=terminal)
    screen.listen()
    logger.warning("a warning")
    logger.complete()

    assert ("\x1b[" in screen.errors.file.getvalue()) == escaped


@mark.parametrize("interactive", [True, False], ids=["terminal", "pipe"])
@mark.usefixtures("logged")
def test_a_line_logged_while_a_bar_draws_shows_beneath_it_then_prints_once_it_clears(
    interactive : bool,
    screened    : Callable[..., Screen],
    styled      : Terminal,
    subtests    : Subtests
):
    """
    Asserts that a line logged while a bar draws shows beneath the bar in
    loguru's colors, even where the error console writes none, and prints
    on the error console once the bar clears, ahead of a line logged after
    it, and that where no bar draws, the line prints on the error console as
    it arrives.
    """
    screen = replace(
        screened(interactive, verbose=True),
        errors = styled.console(file=StringIO(), width=80)
    )
    screen.listen()

    with screen.bar(Unit.PASS) as drawn:
        logger.debug("a line a step wrote")
        logger.complete()
        beneath = [line.plain for line in [*drawn.get_renderables()][1:]]

    logger.debug("a line written once the bar cleared")
    logger.complete()

    assert [line.endswith("a line a step wrote") for line in beneath] == (
        [True] if interactive else []
    )

    for line in drawn.held:
        with subtests.test(line=line.plain):
            assert line.spans

    assert said(screen.errors.file.getvalue().splitlines()) == [
        "a line a step wrote", "a line written once the bar cleared"
    ]


@mark.usefixtures("logged")
def test_a_warning_a_worker_raises_shows_beneath_the_bar(
    screened: Callable[..., Screen]
):
    """
    Asserts that once a command routes the warnings Python shows, as its
    screen has it do, a warning a worker of the pool `pool` opens raises
    while a bar draws shows beneath the bar, naming its category.
    """
    screen = screened(interactive=True)
    route()
    screen.listen()

    with screen.bar(Unit.PASS) as drawn, pool() as cores:
        cores.submit(warn, "a warning a worker raised", UserWarning).result()
        logger.complete()
        beneath = [line.plain for line in [*drawn.get_renderables()][1:]]

    assert said(beneath) == ["UserWarning: a warning a worker raised"]


def test_a_screen_writes_the_time_since_it_opened_as_rich_writes_a_steps(
    monkeypatch : MonkeyPatch,
    screened    : Callable[..., Screen]
):
    """
    Asserts that a screen writes the time since the command started in
    hours, minutes, and seconds, as Rich's own elapsed column writes a
    step's, on a clock standing 3,725 seconds past the start.
    """
    monkeypatch.setattr(screens, "monotonic", lambda: 3_725.0)

    assert screened(started=0).taken == "1:02:05"


def test_a_total_row_sets_the_time_taken_at_the_right_of_its_last_column(drawn: Drawn):
    """
    Asserts that the total a fetch closes on sets the time the command took
    right-aligned in the last column, under the right edge of its name.
    """
    sheet = Sheet(heads=("gauge", "fetched", "from", "to"), widths=(12, 9, 10, 10))
    head, _, total = drawn(
        indented(sheet),
        indented(sheet.row(Item(count=120_066, label="data/gauges/"), taken="0:00:04"))
    ).splitlines()

    assert total.rstrip().endswith(f"120,066{' ' * 19}0:00:04")
    assert len(total.rstrip()) == head.index("to") + 10


def test_the_names_of_a_sheet_are_toronto_over_a_rule_in_the_muted_ink(
    coded : Callable[[str], str],
    drawn : Drawn
):
    """
    Asserts that a sheet's column names print bold in Toronto above a rule
    in the muted ink, with no ground behind them.
    """
    names, rule = drawn(Sheet(heads=("table", "rows")), terminal=True).splitlines()

    assert f"1;38;2;{coded('toronto')}m" in names
    assert f"38;2;{coded('muted-ink')}m──" in rule
    assert "48;" not in names


def test_the_water_at_the_front_rises_by_the_share_of_its_cell_it_covers(
    water: Callable[..., Water]
):
    """
    Asserts that the cell at the front of the water rises only as far as the
    share of it the water covers, a twentieth of a cell standing one eighth
    high, while the whole cell behind it stands at its full height.
    """
    cells = list(water(share=10.05 / Water.CELLS, time=0).filling(Water.CELLS))

    assert cells[10][0] == Water.BLOCKS[1]
    assert cells[10][1] != "bed"
    assert Water.BLOCKS.index(cells[9][0]) > 1


def test_the_wave_rolls_waves_along_the_bed_where_a_step_has_no_count(
    drawn   : Drawn,
    palette : Palette,
    tasked  : Callable[..., Task]
):
    """
    Asserts that a step with no count draws a group of waves above the flat
    bed, every other cell of the channel left as the bed.
    """
    bar = drawn(Wave(palette).render(tasked(None, seconds=1.5))).rstrip("\n")

    assert len(bar) == Water.CELLS
    assert 0 < sum(block != Water.BLOCKS[1] for block in bar) < Water.CELLS
