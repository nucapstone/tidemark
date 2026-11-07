"""
Pins the `tidemark schedule` command, covering what it writes, what it
reports under `--check`, the published release it declines to record, and
the status each mode exits with.
"""

from collections.abc    import Callable
from common.cli         import invoke
from common.releases    import Releasing
from importlib.metadata import version
from pathlib            import Path
from pytest             import MonkeyPatch, fixture, mark, param

from tidemark.analysis.pipeline.graph import Graph
from tidemark.site.identity.terminal  import relative
from tidemark.sources.storage.store   import Fingerprint
from tidemark.sources.swot.origins    import Origins
from tidemark.sources.swot.schedule   import Schedule

type Rebuilding = Callable[[Schedule], list[Origins | None]]


@fixture
def rebuilding(monkeypatch: MonkeyPatch) -> Rebuilding:
    """
    Hands a test the means to pose what a rebuild would compute, without
    reading a fetched pass.

    Returns:
        A function pointing `Schedule.computed` at the schedule it is given,
        read back whole, as a graph whose cache keeps every table reads it,
        and handing back the list each rebuild's record lands in.
    """
    def point(live: Schedule) -> list[Origins | None]:
        """
        Points `Schedule.computed` at `live`, through a graph that computed
        no step.

        Returns:
            The record each rebuild was handed, as the rebuilds run.
        """
        handed = []
        monkeypatch.setattr(
            Schedule,
            "computed",
            classmethod(
                lambda cls, graph=None, recorded=None: handed.append(recorded) or live
            )
        )
        monkeypatch.setattr(Graph, "executed", property(lambda self: []))

        return handed

    return point


@mark.parametrize("dropped", [0, 1], ids=["matching", "drifted"])
@mark.usefixtures("scheduled")
def test_the_schedule_command_exits_on_whether_the_schedule_matches(
    dropped    : int,
    rebuilding : Rebuilding
):
    """
    Asserts that `tidemark schedule --check` exits zero when a rebuild
    matches the schedule the package ships and 1 when a look has gone from
    it, printing a line for the table that differs.
    """
    shipped = Schedule.shipped()
    rebuilding(shipped.model_copy(update={"looks": shipped.looks.slice(dropped)}))
    result = invoke("schedule", "--check")

    assert result.code == dropped
    assert ("looks holds" in result.output) == bool(dropped)


@mark.usefixtures("data")
def test_the_schedule_command_refuses_a_fetch_that_kept_no_pass(scheduled: Path):
    """
    Asserts that the command exits 1 over a clone that fetched no pass,
    printing a failure line that names the fetch to run and writing nothing,
    so a rebuild never empties the schedule the package ships.
    """
    before = (scheduled / "looks.parquet").read_bytes()
    result = invoke("schedule")

    assert result.code == 1
    assert result.reported.endswith("holds no pass · mise run data:fetch:swot")
    assert (scheduled / "looks.parquet").read_bytes() == before


def test_the_schedule_command_closes_on_the_folder_it_wrote(
    monkeypatch : MonkeyPatch,
    rebuilding  : Rebuilding,
    scheduled   : Path
):
    """
    Asserts that a rebuild closes on `Wrote` beside the folder holding the
    schedule, above the page that explains it.
    """
    rebuilding(Schedule.shipped())
    monkeypatch.chdir(scheduled.parent)
    result = invoke("schedule")

    assert result.output.split()[:2] == ["Wrote", relative(scheduled)]
    assert result.unwrapped.endswith("Read tidemark.fyi/methods/schedule")


@fixture
def handed(rebuilding: Rebuilding, scheduled: Path) -> list[Origins | None]:
    """
    Points the rebuild at the schedule the package ships.

    Returns:
        The record each rebuild was handed, as the rebuilds run.
    """
    return rebuilding(Schedule.shipped())


@mark.parametrize("flags", [("--check",), ()], ids=["checking", "writing"])
def test_the_schedule_check_alone_rebuilds_from_the_record_parts_json_holds(
    flags  : tuple[str, ...],
    handed : list[Origins | None]
):
    """
    Asserts that `tidemark schedule --check` hands its rebuild the record
    `parts.json` holds, so the rebuild reads exactly the parts it names, and
    that a rebuild writing the schedule hands it none.
    """
    invoke("schedule", *flags)

    assert handed == [Origins.shipped() if flags else None]


def test_the_schedule_command_writes_only_when_it_is_not_checking(
    rebuilding : Rebuilding,
    recorded   : Path,
    scheduled  : Path
):
    """
    Asserts that a rebuild writes the schedule it computed and closes on a
    ledger counting the looks it wrote beside the steps it computed and read
    back, and that the check mode leaves every file as it found it.
    """
    shipped = Schedule.shipped()
    looks   = shipped.looks.slice(1)
    before  = (scheduled / "looks.parquet").read_bytes()

    rebuilding(shipped.model_copy(update={"looks": looks}))
    invoke("schedule", "--check")

    assert (scheduled / "looks.parquet").read_bytes() == before
    assert not recorded.exists()
    assert (
        f"looks.parquet {len(looks):,} look due {looks['seen'].sum():,} held "
        f"computed 0 step read back {len(Schedule.model_fields)} step Read "
        "tidemark.fyi/methods/schedule"
    ) in invoke("schedule").unwrapped
    assert Schedule.shipped().looks.equals(looks)
    assert Origins.shipped().schedule.keys() == {
        Origins.folder("schedule", Schedule.parts())
    }
    assert Origins.shipped().releases == {"schedule": version("tidemark")}


@mark.usefixtures("handed")
def test_the_schedule_check_passes_at_a_later_version_than_the_record_names():
    """
    Asserts that `tidemark schedule --check` exits zero over a record naming
    a release older than the version the package carries.
    """
    Origins(releases=frozendict({"schedule": "0.0.1"})).write()

    assert invoke("schedule", "--check").code == 0


@mark.usefixtures("data", "scheduled")
def test_the_schedule_check_names_each_recorded_part_the_store_lacks_before_computing(
    monkeypatch : MonkeyPatch,
    recorded    : Path
):
    """
    Asserts that `tidemark schedule --check` exits 1 naming each part
    `parts.json` records that the store lacks, before it computes anything.
    """
    Origins(
        schedule = frozendict(
            {
                Origins.folder("schedule", Schedule.parts()): Fingerprint(
                    digests  = frozendict({"absent.nc": "0" * 64}),
                    manifest = None
                )
            }
        )
    ).write()
    monkeypatch.setattr(Schedule, "computed", None)
    result = invoke("schedule", "--check")

    assert (
        result.code,
        "absent.nc" in result.reported,
        "is missing" in result.reported
    ) == (
        1, True, True
    )


@mark.parametrize(
    "refused, code, said",
    [
        param(None, 1, f"would record release {version('tidemark')}", id="published"),
        param("HTTP 401", 0, "is taken as unpublished", id="unlisted")
    ]
)
@mark.usefixtures("handed")
def test_the_schedule_command_declines_to_record_a_published_release(
    code     : int,
    recorded : Path,
    refused  : str | None,
    released : Releasing,
    said     : str
):
    """
    Asserts that a rebuild exits 1 before writing anything where the release
    of the version the package carries has published, and goes on past a
    notice where `gh` cannot list the releases.
    """
    released(refused=refused, skipped=(version("tidemark"),))
    result = invoke("schedule")

    assert (
        result.code,
        said in f"{result.reported} {result.unwrapped}",
        recorded.exists()
    ) == (
        code, True, not code
    )


@mark.usefixtures("data", "scheduled")
def test_the_schedule_check_fails_on_a_published_release_lacking_the_parts(
    monkeypatch : MonkeyPatch,
    released    : Releasing
):
    """
    Asserts that `tidemark schedule --check` exits 1 before computing
    anything where the release `parts.json` records has published and the
    record its tag holds names other parts, naming that release.
    """
    Origins(releases=frozendict({"schedule": "0.0.1"})).write()
    tagged = Origins(
        schedule = frozendict(
            {
                "l2/expert": Fingerprint(
                    digests  = frozendict({"a.nc": "0" * 64}),
                    manifest = None
                )
            }
        )
    )
    monkeypatch.setattr(Origins, "tagged", classmethod(lambda cls, tag: tagged))
    monkeypatch.setattr(Schedule, "computed", None)
    released(skipped=("0.0.1",))
    result = invoke("schedule", "--check")

    assert (result.code, "records release 0.0.1" in result.reported) == (1, True)


@mark.usefixtures("data", "handed")
def test_the_schedule_command_rebuilds_past_a_recorded_part_the_store_lacks():
    """
    Asserts that a rebuild writing the schedule goes on where `parts.json`
    records a part the store lacks, which only `--check` fails on.
    """
    Origins(
        schedule = frozendict(
            {
                "l2/expert": Fingerprint(
                    digests  = frozendict({"absent.nc": "0" * 64}),
                    manifest = None
                )
            }
        )
    ).write()

    assert invoke("schedule").code == 0
