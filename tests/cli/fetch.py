"""
Pins `tidemark fetch swot`, covering the passes it lists, the ones it
downloads and the ones it keeps, the login it reads, the table it writes,
and each refusal it exits 1 with.
"""

from collections.abc        import Callable
from common.cli             import invoke
from common.granules        import Harmony, listed
from earthaccess.exceptions import LoginAttemptFailure, LoginStrategyUnavailable
from importlib              import import_module
from pytest                 import MonkeyPatch, fixture
from types import SimpleNamespace

from tidemark.storage.cache import Store
from tidemark.swot.schemas  import Granule, Listing

ARGV = ("fetch", "swot", "--span.start", "2025-03-04", "--span.end", "2025-03-06")


@fixture
def granules() -> list[Granule]:
    """
    Lists the two passes the search lists in every case below that lists
    any.
    """
    return listed(214, 242)


@fixture
def listing(
    data        : Store,
    granules    : list[Granule],
    monkeypatch : MonkeyPatch
) -> Callable[..., None]:
    """
    Answers the search with the passes given, the two in `granules` unless
    a case names others, so no case reaches Earthdata, with every fetch
    landing under the test's own data root.

    Returns:
        A function setting what the search lists.
    """
    def answer(listed: list[Granule] | None = None):
        """
        Makes the search list `listed`, or `granules` when nothing is given.
        """
        found = granules if listed is None else listed
        monkeypatch.setattr(
            Listing,
            "searched",
            classmethod(lambda cls, subset: cls(found))
        )

    answer()

    return answer


@fixture
def supplying(monkeypatch: MonkeyPatch) -> Callable[[Callable], None]:
    """
    Points the login each source supplies at a stand-in for
    `earthaccess.login`, reached through the module `tidemark.cli.login`
    names, since the package's own `login` attribute is the command.

    Returns:
        A function taking the stand-in.
    """
    def point(answer: Callable):
        """
        Makes every source answer the way `answer` does.
        """
        monkeypatch.setattr(import_module("tidemark.cli.login"), "authenticate", answer)

    return point


@fixture
def harmony(
    granules    : list[Granule],
    monkeypatch : MonkeyPatch,
    supplying   : Callable[[Callable], None]
) -> Callable[..., Harmony]:
    """
    Points the command at a stand-in Harmony client and a login that
    Earthdata accepts.

    Returns:
        A function building the stand-in, which returns a subset for the
        granules whose ids it is given, or for every one when given none.
    """
    def serve(returned: list[str] | None = None) -> Harmony:
        """
        Builds the stand-in the command's client becomes.
        """
        client = Harmony(granules, returned)
        monkeypatch.setattr("tidemark.cli.fetch.Client", lambda token: client)

        return client

    supplying(lambda strategy: SimpleNamespace(token={"access_token": "token"}))

    return serve


def test_fetching_again_keeps_every_pass_without_logging_in(
    data      : Store,
    harmony   : Callable[..., Harmony],
    listing   : Callable[..., None],
    supplying : Callable[[Callable], None]
):
    """
    Asserts that a second fetch of the same span downloads nothing and reads
    no login, since every listed pass is already present.
    """
    harmony()
    invoke(*ARGV)
    supplying(unavailable)

    result = invoke(*ARGV)

    assert result.code == 0
    assert (
        "downloading 0 and keeping 2 already present, and wrote 12 samples"
        in result.unwrapped
    )


def test_fetching_downloads_every_listed_pass_and_writes_their_samples(
    data     : Store,
    granules : list[Granule],
    harmony  : Callable[..., Harmony],
    listing  : Callable[..., None]
):
    """
    Asserts that a first fetch downloads both passes into the span's
    directory and writes their samples beside them.
    """
    harmony()
    result  = invoke(*ARGV)
    fetched = data.root / "swot" / "SWOT_L2_LR_SSH_EXPERT_D" / "2025-03-04--2025-03-06"

    assert result.code == 0
    assert result.unwrapped.startswith(
        "Listed 2 passes from 2025-03-04 to 2025-03-06, downloading 2 and keeping 0 "
        "already present, and wrote 12 samples to"
    )
    assert sorted(path.name for path in fetched.iterdir()) == [
        *sorted(granule.file for granule in granules),
        "manifest.json", "samples.parquet"
    ]


def test_fetching_names_the_passes_harmony_returned_nothing_for(
    granules : list[Granule],
    harmony  : Callable[..., Harmony],
    listing  : Callable[..., None]
):
    """
    Asserts that a pass Harmony returned no subset for is counted apart from
    the ones it downloaded, with the table written from the rest.
    """
    harmony([granules[0].identifier])
    result = invoke(*ARGV)

    assert result.code == 0
    assert "downloading 1 and keeping 0" in result.unwrapped
    assert result.unwrapped.endswith("where Harmony returned no subset for 1 of them")


def test_fetching_refuses_a_login_earthdata_rejects(
    listing   : Callable[..., None],
    supplying : Callable[[Callable], None]
):
    """
    Asserts that a saved login Earthdata rejects ends the fetch with one
    line carrying what Earthdata answered.
    """
    def rejected(strategy: str):
        """
        Stands in for Earthdata turning the saved login down.
        """
        raise LoginAttemptFailure(
            "Authentication with Earthdata Login failed with:\ninvalid_credentials"
        )

    supplying(rejected)
    result = invoke(*ARGV)

    assert result.code == 1
    assert result.reported.startswith(
        "NASA Earthdata rejected the saved login (invalid_credentials), so no pass was "
        "downloaded."
    )


def test_fetching_refuses_a_span_earthdata_lists_nothing_for(
    data    : Store,
    listing : Callable[..., None]
):
    """
    Asserts that a span with no pass over the box writes nothing and exits
    1, naming the span.
    """
    listing([])
    result = invoke(*ARGV)

    assert result.code == 1
    assert result.reported == (
        "NASA Earthdata lists no SWOT pass over the box from 2025-03-04 to 2025-03-06"
    )
    assert not (data.root / "swot").exists()


def test_fetching_refuses_a_span_that_ends_before_it_starts(
    data    : Store,
    listing : Callable[..., None]
):
    """
    Asserts that a span running backward is refused with the reason, before
    anything is searched or written.
    """
    result = invoke(*ARGV[:2], "--span.start", "2025-03-06", "--span.end", "2025-03-04")

    assert result.code == 1
    assert "a span ends on or after the day it starts" in result.reported
    assert not (data.root / "swot").exists()


def test_fetching_refuses_when_harmony_returns_nothing_at_all(
    data    : Store,
    harmony : Callable[..., Harmony],
    listing : Callable[..., None]
):
    """
    Asserts that a fetch left holding no subset at all writes no table and
    exits 1.
    """
    harmony([])
    result = invoke(*ARGV)

    assert result.code == 1
    assert result.reported == (
        "Harmony returned no subset for any of the 2 passes listed"
    )
    assert not list(data.root.rglob("samples.parquet"))


def test_fetching_refuses_without_a_saved_login(
    listing   : Callable[..., None],
    supplying : Callable[[Callable], None]
):
    """
    Asserts that a fetch with passes to download and no login saved exits 1
    naming the task that saves one.
    """
    supplying(unavailable)
    result = invoke(*ARGV)

    assert result.code == 1
    assert result.reported.startswith(
        "No NASA Earthdata login is saved, so no pass was downloaded. Run `mise run "
        "data:login`"
    )


def unavailable(strategy: str):
    """
    Stands in for a login source that is not set.

    Raises:
        LoginStrategyUnavailable: Always, as `earthaccess` raises it for a
                                  source it finds nothing in.
    """
    raise LoginStrategyUnavailable(strategy)
