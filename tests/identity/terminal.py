"""
Pins what every `tidemark` command prints in the terminal, covering the
bar's wave, count, and time, the ledger a command closes on, the notice and
failure lines, and the screen that draws them.
"""

from collections.abc import Callable
from common.cli      import Drawn
from io              import StringIO
from pathlib         import Path
from pytest          import MonkeyPatch, fixture, mark, param
from rich.color      import Color
from rich.console    import Console
from rich.progress   import Task, TaskID
from time            import monotonic

from tidemark.credentials.logins import AvisoLogin
from tidemark.identity.schemas   import Palette, Terminal
from tidemark.identity.terminal import (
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
    Wave,
    documented,
    indented,
    linked,
    relative
)


@fixture(scope="module")
def palette(styled: Terminal) -> Palette:
    """
    Reads the palette the session's shipped terminal holds.
    """
    return styled.palette


@fixture
def screened() -> Callable[..., Screen]:
    """
    Hands a test the means to open a screen printing both streams to one
    console that writes into a string.

    Returns:
        A function opening the screen, its console interactive where
        `interactive` is set, with whatever else the screen takes.
    """
    def screen(interactive: bool = False, **fields: object) -> Screen:
        """
        Opens the screen.
        """
        console = Console(file=StringIO(), force_interactive=interactive)
        return Screen(console=console, errors=console, **fields)

    return screen


@fixture
def tasked() -> Callable[..., Task]:
    """
    Hands a test the means to pose a step a bar draws.

    Returns:
        A function building Rich's record of a step with the total, the count
        done, and the seconds run it is given.
    """
    def task(total: int | None, completed: int = 0, seconds: float = 0) -> Task:
        """
        Poses a step with `total`, `completed` of it done, after `seconds`.
        """
        posed = Task(TaskID(0), "Fetching", total, completed, _get_time=lambda: seconds)
        posed.start_time = 0
        return posed

    return task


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
    "total, completed, shown",
    [
        param(879, 369, "369 of 879 passes", id="many"),
        param(1, 0, "0 of 1 pass", id="one"),
        param(1_234, 5, "    5 of 1,234 passes", id="thousands"),
        param(None, 0, "", id="no count")
    ]
)
def test_a_count_names_the_share_done_in_the_width_of_its_total(
    completed : int,
    shown     : str,
    tasked    : Callable[..., Task],
    total     : int | None
):
    """
    Asserts that the count beside a bar names how much is done of the total
    in its unit, the count right-aligned in the width of the total, and that
    a step with no count leaves the slot empty.
    """
    assert Count(Unit.PASS).render(tasked(total, completed)).plain == shown


@mark.parametrize(
    "completed, water",
    [(0, 0), (10, 10), (15, 15), (30, 30)],
    ids = ["empty", "partway", "half", "full"]
)
def test_the_wave_fills_the_share_done_over_the_bed_still_ahead(
    completed : int,
    palette   : Palette,
    tasked    : Callable[..., Task],
    water     : int
):
    """
    Asserts that the wave draws as many cells of water as the share done
    fills, from the back of the channel, and the flat bed in the `bed` style
    over the rest, always 30 cells wide.
    """
    bar = Wave(palette).render(tasked(100, completed * 100 // 30, 1.5))

    assert len(bar.plain) == Wave.CELLS
    assert [str(span.style) for span in bar.spans].count("bed") == Wave.CELLS - water
    assert set(bar.plain[water:]) <= {Wave.BLOCKS[1]}


@mark.parametrize(
    "front, low, high",
    [param(29, 1.5, 5.3, id="counted"), param(None, 1, 4.5, id="no count")]
)
@mark.parametrize("seconds", [0, 0.7, 3.1])
def test_the_surface_stays_within_its_swell(
    front   : int | None,
    high    : float,
    low     : float,
    palette : Palette,
    seconds : float
):
    """
    Asserts that the water a counted step draws swings about 3.4 eighths
    high, at most 1.4 either way and 35% more where it shoals, and that the
    waves a step with no count rolls rise from a bed one eighth high to at
    most 4.5 eighths.
    """
    wave    = Wave(palette)
    heights = [wave.surface(cell, front, seconds) for cell in range(Wave.CELLS)]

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
    palette : Palette
):
    """
    Asserts that still water at the middle of its swing takes Toronto behind
    and Seacaller at its leading edge, and Toronto wherever it has no edge.
    """
    assert Wave(palette).tinted(cell, front, 0).color == Color.parse(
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
    palette : Palette
):
    """
    Asserts that water lightens from a trough to the middle of its swing and
    on to a crest, foams paler still at the top of a crest, and lightens on
    a face rising toward the front, so the light moves with the waves.
    """
    wave = Wave(palette)

    assert sum(wave.tinted(0, None, *darker).color.triplet) < sum(
        wave.tinted(0, None, *lighter).color.triplet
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


def test_a_closing_sets_the_time_taken_where_the_bar_timed_itself(
    drawn       : Drawn,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a closing heading names the folder written relative to the
    working directory and sets the time the command took at the right edge
    of the slot a step's bar timed itself in, column 71, above the ledger
    and the page that explains it.
    """
    monkeypatch.chdir(tmp_path)
    (tmp_path / "data").mkdir()
    closing = Closing(
        guide = Guide(read="sources/swot"),
        sheet = Sheet(heads=("", "count"), items=[Item(count=2, label="listed")]),
        taken = "0:01:37",
        where = tmp_path / "data",
        word  = "Fetched"
    )

    assert [line.rstrip() for line in drawn(closing).splitlines()] == [
        f"  Fetched   data/{' ' * 47}0:01:37",
        "                     count",
        f"{' ' * 12}{'─' * 14}",
        "            listed       2", "     Read   tidemark.fyi/sources/swot"
    ]


@mark.parametrize("width", [80, 120])
def test_a_fixed_sheet_narrows_its_first_column_to_fit_the_terminal(
    drawn : Drawn,
    width : int
):
    """
    Asserts that a sheet printed a row at a time keeps every fixed column
    whole on a terminal too narrow for it, folding the name in its first
    column instead, and that each row lines up under the names.
    """
    sheet = Sheet(heads=("gauge", "fetched", "from", "to"), widths=(38, 9, 10, 10))
    name  = "Hohonu_tide_Cape_Neddick_River_York_ME"
    lines = drawn(
        indented(sheet),
        indented(
            sheet.row(Item(count=40_101, label=name, rest=("2026-04-27", "2026-10-11")))
        )
    ).splitlines()

    assert lines[0].index("to") == lines[2].index("2026-10-11")
    assert "".join(line.split()[0] for line in lines[2:]) == name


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


def test_a_page_is_addressed_under_the_documentation_the_manifest_names():
    """
    Asserts that a page on the site is addressed under the `Documentation`
    address the manifest names.
    """
    assert documented("sources/swot") == "https://tidemark.fyi/sources/swot"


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
                read = "methods/graph#the-record-of-each-run"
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


@mark.parametrize(
    "target, text, opened",
    [
        param(Path("/tmp/data"), "data/", ["file:///tmp/data"], id="path"),
        param(
            "https://tidemark.fyi/methods/graph",
            "methods",
            ["https://tidemark.fyi/methods/graph"],
            id = "address"
        ),
        param(None, "listed", [], id="nothing")
    ]
)
def test_a_link_spans_its_words_alone(
    opened : list[str],
    target : Path | str | None,
    text   : str
):
    """
    Asserts that a link opens its address, a path's as a file address,
    and spans the words alone, so the spaces a column pads them with open
    nothing, and that words given no address open nothing.
    """
    assert [
        (span.start, span.end, span.style.link) for span in linked(target, text).spans
    ] == [(0, len(text), address) for address in opened]


def test_a_screen_tracks_each_item_it_is_handed(screened: Callable[..., Screen]):
    """
    Asserts that a tracked step yields each item in turn, whether its bar
    draws or not.
    """
    tracked = screened().track(iter("abc"), total=3, unit=Unit.PASS, word="Fetching")

    assert list(tracked) == ["a", "b", "c"]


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


def test_a_screen_writes_the_time_since_it_opened_as_rich_writes_a_steps(
    screened: Callable[..., Screen]
):
    """
    Asserts that a screen writes the time since the command started in
    hours, minutes, and seconds, as Rich's own elapsed column writes a
    step's.
    """
    assert screened(started=monotonic() - 3_725).taken == "1:02:05"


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
    drawn   : Drawn,
    palette : Palette
):
    """
    Asserts that a sheet's column names print bold in Toronto above a rule
    in the muted ink, with no ground behind them.
    """
    names, rule    = drawn(Sheet(heads=("table", "rows")), terminal=True).splitlines()
    toronto, muted = (
        ";".join(map(str, Color.parse(palette.colors[color]).triplet))
        for color in ("toronto", "muted-ink")
    )

    assert f"1;38;2;{toronto}m" in names
    assert f"38;2;{muted}m──" in rule
    assert "48;" not in names


def test_the_wave_rolls_waves_along_the_bed_where_a_step_has_no_count(
    palette : Palette,
    tasked  : Callable[..., Task]
):
    """
    Asserts that a step with no count draws a group of waves above the flat
    bed, every other cell of the channel left as the bed.
    """
    bar = Wave(palette).render(tasked(None, seconds=1.5)).plain

    assert len(bar) == Wave.CELLS
    assert 0 < sum(block != Wave.BLOCKS[1] for block in bar) < Wave.CELLS


@mark.parametrize("seconds", [0, 0.7, 3.1])
def test_each_cell_of_water_is_tinted_by_the_surface_either_side_of_it(
    palette : Palette,
    seconds : float
):
    """
    Asserts that each cell of a full channel is tinted by where its own
    height sits in its swing and by how the surface rises from the cell
    behind it to the cell ahead of it.
    """
    wave    = Wave(palette)
    heights = [wave.surface(cell, 29, seconds) for cell in range(-1, Wave.CELLS + 1)]

    assert [style for _, style in wave.filling(1, seconds)] == [
        wave.tinted(
            cell,
            29,
            (heights[cell + 1] - Wave.STILL) / Wave.SWING,
            (heights[cell + 2] - heights[cell]) / 2
        )
        for cell in range(Wave.CELLS)
    ]
