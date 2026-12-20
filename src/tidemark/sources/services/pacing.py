"""
Holds `Pace`, how many requests one host takes at once and when it takes
the next, within a fixed per-host limit. Every request `Fetched` in
`tidemark.sources.services.schemas` sends goes through the pace of its host,
which covers what `tidemark fetch gauges` and `tidemark catalog` ask each
service for, what `tidemark fetch swot` asks PO.DAAC's OPeNDAP service and
AVISO's THREDDS server for, and what every other fetch and check asks its
own.
"""

from collections.abc    import Callable, Iterator
from concurrent.futures import Future
from contextlib         import contextmanager, suppress
from datetime           import timedelta
from io                 import BufferedIOBase, BytesIO
from pydantic           import BaseModel, Field, InstanceOf
from requests           import Response, Session, Timeout
from requests.exceptions import ChunkedEncodingError
from tenacity            import wait_full_jitter
from threading           import Condition, Thread, Timer
from time                import monotonic
from types               import SimpleNamespace
from typing              import ClassVar
from urllib3             import HTTPResponse, Retry
from urllib3.exceptions  import InvalidHeader, ProtocolError, ReadTimeoutError


class Deadline:
    """
    Share one monotonic time budget between every attempt of a transfer.
    """

    def __init__(self, seconds: float):
        self.end = monotonic() + seconds

    def checked[T](self, value: T) -> T:
        """
        Reject a result that arrived after the budget ran out.
        """
        self.limit()
        return value

    def chunks(self, response: Response, size: int) -> Iterator[bytes]:
        """
        Check elapsed time on each available read, even if the peer sends
        too little data to fill one buffer before the deadline.
        """
        self.limit()
        raw = getattr(response, "raw", None)
        if not isinstance(raw, HTTPResponse):
            for chunk in response.iter_content(chunk_size=size):
                self.limit()
                yield chunk
            return
        def interrupt():

            with suppress(OSError, RuntimeError, ValueError):
                raw.shutdown()

        stream = raw
        if encoding := raw.headers.get("content-encoding"):
            stream = HTTPResponse(
                body            = Encoded(self, raw),
                headers         = {"content-encoding": encoding},
                preload_content = False
            )
        timer = Timer(self.limit(float("inf")), interrupt)
        timer.start()
        try:
            while chunk := stream.read1(size, decode_content=True):
                self.limit()
                yield chunk
            self.limit()
        except ProtocolError as error:
            self.limit()
            raise ChunkedEncodingError(error) from error
        except ReadTimeoutError as error:
            self.limit()
            raise Timeout(error) from error
        finally:
            timer.cancel()
            timer.join()

    def get(self, session: Session, url: str, **options: object) -> Response:
        """
        Bound the wait for headers across DNS, connection setup, and every
        redirect. Discard redirect bodies before requests tries to drain
        them. A late response is closed without reaching the destination.
        """
        result = Future()

        def headers(response: Response, **kwargs: object):

            if response.is_redirect:
                response.close()
                response.raw = BytesIO()
                self.limit()

        def request():

            try:
                response = session.get(
                    url,
                    hooks   = {"response": headers},
                    stream  = True,
                    timeout = self.limit(),
                    **options
                )
            except BaseException as error:
                result.set_exception(error)
            else:
                result.set_result(response)

        def discard(late: Future):

            if late.exception() is None:
                late.result().close()

        self.limit()
        Thread(daemon=True, target=request).start()
        try:
            return self.checked(result.result(timeout=self.limit(float("inf"))))
        except TimeoutError as error:
            result.add_done_callback(discard)
            raise TimeoutError("Timed out transferring data") from error

    def limit(self, seconds: float = 60) -> float:
        """
        Cap a wait or request timeout at the remaining transfer time.
        """
        left = self.end - monotonic()
        if left <= 0:
            raise TimeoutError("Timed out transferring data")
        return min(left, seconds)


class Encoded(BufferedIOBase):
    """
    Supply urllib3's decoder one wire read at a time. Even a compressed
    header can span multiple reads without yielding a single decoded byte.
    """

    def __init__(self, deadline: Deadline, raw: HTTPResponse):
        self.deadline = deadline
        self.raw      = raw

    def read1(self, size: int = -1) -> bytes:
        self.deadline.limit()
        return self.deadline.checked(self.raw.read1(size, decode_content=False))


class Pace(BaseModel, extra="forbid", use_attribute_docstrings=True):
    """
    How many requests one host takes at once and when it takes the next,
    within a fixed per-host limit.

    A host takes up to 16 requests at once until it refuses one. Each
    refusal `Fetched.refused` reads as one a later attempt may pass
    halves the requests the host takes at once, from as many as were then
    in flight, down to one, and closes the host to every request for a
    wait drawn at random between none and a window that starts at 1 s
    and doubles with each refusal since the host last answered, up to 2
    minutes, lengthened by as long as the refusal's `Retry-After` header
    asks. Each answer adds the reciprocal of the requests the host takes
    at once, so each round of as many answers adds one more, which is the
    additive increase and the halving on a refusal of TCP's congestion
    avoidance in RFC 5681, with the full jitter tenacity documents for
    `wait_full_jitter`. A host that has answered nothing for 10 minutes
    holds no request back, so each refusal then raises at once.
    """

    # `backoff` is tenacity's full jitter, which reads only the attempt number off
    # the state it is given, so the refusals since the last answer stand in for it.
    backoff: ClassVar[wait_full_jitter] = wait_full_jitter(max=timedelta(minutes=2))

    # `paces` holds the one pace each host takes, which `dict.setdefault` stores
    # once however many threads ask for it at the same time.
    limit : ClassVar[int]             = 16
    paces : ClassVar[dict[str, Pace]] = {}

    answered: float = Field(default_factory=lambda: monotonic())
    """
    The instant of the host's last answer, on the clock `time.monotonic`
    reads, or of the pace's making where it has answered none.
    """

    closed: float = 0
    """
    The instant on that clock until which the host takes no request.
    """

    held: int = 0
    """
    The requests to the host in flight.
    """

    places: float | None = None
    """
    How many requests the host takes at once, which is every one until its
    first refusal.
    """

    strikes: int = 0
    """
    The refusals since the host last answered.
    """

    turn: InstanceOf[Condition] = Field(default_factory=Condition)
    """
    The lock every count above is read and written under, which a request
    held back waits on.
    """

    @property
    def full(self) -> bool:
        """
        Reads whether the host already has as many requests in flight as it
        takes at once.
        """
        return self.held >= min(self.limit, int(self.places or self.limit))

    @property
    def silent(self) -> bool:
        """
        Reads whether the host has answered nothing for 10 minutes.
        """
        return monotonic() - self.answered >= timedelta(minutes=10).total_seconds()

    @property
    def waiting(self) -> float:
        """
        Measures how long the host stays closed, in seconds.
        """
        return max(self.closed - monotonic(), 0)

    @staticmethod
    def asked(error: BaseException) -> float:
        """
        Reads how long the `Retry-After` header of the refusal `error`
        answered with asks a caller to wait, in seconds or until a date as
        urllib3 reads it, and no wait where the refusal carries none or one
        urllib3 cannot read.
        """
        response = getattr(error, "response", None)

        with suppress(InvalidHeader, OverflowError):
            return 0 if response is None else Retry().get_retry_after(response) or 0

        return 0

    def narrowed(self, error: BaseException):
        """
        Halves the requests the host takes at once, from as many as are in
        flight, down to one, and closes the host for the wait the refusal
        `error` and the refusals since the last answer draw, as the record
        sets out. The caller holds `turn`.
        """
        self.strikes += 1
        self.places   = max(min(self.held, self.places or self.held) / 2, 1)
        self.closed   = max(
            self.closed,
            monotonic()
            + self.backoff(SimpleNamespace(attempt_number=self.strikes))
            + self.asked(error)
        )

    @classmethod
    def of(cls, host: str) -> Pace:
        """
        Finds the pace every request to `host` shares, one for each host,
        whichever thread sends it.
        """
        return cls.paces.setdefault(host, cls())

    @contextmanager
    def sending(
        self,
        refused  : Callable[[BaseException], bool],
        deadline : Deadline | None = None
    ) -> Iterator[None]:
        """
        Holds a request back until the host is open and takes one more at
        once, unless the host is silent, and counts it in flight for the
        block it opens, narrowing the host as `narrowed` sets out where the
        block raises an error `refused` reads as a refusal a later attempt
        may pass, and adding to the requests it takes at once where the
        block ends.
        """
        with self.turn:
            while True:
                remaining = self.answered + 600 - monotonic()
                delay     = min(self.waiting, max(0, remaining))
                if (
                    self.held < self.limit
                    and (remaining <= 0 or not (delay or self.full))
                ):
                    break
                wait = delay or (remaining if remaining > 0 else None)
                self.turn.wait(
                    deadline.limit(wait or float("inf")) if deadline else wait
                )
            self.held += 1

        try:
            yield
        except BaseException as error:
            with self.turn:
                try:
                    if refused(error):
                        self.narrowed(error)
                finally:
                    self.held -= 1
                    self.turn.notify()
            raise

        with self.turn:
            self.held    -= 1
            self.answered = monotonic()
            self.strikes  = 0

            if self.places is not None:
                self.places = min(self.limit, self.places + 1 / self.places)
            self.turn.notify(2)
