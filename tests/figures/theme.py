"""
Pins what the chart theme guarantees, meaning that every color it sets is
one the palette carries, that a chart drawn under it takes the series in the
palette's order, that no default it leaves unset draws in black, and that
its lines, markers, axes, and figure carry the chrome the site's drawings
set.
"""

from copy                import copy
from importlib.resources import files
from matplotlib          import rcParamsDefault, rc_context
from matplotlib.axes     import Axes
from matplotlib.colors   import is_color_like, to_hex, to_rgba
from matplotlib.font_manager  import FontProperties, findfont, fontManager, ttfFontProperty
from matplotlib.ft2font       import FT2Font
from matplotlib.layout_engine import ConstrainedLayoutEngine
from matplotlib.patches       import ArrowStyle
from pathlib import Path
from pytest  import MonkeyPatch, mark, param

from tidemark.figures.theme    import Chrome, Faces, Theme
from tidemark.identity.schemas import Color, Palette


@mark.parametrize(
    "side, shown",
    [("left", True), ("bottom", True), ("right", False), ("top", False)]
)
def test_a_chart_stands_on_two_rails(axes: Axes, side: str, shown: bool):
    """
    Asserts a chart keeps its left and bottom axis lines as the rails, one
    point wide in the muted gray, and drops the top and the right.
    """
    spine = axes.spines[side]
    muted = to_rgba(Palette.shipped().colors["muted"])

    assert spine.get_visible() is shown
    assert (spine.get_linewidth(), spine.get_edgecolor()) == (1, muted)


def test_a_chart_carries_a_dotted_grid_in_the_grid_gray(axes: Axes):
    """
    Asserts each axis draws its gridlines dotted in the palette's grid gray.
    """
    grid = axes.xaxis.get_gridlines()[0]

    assert (grid.get_visible(), grid.get_linestyle(), grid.get_color()) == (
        True, ":",
        Palette.shipped().colors["grid"]
    )


def test_a_chart_sets_its_title_over_its_labels_over_its_ticks(axes: Axes):
    """
    Asserts tick values stand at 16 points, axis labels a step larger, and
    the title a step larger again in the one regular weight Young Serif
    carries, so a chart one plate wide reads at the site's column width.
    """
    axes.set(title="Water Level", xlabel="Hours")
    assert (
        axes.xaxis.get_major_ticks()[0].label1.get_fontsize(),
        axes.xaxis.label.get_fontsize(),
        axes.title.get_fontsize()
    ) == (16, 19.2, 23.04)
    assert axes.title.get_fontweight() == "normal"


def test_a_figure_is_one_plate_wide_on_the_dark_ground(axes: Axes):
    """
    Asserts the figure is 960 points wide and 540 tall, the width of
    a drawing's plate, on the dark ground, laid out by matplotlib's
    constrained layout.
    """
    figure = axes.get_figure()

    assert list(figure.get_size_inches() * 72) == [960, 540]
    assert figure.get_facecolor() == to_rgba(Palette.shipped().colors["dark"])
    assert isinstance(figure.get_layout_engine(), ConstrainedLayoutEngine)


def test_a_leader_takes_the_width_and_the_role_the_drawings_give_one(axes: Axes):
    """
    Asserts that a label drawn with the theme's leader joins its point by a
    plain line at the leader width `Chrome` declares, in the color the dark
    scheme gives the `deep` role.
    """
    theme = Theme()
    arrow = axes.annotate(
        "1.0",
        (0, 0),
        arrowprops = theme.leader,
        xytext     = (1, 1)
    ).arrow_patch

    assert arrow.get_linewidth() == Chrome().leader
    assert to_hex(arrow.get_edgecolor()) == theme.palette.shades["dark"]["deep"]
    assert isinstance(arrow.get_arrowstyle(), ArrowStyle.Curve)


def test_a_line_takes_the_trace_and_a_marker_the_open_ring(axes: Axes):
    """
    Asserts a line is drawn at the trace's width with round ends, and a
    marker as an unfilled ring at the ring's width.
    """
    (line,) = axes.plot([0, 1])
    (ring,) = axes.plot([0, 1], "o")

    assert (line.get_linewidth(), line.get_solid_capstyle()) == (2.5, "round")
    assert (ring.get_fillstyle(), ring.get_markeredgewidth()) == ("none", 1.5)


def test_a_mark_takes_the_step_the_dark_scheme_shows_a_color_in():
    """
    Asserts that `shown` reads the step of a color the dark scheme shows a
    mark in, which for toronto differs from the color itself.
    """
    theme = Theme()

    assert theme.shown("toronto") == theme.palette.shades["dark"]["toronto-shown"]
    assert theme.shown("toronto") != theme.palette.colors["toronto"]


@mark.parametrize("axis", ["xaxis", "yaxis"])
def test_each_axis_carries_the_ladder_of_ticks(axes: Axes, axis: str):
    """
    Asserts each axis carries a long tick at every labeled value and short
    ones between, each pointing in toward the chart, the ticks in Cashmere
    and the values they label in the dark scheme's quiet text.
    """
    palette = Palette.shipped()
    ruled   = getattr(axes, axis)
    major   = ruled.get_major_ticks()[0]
    minor   = ruled.get_minor_ticks()[0]

    assert (major.get_tickdir(), minor.get_tickdir()) == ("in", "in")
    assert (
        major.tick1line.get_markersize(),
        minor.tick1line.get_markersize()
    ) == (7, 4)
    assert (
        major.tick1line.get_markeredgewidth(),
        minor.tick1line.get_markeredgewidth()
    ) == (1, 0.75)
    assert (major.tick1line.get_color(), major.label1.get_color()) == (
        palette.colors["cashmere"],
        palette.shades["dark"]["quiet"]
    )


def test_a_scatter_draws_its_rings_at_the_trace_width(axes: Axes):
    """
    Asserts a scatter's markers are unfilled rings whose edges take the
    trace's width, since matplotlib draws a scatter's edges at the line
    width.
    """
    rings = axes.scatter([0, 1], [0, 1])

    assert len(rings.get_facecolor()) == 0
    assert list(rings.get_linewidths()) == [2.5]


def test_a_shipped_face_wins_over_a_copy_the_machine_has_installed(
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts the shipped Literata resolves even where the machine lists
    another copy of the family ahead of it, registering into a copy of
    matplotlib's list of fonts so the one every other test reads is left
    alone.
    """
    shipped         = files("tidemark.figures") / "fonts/literata/Literata-Regular.ttf"
    installed       = shipped.copy(tmp_path / shipped.name)
    manager         = copy(fontManager)
    manager.ttflist = [ttfFontProperty(FT2Font(str(installed))), *fontManager.ttflist]
    monkeypatch.setattr("tidemark.figures.theme.fontManager", manager)

    Faces.register.cache_clear()
    Faces.register()
    Faces.register.cache_clear()

    found = Path(
        manager.findfont(FontProperties(family="Literata"), fallback_to_default=False)
    )
    assert found == shipped


def test_every_color_the_theme_sets_is_one_the_palette_carries():
    """
    Asserts each color the theme sets, the series among them, is a color the
    palette declares, so no hex is written a second time.
    """
    params = Theme().params
    series = params["axes.prop_cycle"].by_key()["color"]
    colors = [value for key, value in params.items() if key.endswith("color")]

    assert set(colors + series) <= set(Palette.shipped().colors.values())


def test_lines_take_the_series_in_the_palette_order(axes: Axes):
    """
    Asserts each line a chart draws takes the next hue the palette's series
    names.
    """
    hexes = Palette.shipped().series_hexes

    assert [axes.plot([0, 1])[0].get_color() for _ in hexes] == hexes


def test_no_default_the_theme_leaves_draws_in_black():
    """
    Asserts every setting matplotlib draws in black by default is one the
    theme sets, so no part of a chart disappears into the dark ground.
    """
    params = Theme().params
    black  = to_rgba("black")

    assert [
        key for key, value in rcParamsDefault.items()
        if key not in params and is_color_like(value) and to_rgba(value) == black
    ] == []


def test_the_faces_run_from_the_titles_down_to_the_numerals():
    """
    Asserts the faces run in `order` from the title face down to the
    numerals, naming every kind of face once, and the dump carries that
    order beside the page Fontsource keeps for each face.
    """
    faces  = Faces()
    dumped = faces.model_dump(mode="json")

    assert [face.family for face in faces.ordered] == [
        "Young Serif", "Literata", "JetBrains Mono"
    ]
    assert sorted(faces.order) == sorted(Faces.model_fields)
    assert dumped["order"] == faces.order
    assert dumped["text"]["listing"] == "https://fontsource.org/fonts/literata"


def test_the_theme_reads_each_color_from_the_palette_it_is_given():
    """
    Asserts a palette whose dark ground differs moves the chart's ground
    with it, so the theme follows the palette rather than a copy.
    """
    shipped = Palette.shipped()
    palette = shipped.model_copy(
        update = {
            "neutrals": shipped.neutrals | {"dark": Color(hex="#000000", purpose="")}
        }
    )

    assert Theme(palette=palette).params["axes.facecolor"] == "#000000"


def test_the_theme_reads_its_widths_and_faces_from_the_records_it_is_given():
    """
    Asserts a theme given another trace width and another text face draws
    its lines and sets its words in them, so the theme follows its records
    rather than a copy.
    """
    params = Theme(chrome=Chrome(trace=3), faces=Faces(text=Faces().title)).params

    assert (params["lines.linewidth"], params["font.family"]) == (3, ["Young Serif"])


@mark.parametrize(
    "kind, css",
    [
        param("text", "Literata Variable", id="variable"),
        param("title", "Young Serif", id="static")
    ]
)
def test_each_face_takes_the_family_its_package_serves(css: str, kind: str):
    """
    Asserts a face its package serves as a variable font takes the family
    Fontsource names with `Variable` after it, and a static face its own.
    """
    assert getattr(Faces(), kind).css == css


def test_the_theme_registers_each_face_the_package_ships():
    """
    Asserts building the theme adds each face under `fonts/` to matplotlib's
    list of fonts, so every one of them resolves by its own name on a
    machine that has none of them installed.
    """
    shipped = Faces.fonts()
    names   = [FontProperties(fname=path).get_name() for path in shipped]

    with rc_context(Theme().params):
        found = [
            FontProperties(fname=findfont(name, fallback_to_default=False)).get_name()
            for name in names
        ]

    assert {str(
        path
    ) for path in shipped} <= {entry.fname for entry in fontManager.ttflist}
    assert found == names == ["JetBrains Mono", "Literata", "Young Serif"]
