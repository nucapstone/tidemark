"""
Pins `Products`, covering the store it draws the products of, the samples it
keeps of each and the step of color each falls in, and what the page's table
and the document the site reads hold. Every value is made up.
"""

from common.samples import sample, written
from functools      import partial
from polars         import DataFrame, col, lit
from pytest         import fixture, mark, param

from tidemark.analysis.geodesy.sphere  import Position
from tidemark.analysis.pipeline.config import Level, Variant
from tidemark.sources.gauges.catalog   import Catalog
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.swot.products    import Painted, Product, Products, Spots
from tidemark.sources.swot.samples     import Samples

pytestmark = [mark.reads("pyproject.toml"), mark.usefixtures("shelved")]

SIZES = {"expert": 300_000, "level3": 5_180_000, "unsmoothed": 3_020_000}
"""
The size in bytes of the part written for each fetch of `Samples`.
"""


@fixture
def later() -> float | None:
    """
    Places the one Level 3 sample of a second pass this many meters north of
    the gauge, or writes no second pass where a case sets nothing.
    """
    return None


@fixture
def stored(catalog: Catalog, data: object, later: float | None) -> Samples:
    """
    Writes one pass over the gauge in each product's own file, beside one
    part of each, where each file also holds a sample its own flags leave
    out. A second pass, where `later` places one, gives the same height from
    one more usable sample, so it ranks first.
    """
    gauge = Position(
        *(
            catalog.stations.filter(col(KEY) == Products.STATION)
                   .select("latitude", "longitude")
                   .row(0)
        )
    )
    posed  = partial(sample, gauge=gauge)
    level2 = partial(posed, level=Level.L2)
    level3 = partial(posed, height=-24.0, level=Level.L3)

    files = [
        [
            level2(-23.9, quality="bad") | {"file": Variant.EXPERT},
            level2(-23.9, surface="land") | {"file": Variant.EXPERT}
        ],
        [
            level2(-24.7, azimuth=0.0, seconds=0.0),
            level2(-24.2, azimuth=90.0, seconds=1.0),
            level2(-24.0, azimuth=180.0, seconds=2.0),
            level2(-23.8, azimuth=270.0, seconds=3.0),
            level2(-23.0, azimuth=45.0, seconds=4.0),
            level2(-24.0, azimuth=90.0, meters=8_000.0, seconds=5.0),
            level2(-30.0, azimuth=0.0, quality="bad", seconds=6.0),
            level2(-30.0, azimuth=0.0, seconds=7.0, surface="land")
        ],
        [
            level3(azimuth=0.0) | {"ssha_unfiltered": 0.1},
            level3(azimuth=90.0, quality="bad") | {"ssha_unfiltered": 0.1}
        ]
    ]

    if later is not None:
        again = partial(posed, cycle_number=30)
        files[0].append(
            again(-23.9, Level.L2, quality="bad") | {"file": Variant.EXPERT}
        )
        files[1].extend(
            again(-24.0, Level.L2, azimuth=60.0 * k, seconds=float(k)) for k in range(6)
        )
        files[2].append(again(-24.0, Level.L3, meters=later) | {"ssha_unfiltered": 0.1})

    for samples in files:
        written(
            DataFrame(samples).with_columns(
                cross_track_distance = lit(40_000.0) + col("time").rank("dense")
            )
        )

    table = Samples.over(catalog)

    for name, size in SIZES.items():
        fetch = getattr(table, name)
        fetch.directory.mkdir(exist_ok=True, parents=True)
        (fetch.directory / "part.nc").write_bytes(bytes(size))

    return table


def drawn(catalog: Catalog) -> Products | None:
    """
    Draws the products out of the store as it stands.
    """
    return Products.drawn(catalog)


@mark.parametrize(
    ("index", "steps"),
    [
        param(0, [6], id="expert"),
        param(1, [0, 3, 5, 7, 10], id="unsmoothed"),
        param(2, [6], id="level 3")
    ]
)
@mark.usefixtures("stored")
def test_each_product_keeps_its_own_flags_samples_in_their_own_steps(
    catalog : Catalog,
    index   : int,
    steps   : list[int]
):
    """
    Asserts that each product draws its samples from its own file, the Level
    2 ones over water, the Unsmoothed ones in an admitted band alone, and
    the Level 3 ones where its flag reads good, each in the step its own
    value falls in about the middle of its level, and none past the widest
    map.
    """
    assert drawn(catalog).products[index].samples.step == steps


@mark.usefixtures("stored")
def test_the_products_name_the_pass_and_its_middle(catalog: Catalog):
    """
    Asserts that the products name the gauge's pass, take the median of
    every Unsmoothed sample within the example's radius as the middle of the
    Level 2 scale, whether or not the map reaches it, and place each sample
    in whole meters.
    """
    products = drawn(catalog)
    samples  = products.products[1].samples

    assert (products.cycle, products.number, products.middle) == (29, 214, -24.0)
    assert (samples.east[1], samples.north[1]) == (1000, 0)


@mark.parametrize(
    ("later", "cycle"),
    [param(1_000.0, 30, id="on the map"), param(8_000.0, 29, id="past the map")]
)
@mark.usefixtures("stored")
def test_the_nearest_pass_with_every_product_on_the_map_is_drawn(
    catalog : Catalog,
    cycle   : int
):
    """
    Asserts that the pass ranking first is drawn where each product holds a
    sample on the narrowest map, and passed over for the next where its one
    Level 3 sample lies past that map's edge, though within the example's
    radius.
    """
    assert drawn(catalog).cycle == cycle


def test_a_map_reaches_a_sample_on_its_edge_and_none_past_it():
    """
    Asserts that the narrowest map keeps a sample on its edge, whether east
    or north, and leaves out one a tenth of a meter past either edge.
    """
    edge   = [Products.NARROWEST[0] / 2, Products.NARROWEST[1] / 2]
    places = DataFrame(
        {
            "east"  : [edge[0], edge[0] + 0.1, 0.0, 0.0],
            "north" : [0.0, 0.0, -edge[1], -edge[1] - 0.1]
        }
    )

    assert places.filter(Products.reaching(Products.NARROWEST)).rows() == [
        (edge[0], 0.0),
        (0.0, -edge[1])
    ]


@mark.usefixtures("stored")
def test_a_catalog_without_the_gauge_draws_none(catalog: Catalog):
    """
    Asserts that a catalog no longer holding the gauge `STATION` names draws
    nothing, though the store holds a pass over it.
    """
    assert drawn(
        catalog = Catalog(
            stations = catalog.stations.filter(col(KEY) != Products.STATION)
        )
    ) is None


@mark.usefixtures("stored")
def test_a_level_2_sample_over_half_a_step_from_level_3_stands_alone(catalog: Catalog):
    """
    Asserts that the lone samples leave out the Unsmoothed sample at the one
    Level 3 sample drawn, keep the four others the map reaches, and the one
    beside a Level 3 sample its flag does not read good among them.
    """
    lone = drawn(catalog).lone

    assert list(zip(lone.east, lone.north)) == [
        (1000, 0),
        (0, -1000),
        (-1000, 0),
        (707, 707)
    ]


@mark.parametrize("lost", SIZES)
def test_a_store_holding_no_part_of_a_product_draws_none(
    catalog : Catalog,
    lost    : str,
    stored  : Samples
):
    """
    Asserts that a store lacking the parts of any one product draws nothing.
    """
    directory = getattr(stored, lost).directory
    (directory / "part.nc").rename(directory / "part.held")

    assert drawn(catalog) is None


@mark.parametrize("rows", SIZES)
def test_a_pass_holding_no_sample_of_a_product_draws_none(
    catalog : Catalog,
    rows    : str,
    stored  : Samples
):
    """
    Asserts that a store whose pass holds no sample of any one product draws
    nothing, as in a clone that fetched Level 2 alone.
    """
    fetch = getattr(stored, rows)
    path  = stored.folder() / f"{fetch.level}-{fetch.variant}.parquet"
    path.rename(path.with_suffix(".held"))

    assert drawn(catalog) is None


@mark.usefixtures("data")
def test_a_store_holding_no_pass_at_the_gauge_draws_none(catalog: Catalog):
    """
    Asserts that a clone that fetched no pass draws nothing.
    """
    assert drawn(catalog) is None


@mark.usefixtures("stored")
def test_the_table_sets_each_product_beneath_its_caption(catalog: Catalog):
    """
    Asserts that the table names each product's service, grid, and reach
    beside the mean size of its parts in megabytes.
    """
    caption, _, table = drawn(catalog).table.partition("\n\n")

    assert caption.endswith("the mean of the parts the store holds.")
    assert table.splitlines()[2:] == [
        "| Level 2 Expert | *PO.DAAC's OPeNDAP service* | 2 km | 50 km "
        "| *About 0.3 MB* |",
        "| Level 2 Unsmoothed | *PO.DAAC's OPeNDAP service* | 250 m | 10 km "
        "| *About 3.0 MB* |",
        "| Level 3 Unsmoothed | *AVISO's DAP2 service* | 250 m | 10 km "
        "| *About 5.2 MB* |"
    ]


@mark.usefixtures("stored")
def test_the_document_writes_no_value_of_a_sample(catalog: Catalog):
    """
    Asserts that the document gives each sample's place and its step alone,
    beside the span, the steps, and the views its colors and its maps take.
    """
    document = drawn(catalog).document

    assert (
        document["narrowest"],
        document["span"],
        document["steps"],
        document["view"]
    ) == (Products.NARROWEST, Products.SPAN, Products.STEPS, Products.VIEW)
    assert set(Spots.model_fields) == set(document["lone"]) == {"east", "north"}

    for product in document["products"]:
        assert set(product) == set(Product.model_fields)
        assert set(product["samples"]) == set(Painted.model_fields)


@mark.parametrize(
    ("meters", "spelled"),
    [(250, "250 m"), (999, "999 m"), (1000, "1 km"), (2500, "2.5 km")]
)
def test_a_distance_is_spelled_in_kilometers_from_one_up(meters: int, spelled: str):
    """
    Asserts that a distance is written in meters below a kilometer.
    """
    assert Product.spelled(meters) == spelled


@mark.parametrize(
    ("off", "step"),
    [
        (-5.0, 0),
        (-0.6, 0),
        (-0.061, 4),
        (0.0, 5),
        (0.059, 5),
        (0.061, 6),
        (0.6, 10),
        (5.0, 10)
    ]
)
def test_a_value_falls_in_the_nearest_step_of_the_scale(off: float, step: int):
    """
    Asserts that a value falls in the step whose middle is nearest it, the
    first at the scale's foot and the last at its head, with every value
    past either end held there.
    """
    assert DataFrame({"off": [off]}).select(
        Products.stepped(col("off"))
    ).item() == step


@mark.parametrize(
    ("east", "north", "kept"),
    [
        (5_250, 0, True),
        (5_251, 0, False),
        (-5_250, 2_750, True),
        (0, 2_751, False),
        (0, -2_751, False)
    ]
)
def test_the_map_keeps_a_sample_one_grid_step_past_its_edge(
    east  : int,
    kept  : bool,
    north : int
):
    """
    Asserts that a sample a grid step past the widest map is kept, since its
    cell reaches into the map, and one a meter further is not.
    """
    frame = DataFrame({"east": [float(east)], "north": [float(north)]})

    assert Products.viewed(frame, 250).rows() == [(east, north)] * kept
