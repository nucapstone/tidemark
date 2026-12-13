"""
Pins `PipelineConfig`'s contract and the `Span` a series is read
over, covering:

- The `pyproject.toml` table it reads, and the precedence a typed value
  takes over that table
- The keys and the values it refuses, and the defaults it falls back to
- The bound each distance carries, and the pairs of distances that have to
  sit inside one another
- The order a box names its edges in
- What each head's source has to name and leave out, and the gauges each
  source heads
- The order a list of names has to hold
- The kebab-case spelling each field takes in the file
- The order a span's days have to run in, and the instants that bound it
- The bands a quality admits, the column each height and uncertainty names,
  and the samples each reduction keeps and the height it takes from them
"""

from common.granules import FLAGS
from common.tasks    import ManifestWriter
from contextlib      import chdir
from datetime        import UTC, date, datetime
from fnmatch         import fnmatch
from pathlib         import Path
from polars          import DataFrame, Int64
from pydantic        import TypeAdapter, ValidationError
from pytest          import MonkeyPatch, mark, param, raises

from tidemark.analysis.pipeline        import config
from tidemark.analysis.pipeline.config import Box, Days, Head, HeadSource, Height, Level, Names, PipelineConfig, Quality
from tidemark.analysis.pipeline.config import Reduction, Reference, Span, Surface, Uncertainty, Variant, read, to_kebab
from tidemark.analysis.pipeline.config import written
from tidemark.sources.storage.store    import Store
from tidemark.sources.swot.frames      import PassHeightSchema, SampleSchema


@mark.usefixtures("data")
def test_the_weighted_reduction_reading_level_3_is_refused():
    """
    Asserts that the weighted reduction is refused wherever `levels` names
    Level 3, whose samples state no random error, and kept on Level 2 alone.
    """
    assert PipelineConfig(levels=[Level.L2], reduction=Reduction.WEIGHTED).levels == [
        Level.L2
    ]

    with raises(ValidationError, match="reads Level 2 alone"):
        PipelineConfig(reduction=Reduction.WEIGHTED)


@mark.usefixtures("data")
def test_a_level_named_twice_is_refused():
    """
    Asserts that `levels` naming one level twice is reported, while each
    order of the two levels is kept.
    """
    assert PipelineConfig(levels=[Level.L2, Level.L3]).levels == [Level.L2, Level.L3]

    with raises(ValidationError, match="name a level twice"):
        PipelineConfig(levels=[Level.L2, Level.L2])


@mark.usefixtures("data")
def test_a_cross_track_window_holding_no_sample_is_refused():
    """
    Asserts that a cross-track window whose outer edge sits on or inside its
    inner edge is reported, while one that opens is kept.
    """
    assert PipelineConfig(
        max_cross_track_m = 60_000,
        min_cross_track_m = 10_000
    ).max_cross_track_m == 60_000

    with raises(ValidationError, match="holds no sample"):
        PipelineConfig(max_cross_track_m=10_000, min_cross_track_m=10_000)


@mark.usefixtures("data")
def test_a_coast_distance_reaching_the_radius_is_refused():
    """
    Asserts that a coast distance at or above the search radius is reported
    against the pair, since a sample sits within the radius of a gauge on
    the coast and so can never be further from the coast than the radius.
    """
    assert PipelineConfig(min_coast_distance_m=400, radius_m=500).radius_m == 500

    with raises(ValidationError, match="no sample can satisfy both"):
        PipelineConfig(min_coast_distance_m=500, radius_m=500)


@mark.parametrize(
    ("given", "match"),
    [
        param({"source": HeadSource.NOAA}, "NOAA names `station`", id="noaa"),
        param({"source": HeadSource.EC2015}, "EC2015 names `fitted`", id="ec2015"),
        param(
            {
                "fitted"  : (date(2025, 6, 1), date(2025, 7, 1)),
                "source"  : HeadSource.EC2015,
                "station" : "8423898"
            },
            "leaves out `station`",
            id = "both"
        ),
        param(
            {"source": HeadSource.GOMOFS, "station": "8423898"},
            "GOMOFS leaves out `station`",
            id = "gomofs"
        ),
        param(
            {"fitted": (date(2025, 6, 1), date(2025, 7, 1)), "source": HeadSource.FES},
            "FES leaves out `fitted`",
            id = "fes"
        )
    ]
)
def test_a_head_naming_what_its_source_does_not_read_is_refused(
    given : dict[str, object],
    match : str
):
    """
    Asserts that a head read from NOAA has to name its station, one read
    from EC2015 its fitted days, and neither the other's, that one read from
    GoMOFS or FES names neither, and that the default is the one the field
    declares.
    """
    assert PipelineConfig().heads == PipelineConfig.model_fields["heads"].default
    assert Head(source=HeadSource.GOMOFS).station is None

    with raises(ValidationError, match=match):
        Head.model_validate(given)


def test_a_span_ending_before_it_starts_is_refused():
    """
    Asserts that `Days` refuses a span whose last day falls before its
    first, reporting it against the field that holds the span.
    """
    with raises(ValidationError, match="ends on or after the day it starts"):
        TypeAdapter(Days).validate_python(Span(date(2026, 6, 30), date(2026, 1, 1)))


@mark.usefixtures("data")
def test_a_name_outside_the_shape_earthdata_registers_is_refused():
    """
    Asserts that a collection name carrying a character no Earthdata short
    name uses is reported against the setting.
    """
    with raises(ValidationError, match="String should match pattern"):
        PipelineConfig(collection_short_name="SWOT L2 LR SSH")


@mark.usefixtures("data")
def test_a_quality_the_product_never_publishes_is_refused():
    """
    Asserts that a flag outside the four the SWOT handbook names is reported
    against the setting.
    """
    with raises(ValidationError, match="'bad', 'degraded', 'good' or 'suspect'"):
        PipelineConfig(quality_flag="excellent")


@mark.parametrize(
    "names",
    [
        param(["ssha_karin", "ssh_karin"], id="unsorted"),
        param(["ssh_karin", "ssh_karin"], id="repeated")
    ]
)
def test_a_list_of_names_out_of_sorted_order_is_refused(names: list[str]):
    """
    Asserts that `Names` refuses a list unless it holds each name once and
    in sorted order, which a list made from a set usually does not.
    """
    with raises(ValidationError, match="each name once, in sorted order"):
        TypeAdapter(Names).validate_python(names)


@mark.parametrize("field", ["reach_m", "unsmoothed_reach_m"])
@mark.usefixtures("data")
def test_a_radius_reaching_past_the_reach_is_refused(field: str):
    """
    Asserts that a search radius wider than either distance a fetch keeps a
    sample within is reported against that distance, while a radius equal to
    both is accepted, since the fetch keeps every sample at that distance.
    """
    reaches = {"reach_m": 50_000, "unsmoothed_reach_m": 50_000}

    assert PipelineConfig(radius_m=50_000, **reaches).radius_m == 50_000

    with raises(ValidationError, match="reaches past the 40000 m a fetch keeps"):
        PipelineConfig(radius_m=50_000, **reaches | {field: 40_000})


@mark.usefixtures("data")
def test_the_default_reaches_keep_each_grid_within_the_distance_it_is_read():
    """
    Asserts that a fetch keeps the 2 km samples within 50 km and the 250
    meter samples within 10 km of a gauge by default, with the default
    radius inside both.
    """
    config = PipelineConfig()

    assert (config.reach_m, config.unsmoothed_reach_m) == (50_000, 10_000)
    assert config.radius_m <= config.unsmoothed_reach_m


@mark.parametrize(
    "field",
    ["min_coast_distance_m", "radius_m", "reach_m", "unsmoothed_reach_m"]
)
@mark.usefixtures("data")
def test_a_distance_below_zero_is_refused(field: str):
    """
    Asserts that every distance shares the bound the `Meters` alias
    declares, so a negative radius is reported where it is set rather than
    selecting no sample at all.
    """
    with raises(ValidationError, match="greater than or equal to 0"):
        PipelineConfig(**{field: -1})


@mark.parametrize(
    "field, key",
    [
        ("collection_short_name", "collection-short-name"),
        ("collection_variant",    "collection-variant"),
        ("collection_version",    "collection-version"),
        ("min_coast_distance_m",  "min-coast-distance-m"),
        ("quality_flag",          "quality-flag"),
        ("radius_m",              "radius-m"),
        ("reach_m",               "reach-m"),
        ("reference",             "reference"),
        ("unsmoothed_reach_m",    "unsmoothed-reach-m")
    ]
)
def test_field_names_carry_their_kebab_key(field: str, key: str):
    """
    Asserts that each field's alias is the kebab-case key the
    `[tool.tidemark]` table spells it with.
    """
    assert to_kebab(field)                          == key
    assert PipelineConfig.model_fields[field].alias == key


@mark.parametrize("named", ["bad", "degraded", "good", "suspect"])
@mark.usefixtures("data")
def test_each_quality_the_handbook_names_is_accepted(named: str):
    """
    Asserts that each of the four qualities the SWOT handbook names reaches
    the setting.
    """
    assert PipelineConfig(quality_flag=named).quality_flag == named


@mark.usefixtures("data")
def test_a_setting_cannot_move_once_it_is_read():
    """
    Asserts that the settings are frozen, so no step reading them can move a
    value another step has already read.
    """
    with raises(ValidationError, match="frozen"):
        PipelineConfig().radius_m = 10


def test_a_span_is_bounded_by_the_midnights_around_its_days():
    """
    Asserts that a span runs from midnight UTC at the start of its first day
    up to midnight UTC at the start of the day after its last, so a reading
    late on the last day falls inside it.
    """
    assert Span(date(2026, 3, 9), date(2026, 3, 9)).instants == (
        datetime(2026, 3, 9, tzinfo=UTC),
        datetime(2026, 3, 10, tzinfo=UTC)
    )


def test_a_span_of_one_day_is_accepted():
    """
    Asserts that `Days` accepts, unchanged, a span whose first and last day
    are the same, since a span includes both.
    """
    span = Span(date(2026, 3, 9), date(2026, 3, 9))

    assert TypeAdapter(Days).validate_python(span) == span


def test_the_box_stays_a_tuple_that_names_its_edges():
    """
    Asserts that the box unpacks positionally in the west, south, east, and
    north order `earthaccess.search_data` reads, while naming each edge, so
    the same value serves a library call and a reader.
    """
    box = Box(-71.2, 43.0, -66.8, 45.2)

    assert isinstance(box, tuple)
    assert tuple(box)  == (-71.2, 43.0, -66.8, 45.2)
    assert box.west    == -71.2
    assert box.south   == 43.0
    assert box.east    == -66.8
    assert box.north   == 45.2


@mark.usefixtures("data")
def test_a_typed_value_outranks_the_file(manifest: ManifestWriter):
    """
    Asserts that a value passed in, which is what a `--radius-m` flag
    supplies, wins over the file while the rest of the table still applies.
    """
    manifest("[tool.tidemark]\nradius-m = 250\nmin-coast-distance-m = 40\n")
    config = PipelineConfig(radius_m=1234)

    assert config.radius_m             == 1234
    assert config.min_coast_distance_m == 40


@mark.usefixtures("data")
def test_falls_back_to_the_defaults_without_a_file():
    """
    Asserts that a run finding no `pyproject.toml` beside the package's own
    `data/` takes every field's own default.
    """
    config = PipelineConfig()

    assert {name: getattr(config, name) for name in PipelineConfig.model_fields} == {
        name: field.default for name, field in PipelineConfig.model_fields.items()
    }


@mark.usefixtures("data")
def test_reads_the_table(manifest: ManifestWriter):
    """
    Asserts that a field the `[tool.tidemark]` table sets reaches the model
    and that a field the table leaves out keeps its default.
    """
    manifest('[tool.tidemark]\nradius-m = 250\nreference = "ellipsoid"\n')
    config = PipelineConfig()

    assert config.radius_m             == 250
    assert config.reference            is Reference.ELLIPSOID
    assert config.min_coast_distance_m == PipelineConfig.model_fields[
        "min_coast_distance_m"
    ].default


@mark.usefixtures("data")
def test_refuses_a_key_the_model_does_not_declare(manifest: ManifestWriter):
    """
    Asserts that `extra="forbid"` turns a misspelled or retired key in the
    table into an error rather than a silently ignored line.
    """
    manifest("[tool.tidemark]\nradius-km = 5\n")

    with raises(ValidationError, match="radius-km"):
        PipelineConfig()


@mark.usefixtures("data")
def test_a_file_is_parsed_once_however_many_models_read_it(
    manifest    : ManifestWriter,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that building a model again reads the table already parsed.
    """
    parsed = []
    source = config.PyprojectTomlConfigSettingsSource
    monkeypatch.setattr(
        config,
        "PyprojectTomlConfigSettingsSource",
        lambda cls, path: (parsed.append(path), source(cls, path))[1]
    )
    manifest("[tool.tidemark]\nradius-m = 250\n")

    assert PipelineConfig().radius_m == PipelineConfig().radius_m == 250
    assert len(parsed)               == 1


@mark.usefixtures("data")
def test_a_clone_at_another_path_is_read_for_its_own_file(
    manifest    : ManifestWriter,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Asserts that a process pointed at another clone reads that clone's
    `pyproject.toml` rather than the table parsed for the first.
    """
    manifest("[tool.tidemark]\nradius-m = 250\n")
    assert PipelineConfig().radius_m == 250

    other = tmp_path / "other"
    other.mkdir()
    (
        other / "pyproject.toml"
    ).write_text("[tool.tidemark]\nradius-m = 300\n", encoding="utf-8")
    monkeypatch.setattr(Store, "repository", classmethod(lambda cls: other))

    assert PipelineConfig().radius_m == 300


@mark.usefixtures("data")
def test_the_file_is_read_from_the_install_record(
    manifest : ManifestWriter,
    tmp_path : Path
):
    """
    Asserts that the table is read from the `pyproject.toml` beside the
    package's own `data/` rather than from the working directory, so a run
    from a subdirectory reads the same choices.
    """
    manifest("[tool.tidemark]\nradius-m = 375\n")
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()

    with chdir(elsewhere):
        assert PipelineConfig().radius_m == 375


@mark.parametrize(
    ("value", "band"),
    [
        (0, Quality.GOOD),
        (1, Quality.SUSPECT),
        (2**30 - 1, Quality.SUSPECT),
        (2**30, Quality.DEGRADED),
        (2**31 - 1, Quality.DEGRADED),
        (2**31, Quality.BAD),
        (None, None)
    ]
)
def test_a_quality_flag_falls_in_the_band_its_integer_names(
    band  : Quality | None,
    value : int | None
):
    """
    Asserts that each integer on either side of a band's edge reads as the
    band it falls in, and that a flag holding nothing reads as no band.
    """
    flag = DataFrame({"flag": [value]}, schema={"flag": Int64})

    assert flag.select(Quality.banded("flag")).item() == band


def test_the_default_height_is_the_water_surface_elevation_rebuilt_from_ssh_karin_2():
    """
    Asserts that a selection reads $h_S$ by default, rebuilt from
    `ssh_karin_2` and read in that height's quality band.
    """
    assert PipelineConfig().height == "tide_free_height"
    assert Height("tide_free_height").variable == "ssh_karin_2"


def test_the_gauges_headed_from_a_source_are_those_whose_head_reads_it():
    """
    Asserts that `headed` lists each gauge whose head reads any source it is
    given and no gauge another source reads.
    """
    config = PipelineConfig(
        heads = {
            "NWLON_8419870" : Head(source=HeadSource.NOAA, station="8423898"),
            "NWLON_8418150" : Head(
                source = HeadSource.EC2015,
                fitted = (date(2025, 6, 1), date(2025, 7, 1))
            )
        }
    )

    assert config.headed(HeadSource.NOAA) == ["NWLON_8419870"]
    assert config.headed(HeadSource.EC2015) == ["NWLON_8418150"]
    assert config.headed(HeadSource.EC2015, HeadSource.NOAA) == [
        "NWLON_8419870", "NWLON_8418150"
    ]
    assert config.headed(HeadSource.GOMOFS) == []


def test_the_gauges_nowcasted_are_those_headed_from_gomofs_then_those_scored():
    """
    Asserts that `nowcasted` lists each gauge whose head reads GoMOFS and
    then each other gauge a sweep scores, anchors before spread gauges,
    each once.
    """
    config = PipelineConfig(
        heads = {
            "NWLON_8413320"       : Head(source=HeadSource.GOMOFS),
            "Hohonu_tide_Bath_ME" : Head(source=HeadSource.GOMOFS)
        },
        scored_anchors = ["NWLON_8410140", "NWLON_8413320"],
        spread_gauges  = ["Hohonu_tide_Bath_ME", "Hohonu_tide_Machias_radar"]
    )

    assert config.scored_gauges == [
        "NWLON_8410140", "NWLON_8413320",
        "Hohonu_tide_Bath_ME", "Hohonu_tide_Machias_radar"
    ]
    assert config.nowcasted == [
        "NWLON_8413320", "Hohonu_tide_Bath_ME",
        "NWLON_8410140", "Hohonu_tide_Machias_radar"
    ]


@mark.parametrize("variant", list(Variant))
def test_each_kind_of_file_matches_only_its_own_names(variant: Variant):
    """
    Asserts that the pattern a kind of file spells matches that kind's own
    file names and none of the other three kinds'.
    """
    names = {
        kind: (
            f"SWOT_L2_LR_SSH_{kind}_039_214_20250928T164500_"
            "20250928T173545_PID0_01.nc"
        )
        for kind in Variant
    }

    assert [kind for kind, name in names.items() if fnmatch(
        name,
        variant.granules
    )] == [variant]


@mark.parametrize("member", [*Quality, *Reference], ids=str)
def test_each_band_and_reference_states_its_meaning_as_a_sentence(
    member: Quality | Reference
):
    """
    Asserts that every quality band and every reference states what it means
    as one capitalized sentence closing on a period, and that each band
    but good closes on the band JPL D-56407 reads its flags as, so a band's
    words cannot name another band's flags.
    """
    assert member.meaning[0].isupper()
    assert member.meaning.endswith(".")
    assert member in {Quality.GOOD, *Reference} or member.meaning.endswith(
        f"reads as {member}."
    )


@mark.parametrize(
    ("band", "admitted"),
    [
        (Quality.GOOD, ["good"]),
        (Quality.SUSPECT, ["good", "suspect"]),
        (Quality.DEGRADED, ["good", "suspect", "degraded"]),
        (Quality.BAD, ["good", "suspect", "degraded", "bad"])
    ]
)
def test_a_band_admits_itself_and_every_band_above_it(
    band     : Quality,
    admitted : list[str]
):
    """
    Asserts that a selection reading a band keeps that band and every band
    the product ranks above it, from good down to bad.
    """
    assert band.admitted == admitted


@mark.parametrize("height", list(Height))
def test_each_height_names_the_band_its_table_keeps_for_it(height: Height):
    """
    Asserts that each height a selection can read names a band column the
    samples table keeps of Level 2, read from that height's own quality
    flag.
    """
    assert SampleSchema.bands(Level.L2)[height.band] == f"{height.variable}_qual"


@mark.parametrize("uncertainty", list(Uncertainty))
def test_each_uncertainty_names_a_column_of_the_heights_table(uncertainty: Uncertainty):
    """
    Asserts that each uncertainty the settings can name is a column the
    heights table declares.
    """
    assert uncertainty.column in PassHeightSchema.columns()


@mark.usefixtures("data")
def test_surfaces_out_of_sorted_order_are_refused():
    """
    Asserts that the surface types are held in sorted order, each once, as
    every list of names the settings carry is.
    """
    with raises(ValidationError, match="each name once, in sorted order"):
        PipelineConfig(surfaces=[Surface.OPEN_OCEAN, Surface.CONTINENTAL_WATER])


@mark.parametrize("count", [0, 1])
@mark.parametrize("field", ["min_samples", "resamples"])
@mark.usefixtures("data")
def test_a_count_below_two_is_refused(count: int, field: str):
    """
    Asserts that the fewest samples a pass keeps and the resamples
    the bootstrap draws each refuse a count below two, the fewest
    `scipy.stats.bootstrap` gives a standard error for, and accept two.
    """
    with raises(ValidationError):
        PipelineConfig(**{field: count})

    assert getattr(PipelineConfig(**{field: 2}), field) == 2


def test_the_names_sorted_returns_are_accepted():
    """
    Asserts that `Names` accepts, unchanged, the list `sorted(...)` returns
    for a set of names.
    """
    names = sorted({"ssh_karin", "ssha_karin", "time"})

    assert TypeAdapter(Names).validate_python(names) == names


def test_the_ranking_holds_every_band_once():
    """
    Asserts the order the bands rank in holds every band exactly once, so
    neither the band a flag falls in nor the bands a page sets out leaves
    one out.
    """
    assert sorted(Quality.ranked()) == sorted(Quality)


def test_the_surfaces_are_every_meaning_the_surface_flag_declares():
    """
    Asserts that the surface types a selection can keep are exactly the
    meanings the product's surface classification flag declares.
    """
    assert {*Surface} == {*FLAGS["ancillary_surface_classification_flag"].split()}


@mark.parametrize(
    "heads",
    [
        param(
            {"NWLON_8419870": Head(source=HeadSource.NOAA, station="8423898")},
            id = "noaa"
        ),
        param(
            {
                "NWLON_8418150" : Head(
                    source = HeadSource.EC2015,
                    fitted = (date(2025, 6, 1), date(2025, 7, 1))
                ),
                "NWLON_8419870" : Head(source=HeadSource.NOAA, station="8423898")
            },
            id = "both-sources"
        )
    ]
)
def test_a_heads_mapping_reads_back_from_the_table_it_is_written_as(
    heads: dict[str, Head]
):
    """
    Asserts that the inline table a heads mapping is written as, leaving out
    each field the head holds as `None`, reads back as the same heads, and
    that a value already parsed passes through unread.
    """
    assert PipelineConfig(heads=read(written(heads))).heads == heads
    assert read(heads) is heads
