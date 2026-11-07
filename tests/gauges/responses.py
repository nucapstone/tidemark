"""
Pins `Responses`, the answers the station catalog's services gave its
last rebuild, covering the hosts it keeps and the one it holds out, what a
recording leaves behind where its block raises, how it seeds from a release,
and the trims that keep an unchanged answer's bytes the same.
"""

from common.releases import Releasing, tarred
from common.services import Answered, Answering, taped
from json            import loads
from pathlib         import Path
from pytest          import mark, param, raises

from tidemark.gauges.responses import Responses
from tidemark.gauges.schemas   import CoopsFetched, CoopsRecord, ErddapVariables, UsgsLocations
from tidemark.services.schemas import Fetched
from tidemark.services.tapes   import Tape
from tidemark.storage.releases import Pack
from tidemark.storage.store    import Store

ASKED = f"{CoopsRecord.service}/stations.json"


@mark.parametrize(
    "record, moved, kept",
    [
        param(
            UsgsLocations,
            (
                {"timeStamp": "2026-11-06T17:33:23Z"},
                {"timeStamp": "2026-11-06T17:40:38Z"}
            ),
            {"features": [{"id": "a"}]},
            id = "the time on a USGS answer"
        ),
        param(
            CoopsRecord,
            (
                {"self": "https://noaa.test/benchmarks.json"},
                {"self": "https://noaa.test/benchmarks.xml"}
            ),
            {"id": "8418150"},
            id = "the link on a CO-OPS answer"
        ),
        param(
            CoopsRecord,
            ({"stormsurge": True}, {"stormsurge": False}),
            {"id": "8418150"},
            id = "the flag on a CO-OPS answer"
        )
    ]
)
def test_an_answer_settles_without_the_members_that_move(
    kept   : dict[str, object],
    moved  : tuple[dict[str, bool | str], dict[str, bool | str]],
    record : type[Fetched]
):
    """
    Asserts that a tape keeps the same bytes of two answers apart by a
    member `moving` names, at the top of the answer and inside a block
    alike, with every other member.
    """
    first, second = (
        record.settled(Answered(body=kept | each | {"block": kept | each}))
        for each in moved
    )

    assert first == second
    assert loads(first) == kept | {"block": kept}


def test_an_information_table_settles_without_the_ranges_its_readings_move():
    """
    Asserts that a tape keeps an ERDDAP information table without its
    `actual_range` and `ancillary_variables` rows and with every other row,
    so two answers apart in either keep the same bytes.
    """
    columns = ["Row Type", "Variable Name", "Attribute Name", "Data Type", "Value"]
    datum   = ["attribute", "navd88_meters", "datum", "String", "NAVD88"]

    def answer(high: str, flags: str = "spike flat") -> Answered:
        """
        Builds the table, its water level reaching as high as `high`, its
        flags listed as `flags`.
        """
        return Answered(
            body = {
                "kept"  : True,
                "table" : {
                    "columnNames" : columns,
                    "rows"        : [
                        ["attribute", "navd88_meters", "actual_range", "double", high],
                        [
                            "attribute", "navd88_meters", "ancillary_variables",
                            "String", flags
                        ],
                        datum
                    ]
                }
            }
        )

    assert ErddapVariables.settled(answer("3.4")) == ErddapVariables.settled(
        answer("3.5", "flat spike")
    )
    assert loads(ErddapVariables.settled(answer("3.4"))) == {
        "kept"  : True,
        "table" : {"columnNames": columns, "rows": [datum]}
    }


@mark.usefixtures("data")
def test_a_recording_writes_what_its_hosts_answered_once_its_block_ends(
    answering: Answering
):
    """
    Asserts that a recording writes the manifest, the index, and the body of
    each answer from a host it names, and nothing from any other host.
    """
    answering(CoopsFetched, Answered(content=b"table"))
    answering(Fetched, Answered(content=b"page"))
    responses = Responses()

    with responses.recording():
        CoopsFetched.answered(ASKED)
        Fetched.answered("https://elsewhere.test/asked")

    assert loads((responses.directory / Tape.index).read_bytes()) == {ASKED: ""}
    assert (
        Tape.played(responses.directory)
            .body(ASKED)
            .read_bytes()
    ) == b"table"
    assert len(responses.files) == 3


@mark.usefixtures("data")
def test_a_recording_that_raises_leaves_the_answers_before_it(answering: Answering):
    """
    Asserts that a rebuild failing partway leaves the answers an earlier
    rebuild recorded as they stand.
    """
    responses = written()
    answering(CoopsFetched, Answered(content=b"table"))

    with raises(ValueError), responses.recording():
        CoopsFetched.answered(ASKED)
        raise ValueError

    assert (
        Tape.played(responses.directory)
            .body(ASKED)
            .read_bytes()
    ) == b"{}"


@mark.usefixtures("data")
def test_a_replay_reads_what_a_recording_wrote(answering: Answering):
    """
    Asserts that what a recording wrote answers the same request under
    `replaying` with no session asked.
    """
    answering(CoopsFetched, Answered(content=b"table"))
    responses = Responses()

    with responses.recording():
        CoopsFetched.answered(ASKED)

    answering(CoopsFetched)

    with responses.replaying():
        assert CoopsFetched.answered(ASKED).content == b"table"

    assert answering.calls(CoopsFetched) == []


@mark.usefixtures("data")
def test_a_recording_keeps_an_answer_without_the_members_that_move(
    answering: Answering
):
    """
    Asserts that a recording writes what `settled` reads of an answer rather
    than the body the service sent.
    """
    answering(CoopsRecord, Answered(body={"id": "8418150", "stormsurge": True}))
    responses = Responses()

    with responses.recording():
        CoopsRecord.answered(ASKED)

    assert loads(
        (
            Tape.played(responses.directory)
                .body(ASKED)
                .read_bytes()
        )
    ) == {"id": "8418150"}


@mark.usefixtures("data")
def test_a_seed_takes_the_answers_the_tar_of_the_release_named_holds(
    release  : Releasing,
    tmp_path : Path
):
    """
    Asserts that a seed from the release named moves the index and each body
    into the directory in place of an earlier tape's, beside the manifest
    the request writes, so the fingerprint reads as it read at the rebuild.
    """
    packed = tmp_path / "packed"
    held   = packed / "gauges" / "catalog"
    held.parent.mkdir(parents=True)
    responses = written(held)
    taped(held, (ASKED, b"table"), (f"{ASKED}?more", b"more"))
    tar = tarred(Pack.CATALOG, held, directory=tmp_path / "tars", root=packed)
    release(carried={Pack.CATALOG: tar})
    Store.prepare(responses.directory, responses)
    earlier = taped(responses.directory, (f"{ASKED}?gone", b"gone"))

    outcome = responses.restored("0.4.0")
    tape    = Tape.played(responses.directory)

    assert (outcome.taken, outcome.why) == (2, None)
    assert not earlier.body(f"{ASKED}?gone").exists()
    assert responses.fingerprint.digests.keys() == {
        Tape.index,
        tape.body(ASKED).name,
        tape.body(f"{ASKED}?more").name
    }


@mark.usefixtures("data")
def test_a_seed_leaves_out_a_tar_recording_other_hosts(
    release  : Releasing,
    tmp_path : Path
):
    """
    Asserts that a seed moves nothing where the tar's manifest records other
    hosts than the request does.
    """
    packed = tmp_path / "packed"
    held   = packed / "gauges" / "catalog"
    held.parent.mkdir(parents=True)
    written(held, Responses(hosts=("elsewhere.test",)))
    release(
        carried = {
            Pack.CATALOG: tarred(
                Pack.CATALOG,
                held,
                directory = tmp_path / "tars",
                root      = packed
            )
        }
    )
    responses = Responses()

    assert responses.restored("0.4.0").taken == 0
    assert Tape.played(responses.directory).kinds == {}


@mark.usefixtures("data", "release")
def test_a_seed_says_why_it_read_no_release():
    """
    Asserts that a record naming no release seeds nothing and says nothing,
    and that one naming a release `gh` cannot read says why it seeded
    nothing, writing no file.
    """
    responses = Responses()

    assert responses.restored(None) is None
    assert responses.restored("0.0.0").why
    assert responses.files == []


def test_the_credit_names_each_member_a_tar_leaves_out_of_an_answer():
    """
    Asserts that the credit the catalog's tar opens on names each member a
    recording leaves out of an answer.
    """
    cut = " ".join(credit.cut for credit in Responses.credit.each)

    assert [
        name
        for name in sorted(CoopsRecord.moving | UsgsLocations.moving)
        if f"`{name}`" not in cut
    ] == []


def test_the_tar_holds_every_service_the_credit_quotes_the_terms_of():
    """
    Asserts that `hosts` names each service the catalog's credit quotes the
    terms of.
    """
    assert Responses().hosts == (
        "api.tidesandcurrents.noaa.gov", "api.waterdata.usgs.gov", "data.neracoos.org",
        "geodesy.noaa.gov", "tidesandcurrents.noaa.gov", "vdatum.noaa.gov"
    )


def written(
    directory : Path | None      = None,
    responses : Responses | None = None
) -> Responses:
    """
    Writes the manifest and one answer of `responses`, or else of the
    default `Responses`, into its directory, or the same files under
    `directory`.

    Returns:
        The request they record.
    """
    responses = responses or Responses()
    held      = directory or responses.directory
    Store.prepare(held, responses)
    taped(held, (ASKED, b"{}"))

    return responses
