"""
Pins what the SWOT tables declare about their own columns, meaning where a
granule holds each one, which flag each quality band is read from, the half
swath each cross-track distance falls in, and how the samples table rebuilds
each level's height and reads the conditions a selection sets.
"""

from common.samples import sample
from pandera.errors import SchemaError
from polars         import DataFrame, Float64, col, lit
from pytest         import Subtests, approx, mark, param, raises

from tidemark.analysis.pipeline.config import Height, Level, PipelineConfig, Quality, Surface
from tidemark.sources.gauges.frames    import KEY
from tidemark.sources.swot.exceptions  import Unattributed
from tidemark.sources.swot.frames      import CrossingSchema, CycleSchema, Half, Held, Orbit, PartSchema
from tidemark.sources.swot.frames      import PassHeightSchema, PassSchema, SampleSchema, Temporality, TrackSchema


@mark.parametrize(("band", "flag"), SampleSchema.bands().items())
def test_each_band_reads_a_bit_mask_a_part_holds_and_the_table_leaves_out(
    band : str,
    flag : str
):
    """
    Asserts that the band names a `_qual` variable a Level 2 part holds and
    the table leaves out, and takes that flag's name with `_qual` spelled
    out as `_quality`.
    """
    assert flag in SampleSchema.stored(Level.L2)
    assert flag not in SampleSchema.columns()
    assert band == flag.replace("_qual", "_quality")


@mark.parametrize(
    "name",
    [
        "dynamic_ice_flag", "ellipsoid_flattening", "ellipsoid_semi_major_axis",
        "height_cor_xover_qual", "internal_tide_hret", "ocean_tide_non_eq",
        "rain_flag", "ssh_karin_2_qual", "ssh_karin_qual",
        "ssha_karin_2", "ssha_karin_2_qual", "ssha_karin_2_quality",
        "swh_karin_qual", "swh_karin_quality"
    ]
)
def test_the_samples_table_leaves_out_what_no_step_reads(name: str):
    """
    Asserts that the samples table holds none of the columns no step reads
    and no open issue names, nor the bit mask behind each band it keeps.
    """
    assert name not in SampleSchema.columns()


@mark.parametrize(
    ("cycle_number", "nominal"),
    [(1, True), (399, True), (400, False), (578, False)]
)
def test_a_pass_from_cycle_400_on_falls_outside_the_21_day_orbit(
    cycle_number : int,
    nominal      : bool
):
    """
    Asserts that a pass counts toward the 21-day orbit up to cycle 399 and
    no further, since cycles 400 to 578 belong to the 1-day orbit SWOT flew
    first, both in a table and for a single pass.
    """
    assert DataFrame({"cycle_number": [cycle_number]}).select(
        PassSchema.nominal()
    ).item() == nominal
    assert (Orbit.flown(cycle_number) is Orbit.NOMINAL) == nominal


@mark.parametrize(
    ("cycle_number", "half", "covering"),
    [(1, "left", True), (1, None, False), (480, "right", False)]
)
def test_a_crossing_covers_its_gauge_from_a_half_swath_of_the_21_day_orbit(
    covering     : bool,
    cycle_number : int,
    half         : str | None
):
    """
    Asserts that a crossing covers its gauge where the 21-day orbit's swath
    holds the gauge in a half swath, and neither where the gauge sits in the
    gap nor where the crossing belongs to the 1-day orbit.
    """
    assert DataFrame(
        {"cycle_number": [cycle_number], "half_swath": [half]}
    ).select(CrossingSchema.covering()).item() == covering


@mark.parametrize(
    ("pass_number", "offset"),
    [(1, 0.0), (2, 3_000.0), (585, 1_752_000.0)]
)
def test_a_pass_began_its_share_of_the_cycle_after_the_cycle_did(
    offset      : float,
    pass_number : int
):
    """
    Asserts that a pass places the start of its cycle one 584th of the
    repeat period earlier for each pass flown before it, so the first pass
    began as its cycle did.
    """
    assert DataFrame({"pass_number": [pass_number]}).select(
        PassSchema.opening(lit(1_752_000.0 + offset), lit(1_752_000.0))
    ).item() == 1_752_000.0


@mark.parametrize(
    ("distance", "half"),
    [
        (-60_000.0, Half.LEFT),
        (-35_000.0, Half.LEFT),
        (-10_000.0, Half.LEFT),
        (-9_999.0, None),
        (0.0, None),
        (9_999.0, None),
        (10_000.0, Half.RIGHT),
        (35_000.0, Half.RIGHT),
        (60_000.0, Half.RIGHT),
        (60_001.0, None)
    ]
)
def test_a_distance_falls_in_the_half_swath_from_10_to_60_km_on_its_side(
    distance : float,
    half     : Half | None
):
    """
    Asserts that a cross-track distance from 10 to 60 km falls in the half
    swath on its side of the nadir track, both edges included, and one
    nearer the track or further from it falls in none.
    """
    assert DataFrame({"x": [distance]}).select(Half.of("x")).item() == half


@mark.parametrize(
    ("distance", "inland"),
    [
        (-1_000.0, True),
        (-0.001, True),
        (-0.0, True),
        (0.0, False),
        (0.001, False),
        (1_000.0, False),
        (None, None)
    ]
)
def test_a_distance_lies_landward_where_its_sign_is_negative(
    distance : float | None,
    inland   : bool | None
):
    """
    Asserts that a distance to the coast lies on the land side where its
    sign is negative, `-0.0` among them, and on the sea side from `0.0` out,
    and that a missing distance lies on neither.
    """
    assert DataFrame({"x": [distance]}, schema={"x": Float64}).select(
        SampleSchema.landward("x")
    ).item() is inland


@mark.parametrize("schema", [SampleSchema, TrackSchema])
@mark.parametrize("level", list(Level))
@mark.parametrize("kind", list(Held))
def test_the_columns_of_each_kind_come_back_sorted(
    kind   : Held,
    level  : Level,
    schema : type[PartSchema]
):
    """
    Asserts that each kind's columns come back in sorted order, so a read
    selects the variables of a part in the same order on every run.
    """
    held = schema.held(kind, level)

    assert held == sorted(held)


def selected(frame: DataFrame, **settings: object) -> dict[str, object]:
    """
    Reads the one sample `frame` holds as the selection reads it for the
    sample's level under the default settings with `settings` set.
    """
    (row,) = frame.select(
        SampleSchema.selected(PipelineConfig(**settings), Level(frame["level"].item()))
    ).to_dicts()

    return row


@mark.parametrize(
    ("schema", "named"),
    [
        param(
            SampleSchema,
            ["coastline_distance", "file", "level"],
            id = SampleSchema.__name__
        ),
        param(TrackSchema, [], id=TrackSchema.__name__)
    ]
)
def test_every_column_names_where_a_granule_of_each_level_holds_it(
    named    : list[str],
    schema   : type[PartSchema],
    subtests : Subtests
):
    """
    Asserts that a granule of each level holds a column as one kind at
    most, and that every column a read takes from no granule is one `named`
    lists, such as the level and the file a read names on every row and the
    distance to the coast staging measures.
    """
    held = {level: [*(*schema.held(kind, level) for kind in Held)] for level in Level}


    for level, columns in held.items():
        with subtests.test(level=level):
            assert sorted(columns) == sorted(set(columns))

    assert sorted({*(*columns for columns in held.values()), *named}) == sorted(
        schema.columns()
    )


@mark.parametrize(
    ("half", "edges"),
    [
        param(Half.LEFT, (-10_000, -60_000), id=Half.LEFT),
        param(Half.RIGHT, (10_000, 60_000), id=Half.RIGHT)
    ]
)
def test_a_half_swath_spans_10_to_60_km_on_the_side_its_sign_names(
    edges : tuple[int, int],
    half  : Half
):
    """
    Asserts that each half swath runs from 10 to 60 km off the nadir track,
    negative on the left as JPL D-56407 counts a cross-track distance.
    """
    assert half.edges == edges


def test_a_level_3_sample_naming_another_directory_fails_its_schema():
    """
    Asserts that a Level 3 sample whose `temporality` names a directory
    other than `forward` and `reproc`, the ones AVISO's catalog lists, fails
    the check the schema sets on that column.
    """
    with raises(SchemaError, match="temporality"):
        SampleSchema.to_schema().columns["temporality"].validate(
            DataFrame({"temporality": ["other"]})
        )


@mark.parametrize(
    ("crid", "temporality"),
    [
        param("PGD0", Temporality.REPROC, id="reprocessed"),
        param("PID0", Temporality.FORWARD, id="forward"),
        param("PXD0", None, id="other")
    ]
)
def test_a_level_2_crid_reads_as_the_temporality_its_second_letter_spells(
    crid        : str,
    temporality : Temporality | None
):
    """
    Asserts that a Level 2 `crid` reads as reprocessed where its second
    letter is `G`, as forward where it is `I`, and as nothing elsewhere.
    """
    read = DataFrame({"crid": [crid]}).select(Temporality.processed(col("crid")))

    assert read.item() == temporality


def test_a_part_missing_an_attribute_the_table_reads_is_refused_by_name():
    """
    Asserts that the attributes of a Level 3 part lacking `temporality` are
    refused with an error naming it, rather than a `KeyError`.
    """
    with raises(Unattributed, match="temporality"):
        SampleSchema.attributed(
            {"cycle_number": 1, "pass_number": 2, "product_version": "v3.0"},
            Level.L3
        )


def test_a_pass_holding_both_levels_keeps_level_3_unless_another_is_given():
    """
    Asserts a pass holding a height from both levels keeps the Level 3 row
    when no level is given, and the Level 2 row when Level 2 is.
    """
    frame = DataFrame(
        {
            "cycle_number" : [1, 1],
            "pass_number"  : [1, 1],
            "product"      : [Level.L2, Level.L3],
            KEY            : ["S", "S"]
        }
    )

    assert PassHeightSchema.preferred(frame)["product"].to_list() == [Level.L3]
    assert PassHeightSchema.preferred(
        frame,
        Level.L2
    )["product"].to_list() == [Level.L2]


@mark.usefixtures("data")
def test_a_level_2_height_adds_the_crossover_and_takes_out_the_tides_of_the_crust():
    """
    Asserts that $h_S$, the default height, adds the crossover correction
    to `ssh_karin_2` and takes out the solid Earth tide, the body pole tide,
    and the permanent tide, 30.14 mm at 45 degrees north, which the product
    leaves in it, whereas `ssh_karin` and `ssh_karin_2` add the crossover
    correction alone.
    """
    frame = DataFrame([sample(-27.0, Level.L2)]).with_columns(
        height_cor_xover = lit(0.05),
        latitude         = lit(45.0),
        pole_tide        = lit(0.002),
        solid_earth_tide = lit(0.1),
        ssh_karin        = lit(-30.0),
        ssh_karin_2      = lit(-27.0)
    )

    assert selected(frame)["height_ellipsoid"] == approx(
        -27.0 + 0.05 - 0.1 - 0.0009493 + 0.03014375
    )
    assert selected(frame, height=Height.SSH_KARIN)["height_ellipsoid"] == approx(
        -29.95
    )
    assert selected(frame, height=Height.SSH_KARIN_2)["height_ellipsoid"] == approx(
        -26.95
    )


@mark.parametrize("height", list(Height))
@mark.usefixtures("data")
def test_a_level_2_sample_without_a_good_crossover_correction_has_no_height(
    height: Height
):
    """
    Asserts that a Level 2 sample whose crossover correction a read left
    empty has no height under any `height` setting.
    """
    frame = DataFrame([sample(-27.0, Level.L2)]).with_columns(
        height_cor_xover = lit(None, Float64)
    )

    assert selected(frame, height=height)["height_ellipsoid"] is None


@mark.usefixtures("data")
def test_a_level_3_height_adds_back_every_correction_its_anomaly_removed():
    """
    Asserts that a Level 3 height adds the mean sea surface, the ocean tide,
    the atmosphere's effect, and the internal tide back onto the anomaly,
    and takes out the permanent tide, 30.14 mm at 45 degrees north.
    """
    frame = DataFrame([sample(-27.0, Level.L3)]).with_columns(
        dac             = lit(0.03),
        internal_tide   = lit(0.01),
        latitude        = lit(45.0),
        mss             = lit(-27.0),
        ocean_tide      = lit(1.5),
        ssha_unfiltered = lit(0.2)
    )

    assert selected(frame)["height_ellipsoid"] == approx(
        -27.0 + 0.2 + 1.5 + 0.03 + 0.01 + 0.03014375
    )


@mark.usefixtures("data")
@mark.parametrize(
    ("level", "ocean"),
    [(Level.L2, "ocean_tide_fes"), (Level.L3, "ocean_tide")]
)
def test_a_sample_carries_the_fes_tide_without_its_load_tide(level: Level, ocean: str):
    """
    Asserts that a sample of either level carries as `tide_fes` the ocean
    tide its level holds less the load tide.
    """
    frame = DataFrame([sample(-27.0, level)]).with_columns(
        load_tide_fes = lit(0.01),
        **{ocean: lit(0.5)}
    )

    assert selected(frame)["tide_fes"] == approx(0.49)


@mark.parametrize(
    ("level", "surface", "tide"),
    [
        param(Level.L2, "open_ocean", approx(0.49), id="level 2 over the ocean"),
        param(Level.L2, "continental_water", None, id="level 2 over a river"),
        param(Level.L3, "open_ocean", approx(0.49), id="level 3")
    ]
)
@mark.usefixtures("data")
def test_a_level_2_sample_off_open_water_carries_no_fes_tide(
    level   : Level,
    surface : str,
    tide    : object
):
    """
    Asserts that a sample of either level carries as `tide_fes` its ocean
    tide of 0.5 m less its load tide of 1 cm, and that a Level 2 sample
    whose surface type reads neither open ocean nor floating ice carries
    none, since its `ocean_tide_fes` holds the load tide alone there.
    """
    frame = DataFrame([sample(-27.0, level, load=0.01, surface=surface, tide=0.49)])

    assert selected(frame)["tide_fes"] == tide


@mark.parametrize(
    ("band", "setting", "kept"),
    [
        ("good", Quality.GOOD, True),
        ("suspect", Quality.GOOD, False),
        ("suspect", Quality.SUSPECT, True),
        ("degraded", Quality.SUSPECT, False),
        ("bad", Quality.DEGRADED, False)
    ]
)
@mark.usefixtures("data")
def test_a_level_2_sample_meets_the_quality_its_band_admits(
    band    : str,
    setting : Quality,
    kept    : bool
):
    """
    Asserts that a Level 2 sample meets the quality condition where its band
    is the one the settings name or one ranked above it.
    """
    frame = DataFrame([sample(-27.0, Level.L2, quality=band)])

    assert selected(frame, quality_flag=setting)["quality"] is kept


@mark.parametrize(
    ("flag", "kept"),
    [
        ("good", True),
        ("eclipse", True),
        ("bad_quality_coast", False),
        ("not_on_sea", False)
    ]
)
@mark.usefixtures("data")
def test_a_level_3_sample_is_good_at_the_values_the_handbook_keeps(
    flag : str,
    kept : bool
):
    """
    Asserts that a Level 3 sample meets the quality condition at a
    `quality_flag` of good or eclipse alone, whatever band the settings
    name, and carries nothing for the surface.
    """
    row = selected(
        frame        = DataFrame([sample(-27.0, Level.L3, quality=flag)]),
        quality_flag = Quality.BAD
    )

    assert row["quality"] is kept
    assert row["surface"] is None
    assert row["sample_uncertainty"] is None
    assert row["product"] == Level.L3


@mark.parametrize(
    ("distance", "settings", "kept"),
    [
        param(5_000.0, {}, True, id="no window"),
        param(
            -5_000.0,
            {"min_cross_track_m": 10_000},
            False,
            id = "inside the inner edge"
        ),
        param(-10_000.0, {"min_cross_track_m": 10_000}, True, id="on the inner edge"),
        param(60_000.0, {"max_cross_track_m": 60_000}, True, id="on the outer edge"),
        param(-61_000.0, {"max_cross_track_m": 60_000}, False, id="past the outer edge")
    ]
)
@mark.parametrize("level", list(Level))
@mark.usefixtures("data")
def test_the_cross_track_condition_keeps_a_sample_inside_the_window_on_either_side(
    distance : float,
    kept     : bool,
    level    : Level,
    settings : dict[str, int]
):
    """
    Asserts that the cross-track condition keeps a sample of either level
    whose distance from the nadir track, on either side of it, falls within
    the window, its edges included, and every sample where no window is set.
    """
    frame = DataFrame([sample(-27.0, level, cross_track=distance)])

    assert selected(frame, **settings)["track"] is kept


@mark.parametrize(
    ("coast", "setting", "kept"),
    [
        (-15_000.0, 0, True),
        (0.0, 0, True),
        (-1_000.0, 1_000, False),
        (999.0, 1_000, False),
        (1_000.0, 1_000, True)
    ]
)
@mark.parametrize("level", list(Level))
@mark.usefixtures("data")
def test_the_coast_condition_keeps_every_sample_at_zero_and_those_out_at_sea_above(
    coast   : float,
    kept    : bool,
    level   : Level,
    setting : int
):
    """
    Asserts that a coast distance of zero keeps a sample of either level on
    either side of the OpenStreetMap coastline, since its distance is signed
    negative on land, and that one above zero keeps only the samples at
    least that far out to sea.
    """
    frame = DataFrame([sample(-27.0, level, coast=coast)])

    assert selected(frame, min_coast_distance_m=setting)["coast"] is kept


@mark.parametrize(
    ("surface", "kept"),
    [
        ("open_ocean", True),
        ("continental_water", True),
        ("land", False),
        ("salted_basin", False)
    ]
)
@mark.usefixtures("data")
def test_a_level_2_sample_meets_the_surface_condition_over_a_kept_surface(
    surface : str,
    kept    : bool
):
    """
    Asserts that a Level 2 sample meets the surface condition over a surface
    type the settings keep, open ocean and continental water by default.
    """
    frame = DataFrame([sample(-27.0, Level.L2, surface=surface)])

    assert selected(frame)["surface"] is kept
    assert selected(frame, surfaces=[Surface.LAND])["surface"] is (surface == "land")


def test_a_table_missing_a_declared_column_fails_its_schema():
    """
    Asserts that a table missing a column its schema declares fails the
    schema, naming the column, rather than escaping as the error polars
    raises for a column it cannot find, which a schema that coerces would
    let through.
    """
    with raises(SchemaError, match="start"):
        CycleSchema.validate(DataFrame({"cycle_number": [1]}))
