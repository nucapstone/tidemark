"""
Pins the pace every request to one host shares, covering how a refusal
narrows and closes the host, how an answer widens it, the requests it holds
back while closed or full, the silent host that holds none back, and the one
pace each host takes whichever thread asks.
"""

from common.services    import Answered
from concurrent.futures import ThreadPoolExecutor
from pytest             import MonkeyPatch, approx, mark, param, raises
from requests           import HTTPError
from threading          import Event

from tidemark.sources.gauges.schemas  import ErddapRecord
from tidemark.sources.services        import pacing
from tidemark.sources.services.pacing import Pace


def test_a_host_holds_back_a_request_past_the_requests_it_takes_at_once():
    """
    Asserts that a host taking one request at once holds a second back until
    the first ends.
    """
    pace    = Pace(places=1)
    held    = Event()
    release = Event()
    order   = []

    def first():
        """
        Holds the host's one place until the second request is waiting.
        """
        with pace.sending(ErddapRecord.refused):
            held.set()
            release.wait(10)
            order.append("first")

    def second():
        """
        Asks for a place once the first holds the host's one.
        """
        held.wait(10)
        with pace.sending(ErddapRecord.refused):
            order.append("second")

    with ThreadPoolExecutor(2) as pool:
        ended = [pool.submit(first), pool.submit(second)]
        held.wait(10)
        release.set()

    assert [each.result() for each in ended] == [None, None]
    assert order == ["first", "second"]


@mark.parametrize(
    "error, places, strikes",
    [
        param(Answered(status_code=503).refusal, 1, 1, id="refused"),
        param(Answered(status_code=404).refusal, None, 0, id="refused for good")
    ]
)
def test_a_request_refused_in_flight_narrows_its_host_where_another_attempt_may_pass(
    error   : HTTPError,
    places  : float | None,
    strikes : int
):
    """
    Asserts that a request ending in a refusal a later attempt may pass
    narrows its host, and one ending in any other error leaves the host
    taking every request at once, each leaving nothing in flight.
    """
    pace = Pace()

    with raises(HTTPError), pace.sending(ErddapRecord.refused):
        raise error

    assert (pace.held, pace.places, pace.strikes) == (0, places, strikes)


def test_a_request_gives_back_its_place_where_reading_its_refusal_raises():
    """
    Asserts that a request whose refusal raises while its host reads it
    still leaves nothing in flight.
    """
    pace = Pace()

    def unreadable(error: BaseException) -> bool:
        """
        Raises in place of reading `error`.
        """
        raise LookupError

    with raises(LookupError), pace.sending(unreadable):
        raise Answered(status_code=429).refusal

    assert pace.held == 0


@mark.parametrize(
    "held, taken, halved",
    [
        param(8, None, [4, 2, 1, 1], id="every request at once"),
        param(2, 10, [1, 1, 1, 1], id="fewer in flight than it takes")
    ]
)
def test_a_refusal_halves_the_requests_a_host_takes_at_once_from_those_in_flight(
    halved : list[float],
    held   : int,
    taken  : float | None
):
    """
    Asserts that each refusal halves the requests a host takes at once, from
    as many as are in flight wherever fewer are than it takes, and from what
    it takes otherwise, and never below one.
    """
    pace   = Pace(held=held, places=taken)
    places = []

    for _ in range(4):
        pace.narrowed(Answered(status_code=429).refusal)
        places.append(pace.places)

    assert places == halved


@mark.parametrize("silent", [param(False, id="closed"), param(True, id="silent")])
def test_a_closed_host_holds_requests_back_until_it_reopens_unless_it_is_silent(
    monkeypatch : MonkeyPatch,
    silent      : bool,
    waited      : list[float]
):
    """
    Asserts that a host closed for a moment holds a request back until it
    reopens, whereas one that has answered nothing for 10 minutes holds
    none back, each wait moving the clock `waited` holds rather than the
    real one.
    """
    now  = pacing.monotonic()
    pace = Pace(answered=now - 600 if silent else now, closed=now + 0.2)
    monkeypatch.setattr(pace.turn, "wait", waited.append)

    with pace.sending(ErddapRecord.refused):
        pass

    assert sum(waited) == approx(0 if silent else 0.2)


def test_an_answer_adds_one_place_for_every_places_worth_of_answers(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that an answered request adds the reciprocal of the requests its
    host takes at once to them, clears the refusals counted since the last
    answer, and records when the host answered.
    """
    monkeypatch.setattr(pacing, "monotonic", lambda: 5)
    pace = Pace(answered=0, places=2, strikes=3)

    with pace.sending(ErddapRecord.refused):
        assert pace.held == 1

    assert (pace.answered, pace.held, pace.places, pace.strikes) == (5, 0, 2.5, 0)


def test_cap_applies_before_refusals_and_after_recovery(monkeypatch: MonkeyPatch):
    """
    A successful request can never raise the allowance beyond the per-host
    cap.
    """
    monkeypatch.setattr(Pace, "limit", 2)
    pace = Pace(held=2)
    assert pace.full
    pace.held   = 0
    pace.places = 2
    with pace.sending(ErddapRecord.refused):
        assert pace.held == 1
    assert pace.places == 2


def test_every_request_to_one_host_shares_one_pace_whichever_thread_sends_it():
    """
    Asserts that every request to one host reads the same pace, however many
    threads ask for it at once, and a request to another host reads its own.
    """
    with ThreadPoolExecutor(8) as pool:
        paces = list(pool.map(Pace.of, ["data.neracoos.org"] * 64))

    assert {id(pace) for pace in paces} == {id(Pace.of("data.neracoos.org"))}
    assert Pace.of("api.waterdata.usgs.gov") is not Pace.of("data.neracoos.org")


def test_expiry_at_the_wait_boundary_never_becomes_an_indefinite_wait(
    monkeypatch: MonkeyPatch
):
    """
    Advance the clock to expiry while the condition lock is held.
    """
    clock = iter([0.0, 0.9, 1.0, 1.1, 1.2, 1.3])
    pace  = Pace(answered=0, closed=1)
    monkeypatch.setattr(pacing, "monotonic", lambda: next(clock))
    waits = []
    monkeypatch.setattr(pace.turn, "wait", waits.append)
    with pace.sending(ErddapRecord.refused):
        assert waits == [approx(0.1)]
