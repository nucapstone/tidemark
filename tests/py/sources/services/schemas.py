"""
Pins what every source's requests share, covering the pool every fan-out
opens, the soft limit on open files it raises for its requests, and the
fan-out sending one request for each item at once.
"""

from collections.abc     import Iterator, Sequence
from common.services     import Answering, reply
from pytest              import FixtureRequest, MonkeyPatch, fixture, mark, raises
from requests.exceptions import JSONDecodeError
from threading           import Barrier

from tidemark.sources.services         import schemas
from tidemark.sources.services.schemas import Fetched


@fixture
def limits(monkeypatch: MonkeyPatch, request: FixtureRequest) -> list[tuple[int, int]]:
    """
    Poses the process's limit on open files as the soft and hard pair a case
    names through an indirect parameter, and records each limit a pool sets
    in its place.

    Returns:
        The limits set, in the order they were set.
    """
    applied = []
    monkeypatch.setattr(schemas, "getrlimit", lambda kind: request.param)
    monkeypatch.setattr(schemas, "setrlimit", lambda kind, limit: applied.append(limit))

    return applied


def test_a_fan_out_raises_the_first_error_once_the_items_before_it_answer():
    """
    Asserts that the fan-out raises the error of the first item whose
    request failed, once the answers of the items before it are read.
    """
    def send(item: int) -> int:
        """
        Answers with `item`, refusing the second.
        """
        if item == 2:
            raise ValueError(item)
        return item

    answers = Fetched.sent([1, 2, 3], send)

    assert next(answers) == 1
    with raises(ValueError, match="2"):
        next(answers)


@mark.parametrize(
    ("requests", "running", "limits", "raised"),
    [
        (64, 0, (256, 10_000), []),
        (512, 0, (256, 10_000), [(1152, 10_000)]),
        (64, 100, (256, 10_000), [(456, 10_000)]),
        (512, 0, (256, 1000), [(1000, 1000)]),
        (512, 0, (4096, 10_000), [])
    ],
    ids = [
        "the default fits", "raised", "raised for the threads running",
        "held to the hard limit", "already high"
    ],
    indirect = ["limits"]
)
def test_a_pool_raises_the_soft_limit_on_open_files_where_its_requests_need_it(
    limits      : list[tuple[int, int]],
    monkeypatch : MonkeyPatch,
    raised      : list[tuple[int, int]],
    requests    : int,
    running     : int
):
    """
    Asserts that a pool raises the process's soft limit on open files to two
    for each request it sends and for each thread already running, such as
    those of another pool open beside it, and 128 more, no further than the
    hard limit, and leaves a limit already that high as it stands.
    """
    monkeypatch.setattr(schemas, "active_count", lambda: running)
    Fetched.pool(requests).shutdown()

    assert limits == raised


@mark.parametrize("requests", [1, 24])
def test_a_pool_holds_a_thread_for_each_request_so_all_are_in_flight_at_once(
    requests: int
):
    """
    Asserts that a pool runs every request it is opened for at once, each
    waiting until every other has started before any finishes.
    """
    met = Barrier(requests, timeout=10)

    with Fetched.pool(requests) as pool:
        waits = [pool.submit(met.wait) for _ in range(requests)]

    assert sorted(each.result() for each in waits) == list(range(requests))


def test_a_fan_out_sends_every_item_at_once_and_answers_in_their_order():
    """
    Asserts that the fan-out sends one request for each item at once, each
    waiting until every other has started before any finishes, yields each
    answer in the order of the items whatever order they land in, and hands
    every item to the `track` it is given, in order, as it waits on each,
    whereas a fan-out over no item yields nothing.
    """
    met     = Barrier(3, timeout=10)
    tracked = []

    def send(item: int) -> int:
        """
        Waits for every other request to start, then answers with `item`.
        """
        met.wait()
        return item

    def track(items: Sequence[int]) -> Iterator[int]:
        """
        Records each item as it is handed over.
        """
        for item in items:
            tracked.append(item)
            yield item

    assert (list(Fetched.sent([3, 1, 2], send, track)), tracked) == (
        [3, 1, 2],
        [3, 1, 2]
    )
    assert list(Fetched.sent([], int)) == []


def test_a_pool_for_no_request_still_holds_one_thread():
    """
    Asserts that a pool opened for no request still runs one, since a pool
    of no thread cannot be opened.
    """
    with Fetched.pool(0) as pool:
        assert pool.submit(int).result() == 0


def test_the_service_decodes_the_body_using_its_declared_encoding(answering: Answering):
    """
    Reads a non-UTF-8 response through the production JSON reader, including
    the encoding the transport took from its content type.
    """
    answering(
        Fetched,
        reply(
            headers = {"Content-Type": "application/json; charset=iso-8859-1"},
            content = '{"name":"café"}'.encode("latin-1")
        )
    )
    response = Fetched.answered("https://service.test/asked", station="a b")
    assert response.request.url == "https://service.test/asked?station=a+b"
    assert Fetched.payload(response) == {"name": "café"}
    assert response.text == '{"name":"café"}'


def test_the_service_rejects_malformed_json(answering: Answering):
    """
    Requests raises its own decoding error for an incomplete response.
    """
    answering(Fetched, reply(content=b'{"station":'))
    with raises(JSONDecodeError):
        Fetched.payload(Fetched.answered("https://service.test/asked"))
