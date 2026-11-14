"""
Pins the `tidemark catalog` command, covering what it writes and records,
what it reports under `--check` from the answers it recorded, and the status
each mode exits with.
"""

from collections.abc    import Callable
from common.cli         import Step, invoke
from common.releases    import Releasing, viewed
from importlib.metadata import version
from pathlib            import Path
from polars             import DataFrame, col, lit, read_parquet
from pytest             import MonkeyPatch, fixture, mark, param

from tidemark.site.identity.terminal      import Notice, Unit, relative
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.frames       import COOPS, KEY, StationSchema
from tidemark.sources.gauges.harmonics    import Harmonics
from tidemark.sources.gauges.responses    import Responses
from tidemark.sources.services.exceptions import Unrecorded
from tidemark.sources.services.schemas    import Fetched
from tidemark.sources.services.tapes      import Tape
from tidemark.sources.storage.releases    import Pack
from tidemark.sources.storage.store       import Store
from tidemark.sources.swot.origins        import Origins

type Assembling = Callable[[Catalog], None]


@fixture
def assembling(data: object, monkeypatch: MonkeyPatch, recorded: Path) -> Assembling:
    """
    Hands a test the means to pose what a rebuild would return, without a
    request reaching any service, through one read handed to the bar the
    command counts reads on.

    Returns:
        A function pointing `Catalog.assembled` at the catalog it is
        given and `Harmonics.assembled` at the shipped harmonics.
    """
    def point(table: Catalog):
        """
        Points `Catalog.assembled` at `table`, once `track` has handed over
        the one read, and `Harmonics.assembled` at the harmonics table the
        package ships.
        """
        monkeypatch.setattr(
            Catalog,
            "assembled",
            classmethod(
                lambda cls, shipped=None, track=iter:
                    [*track(["read"]), table][-1]
            )
        )
        monkeypatch.setattr(
            Harmonics,
            "assembled",
            classmethod(lambda cls, stations, track=iter: cls.shipped())
        )

    return point


@fixture
def stations(shipped: Path) -> DataFrame:
    """
    Reads the shipped table's rows, once `shipped` has pointed every read at
    the copy this test owns.
    """
    return Catalog.shipped().stations


@mark.parametrize(
    "dropped, expected",
    [(0, 0), (1, 1)],
    ids = ["matching", "drifted"]
)
def test_catalog_command_exits_on_whether_the_table_matches(
    assembling : Assembling,
    dropped    : int,
    expected   : int,
    stations   : DataFrame
):
    """
    Asserts that `tidemark catalog --check` exits zero when the live answer
    matches the shipped table and 1 when a station has gone from it.
    """
    assembling(Catalog(stations=stations.slice(dropped)))

    assert invoke("catalog", "--check").code == expected


@mark.parametrize("check", [param(True, id="check"), param(False, id="rebuild")])
@mark.parametrize(
    "altered, fault",
    [
        param(
            lambda table: table.with_columns(extra=lit("extra")),
            "column 'extra' not in DataFrameSchema",
            id = "extra-column"
        ),
        param(
            lambda table: table.with_columns(sensor=lit("laser")),
            "Column 'sensor' failed validator",
            id = "value"
        ),
        param(
            lambda table: table.with_columns(anchor=lit("yes")),
            "expected column 'anchor' to have type Boolean",
            id = "type"
        ),
        param(
            lambda table: table.vstack(table.head(1)),
            "columns '('station',)' not unique",
            id = "repeated"
        )
    ]
)
@mark.usefixtures("data", "recorded")
def test_a_table_failing_the_schema_is_refused_on_one_readable_line(
    altered : Callable[[DataFrame], DataFrame],
    check   : bool,
    fault   : str,
    shipped : Path
):
    """
    Asserts that a rebuild and a check both refuse a shipped table the
    schema fails, naming the table and the fault on one line without the
    schema's own dump or a traceback.
    """
    altered(read_parquet(shipped)).write_parquet(shipped)

    run = invoke("catalog", *["--check"] if check else [])

    assert run.code == 1
    assert "does not fit the schema this package declares" in run.refused
    assert fault in run.refused
    assert "<Schema Column" not in run.refused
    assert "shape:" not in run.refused


@mark.usefixtures("data", "recorded", "shipped")
def test_a_check_rebuilds_under_a_replaying_tape_and_a_rebuild_under_a_recording_one(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a check rebuilds the station table and the harmonics under
    a replaying tape, and a rebuild both under a recording tape.
    """
    seen = []

    def asked(cls: type, shipped: object = None, *, track: object) -> Catalog:
        """
        Notes whether the tape open replays, returning the table.
        """
        seen.append(Fetched.tape.replaying)

        return shipped

    def harmonized(cls: type, stations: object, *, track: object = iter) -> Harmonics:
        """
        Notes whether the tape open replays, returning the shipped
        harmonics.
        """
        seen.append(Fetched.tape.replaying)

        return cls.shipped()

    monkeypatch.setattr(Catalog, "assembled", classmethod(asked))
    monkeypatch.setattr(Harmonics, "assembled", classmethod(harmonized))
    invoke("catalog", "--check")
    invoke("catalog")

    assert seen == [True, True, False, False]


@mark.usefixtures("data", "recorded", "shipped")
def test_a_check_fails_on_a_request_the_answers_hold_nothing_for(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that a check whose rebuild asks an address the answers do not
    hold exits 1 on a line naming the address and the rebuild, as before any
    rebuild has recorded one.
    """
    def asked(cls: type, shipped: object = None, *, track: object):
        """
        Raises as a replay holding no answer for the address raises.
        """
        raise Unrecorded("https://service.test/asked")

    monkeypatch.setattr(Catalog, "assembled", classmethod(asked))

    result = invoke("catalog", "--check")

    assert result.code == 1
    assert result.refused.endswith(
        "holds no answer for https://service.test/asked · mise run data:catalog"
    )


def test_a_check_fails_on_an_answer_the_store_holds_in_other_bytes(
    assembling : Assembling,
    shipped    : Path,
    stations   : DataFrame
):
    """
    Asserts that a check stops before it reads anything where an answer the
    record names differs from the one the store holds, naming the rebuild.
    """
    assembling(Catalog(stations=stations))
    invoke("catalog")
    (Responses().directory / Tape.index).write_text("{}", encoding="utf-8")

    result = invoke("catalog", "--check")

    assert (result.code, "mise run data:catalog" in result.refused) == (1, True)


def test_a_check_seeds_the_answers_it_lacks_and_reads_them_back(
    assembling : Assembling,
    release    : Releasing,
    shipped    : Path,
    stations   : DataFrame,
    tmp_path   : Path
):
    """
    Asserts that a check missing the answers the record names seeds them
    from the release the record names, then passes, as a clone holding no
    `data/` does.
    """
    assembling(Catalog(stations=stations))
    responses = Responses()
    invoke("catalog")
    tar = Pack.CATALOG.write(
        responses.files,
        credits   = "",
        directory = tmp_path / "tars",
        root      = Store().root
    )
    responses.directory.rename(tmp_path / "moved")
    named = Origins.shipped().releases["catalog"]
    release(carried={Pack.CATALOG: tar}, skipped=())
    release.fp.register(
        ["gh", "release", "view", named, release.fp.any()],
        occurrences = 2,
        stdout      = viewed(
            carried = {Pack.CATALOG: tar},
            days    = 2,
            digest  = None,
            tag     = named
        )
    )

    assert invoke("catalog", "--check").code == 0
    assert Origins.shipped().lacking("catalog") == {}


def test_a_rebuild_declines_a_release_already_published(
    assembling : Assembling,
    release    : Releasing,
    shipped    : Path,
    stations   : DataFrame
):
    """
    Asserts that a rebuild whose answers would record a published release
    fails before it reads any service, writing nothing.
    """
    release(skipped=(version("tidemark"),))
    before = shipped.read_bytes()
    assembling(Catalog(stations=stations.slice(1)))

    result = invoke("catalog")

    assert (result.code, "whose tars lack" in result.refused) == (1, True)
    assert (shipped.read_bytes(), Origins.shipped()) == (before, Origins())


def test_a_rebuild_records_the_answers_and_the_release_they_ship_in(
    assembling : Assembling,
    shipped    : Path,
    stations   : DataFrame
):
    """
    Asserts that a rebuild records the fingerprint of the answers it kept
    under `catalog`, beside the version of the package, and that a check
    then finds every answer it recorded in the store.
    """
    assembling(Catalog(stations=stations))

    assert invoke("catalog").code == 0

    kept = Origins.shipped()

    assert (kept.catalog["catalog"], kept.releases["catalog"]) == (
        Responses().fingerprint,
        version("tidemark")
    )
    assert kept.lacking("catalog") == {}


def test_catalog_command_checks_a_gauge_it_left_out_as_drift(
    assembling : Assembling,
    stations   : DataFrame
):
    """
    Asserts that `tidemark catalog --check` reports a gauge the live answer
    left out as one the services add and exits 1, however closely every
    other gauge matches the shipped table.
    """
    assembling(Catalog(stations=stations, undeclared=["acme_tide_ME_X"]))
    result = invoke("catalog", "--check")

    assert result.code == 1
    assert result.output.splitlines() == [
        "acme_tide_ME_X is on the services and absent from the table"
    ]


def test_catalog_command_reads_under_a_bar_and_closes_on_the_folder_it_wrote(
    assembling  : Assembling,
    monkeypatch : MonkeyPatch,
    opened      : list[Step],
    shipped     : Path,
    stations    : DataFrame
):
    """
    Asserts that a rebuild counts each station it reads under `Reading`, and
    closes on `Wrote` beside the folder holding the table, above the page
    that explains the catalog.
    """
    assembling(Catalog(stations=stations))
    monkeypatch.chdir(shipped.parent.parent)
    result = invoke("catalog")

    assert opened == [("Reading", 1, Unit.STATION)]
    assert result.output.split()[:2] == ["Wrote", relative(shipped.parent)]
    assert result.unwrapped.endswith("Read tidemark.fyi/data/stations")


def test_catalog_command_reports_every_notice_above_the_drift(
    assembling : Assembling,
    stations   : DataFrame
):
    """
    Asserts that `tidemark catalog --check` prints each notice the rebuild
    gathered on a notice line above each line of drift, so a reader sees
    what the rebuild could not read from the services beside what changed,
    rather than only the exit status.
    """
    assembling(
        Catalog(
            notices = [Notice(
                item   = "Greenstream_tide_ME_BKS",
                reason = "names no datum rather than NAVD 88"
            )],
            stations = stations.slice(1)
        )
    )
    result = invoke("catalog", "--check")

    assert result.code == 1
    assert result.output.splitlines() == [
        "   Notice ▌ Greenstream_tide_ME_BKS names no datum rather than NAVD 88",
        f"{stations[KEY][0]} is in the table and absent from the services"
    ]


def test_catalog_command_writes_only_when_it_is_not_checking(
    assembling : Assembling,
    shipped    : Path,
    stations   : DataFrame
):
    """
    Asserts that a rebuild writes the assembled table in the column order
    the catalog defines, and that the check mode leaves the file exactly as
    it found it.

    The table the rebuild returns drops a station, so a write during the
    check mode changes the file. Writing the committed table back would not,
    because `write_parquet` reproduces that file as it found it.
    """
    table  = stations.slice(1)
    before = shipped.read_bytes()

    assembling(Catalog(stations=table))
    invoke("catalog", "--check")

    assert shipped.read_bytes() == before
    assert (
        f"stations.parquet {len(table)} station "
        f"{len(table) - len(table.filter(col('source') == COOPS))} neracoos"
    ) in invoke("catalog").unwrapped
    assert shipped.read_bytes() != before
    written = read_parquet(shipped)

    assert written.columns  == StationSchema.columns()
    assert len(written)     == len(table)


def test_catalog_command_writes_the_rest_beside_a_gauge_it_left_out(
    assembling : Assembling,
    shipped    : Path,
    stations   : DataFrame
):
    """
    Asserts that a rebuild whose live answer left a gauge out, since no
    vendor is declared under its prefix, still writes every other gauge and
    exits zero, printing the notice naming it on a notice line.
    """
    notice = Notice(
        item   = "acme_tide_ME_X",
        reason = "opens on 'acme', which no vendor is declared under"
    )
    table = stations.slice(1)

    assembling(Catalog(notices=[notice], stations=table, undeclared=["acme_tide_ME_X"]))
    run = invoke("catalog")

    assert run.code == 0
    assert f"Notice ▌ {notice.item} {notice.reason}" in run.unwrapped
    assert len(read_parquet(shipped)) == len(table)
