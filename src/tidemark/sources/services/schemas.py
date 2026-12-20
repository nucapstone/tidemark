"""
Holds what every source's requests share, meaning `Retrieved`, the
options every record read out of a service's response takes, and
`Fetched`, the one request every service record sends, through the
session its thread holds, at the pace its host's refusals set as `Pace` in
`tidemark.sources.services.pacing` keeps it, sent again through tenacity,
and fanned out on one pool holding every request at once. Each source's
records in `tidemark.sources.gauges.schemas`, `tidemark.sources.swot`,
`tidemark.analysis.geodesy`, `tidemark.site.citations`, and
`tidemark.sources.storage.releases` derive from them.
"""

from collections.abc    import Callable, Iterable, Iterator, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from contextlib         import contextmanager
from contextvars        import ContextVar
from functools          import cache
from importlib.metadata import metadata
from io                 import StringIO
from json               import dumps
from pydantic           import BaseModel
from requests           import ConnectionError as Unreachable, HTTPError, Response, Session, Timeout
from requests.exceptions import ChunkedEncodingError
from resource            import RLIMIT_NOFILE, getrlimit, setrlimit
from tenacity            import Retrying, retry_if_exception, stop_after_attempt, stop_any
from threading           import active_count, get_ident
from typing              import ClassVar, Self
from urllib.parse        import urlsplit

from tidemark.sources.services.pacing import Deadline, Pace
from tidemark.sources.services.tapes  import Tape


class Retrieved(BaseModel, extra="ignore", frozen=True, use_attribute_docstrings=True):
    """
    The options every record read out of a service's response shares,
    passing over any field the service adds beyond the record's own and
    holding each value as the service gave it.
    """


class Fetched(Retrieved):
    """
    A record that one request to a public service returns.

    Every service record of every source reaches its service the same way,
    so the request lives here once. A subclass names the address it starts
    from, or inherits it from an intermediate base holding the one address
    a whole service answers at, and names how to read the values out of
    the response where they do not arrive as plain JSON. A subclass whose
    service needs a session of another kind declares its own `opened`.

    A response the service refuses raises `HTTPError` before any field is
    read.

    Every request to one host goes through the `Pace` that host's refusals
    set, and `patience` sends a request again wherever `refused` reads its
    failure, or the failure of reading its answer, as one a later attempt
    may pass, once the host reopens, until the host has answered nothing for
    10 minutes or the request has been refused on 10 attempts, when the last
    failure raises.

    A `Tape` that `taping` holds open keeps each answer or, replaying,
    answers in place of the service.
    """

    moving   : ClassVar[frozenset[str]] = frozenset()
    patience : ClassVar[Retrying]       = Retrying(reraise=True)
    refusals : ClassVar[frozenset[int]] = frozenset({429, 500, 502, 503, 504})
    service  : ClassVar[str]
    tape     : ClassVar[ContextVar[Tape | None]] = ContextVar("tape", default=None)

    @staticmethod
    @cache
    def addresses() -> frozendict[str, str]:
        """
        Reads the addresses `[project.urls]` names, as the installed
        package's metadata carries them, keyed by their labels, such as
        `Repository`.
        """
        return frozendict(
            url.split(", ") for url in metadata("tidemark").get_all("Project-URL")
        )

    @classmethod
    def answered[T = Response](
        cls,
        url      : str,
        *,
        deadline : Deadline | None          = None,
        headers  : Mapping[str, str] | None = None,
        read     : Callable[[Response], T]  = lambda response: response,
        stream   : bool = False,
        **params : str
    ) -> T:
        """
        Requests `url` through the session the calling thread holds, with
        `params` as the query and `headers` beside the session's own, at the
        pace the host's refusals set, and reads the response through `read`
        in the same attempt, sending the request again as `patience` sets
        out wherever the request or the read raises an error `refused` reads
        as a refusal.

        The request carries a timeout, because a request without one can
        hang a rebuild indefinitely. Under `stream`, the body is read only
        as `read` reads it, so a large body passes through without being
        held in memory whole.

        A tape `taping` holds open and replaying gives the answer in place
        of the service, sending nothing, and any other it holds open keeps
        the answer.

        Returns:
            What `read` reads from the response the service answered with,
            which is the response itself unless a caller names a `read`.

        Raises:
            Exception: Whatever `read` raises, at once where `refused` reads
                       it as no refusal, or once `patience` stops.
            HTTPError: When the service answers with an error status
                       `refused` does not read as a refusal to retry, or
                       still refuses once `patience` stops, so a refused
                       request names the address and the status rather than
                       failing later on an unreadable body.
            Unrecorded: When a replaying tape holds no answer for the
                        request.
        """
        tape = Fetched.tape.get()

        if tape is not None and tape.replaying:
            return read(tape.replay(params, url))

        pace = Pace.of(urlsplit(url).netloc)

        for attempt in cls.patience.copy(
            retry = retry_if_exception(cls.refused),
            stop  = stop_any(lambda state: pace.silent, stop_after_attempt(10)),
            wait  = lambda state: deadline.limit(
                pace.waiting
            ) if deadline else pace.waiting
        ):
            with attempt, pace.sending(cls.refused, deadline):
                connection = cls.connection()
                response   = (
                    deadline.get(connection, url, headers=headers, params=params)
                    if deadline else connection.get(
                        url,
                        headers = headers,
                        params  = params,
                        stream  = stream,
                        timeout = 60
                    )
                )
                response.raise_for_status()

                if tape is not None:
                    tape.record(cls.settled(response), params, response, url)

                answer = read(response)

        return answer

    @classmethod
    def connection(cls) -> Session:
        """
        Finds the session the calling thread's requests go through, one for
        each thread, which every request that thread sends shares.

        Returns:
            The session the record's `opened` builds for this thread.
        """
        return cls.opened(get_ident())

    @classmethod
    def fetched(cls, path: str, **params: str) -> Self:
        """
        Requests `path` beneath the service's address with `params` as the
        query.

        Returns:
            The record read from the response.
        """
        return cls.model_validate(
            cls.payload(cls.answered(f"{cls.service}{path}", **params))
        )

    @staticmethod
    def headed(answer: Response, header: str) -> StringIO:
        """
        Reads `answer` as the CSV table whose first line opens on `header`.

        Raises:
            HTTPError: When the answer opens on anything else, such as
                       a service's error line or a page a server's front
                       end answers with in place of the table, naming the
                       address and what it answered.
        """
        if not answer.text.startswith(header):
            raise HTTPError(
                f"{answer.url} answered {answer.text.strip()}",
                response = answer
            )

        return StringIO(answer.text)

    @staticmethod
    @cache
    def opened(thread: int) -> Session:
        """
        Opens the session one thread's requests go through, held open for
        every request that thread sends.

        Every request through it names this project in its `User-Agent` by
        its `Repository` address.

        Args:
            thread: The number `threading.get_ident` gives the thread.

        Returns:
            That session, built once for each thread identity, which
            Python may give a new thread once another has exited.
        """
        session = Session()
        session.headers["User-Agent"] = "tidemark (+{Repository})".format_map(
            Fetched.addresses()
        )

        return session

    @classmethod
    def payload(cls, response: Response) -> dict[str, object]:
        """
        Reads the values that fill the record's fields.

        Returns:
            The JSON the response carries, which is what most services
            answer with.
        """
        return response.json()

    @staticmethod
    def pool(requests: int) -> ThreadPoolExecutor:
        """
        Opens a pool of one thread for each of `requests` requests, so all
        of them are in flight at once, once the process's soft limit on open
        files fits two for each request and for each thread already running,
        and 128 more, raised as far as the hard limit allows where it falls
        short.

        A request in flight holds a socket and the file it writes, a thread
        already running holds at most one such request of another pool
        open beside this one, and the rest of a fetch holds fewer than 128,
        whereas macOS allows a process 256 by default.

        Returns:
            The pool, holding one thread at least.
        """
        soft, hard = getrlimit(RLIMIT_NOFILE)

        if soft < (wanted := 2 * (requests + active_count()) + 128):
            setrlimit(RLIMIT_NOFILE, (min(wanted, hard), hard))

        return ThreadPoolExecutor(
            max(requests, 1),
            initializer = Fetched.tape.set,
            initargs    = (Fetched.tape.get(),)
        )

    @classmethod
    def refused(cls, error: BaseException) -> bool:
        """
        Reads whether `error` is a refusal a later attempt may pass, meaning
        a status `refusals` names, an answer slower than the timeout, a body
        cut short, or a connection the service refused or dropped, which
        `requests` raises over the operating system's own `ConnectionError`,
        unlike a name the machine could not resolve.
        """
        if isinstance(error, HTTPError):
            return getattr(error.response, "status_code", None) in cls.refusals

        return isinstance(error, (ChunkedEncodingError, Timeout)) or (
            isinstance(error, Unreachable)
            and any(isinstance(cause, ConnectionError) for cause in causes(error))
        )

    @staticmethod
    def sent[T, R](
        items : Sequence[T],
        send  : Callable[[T], R],
        track : Callable[[Sequence[T]], Iterable[T]] = iter
    ) -> Iterator[R]:
        """
        Sends `send` for every one of `items` at once, on a pool `pool`
        opens holding one request for each, so the pace of each host its
        requests reach is the only limit on how many are in flight, and
        waits on each answer as `track` hands its item over, which a bar
        counting the items passes through.

        Yields:
            What `send` returns for each of `items`, in their order, the
            first error raising as its item is reached, once every request
            sent before it has ended.
        """
        with Fetched.pool(len(items)) as requests:
            for _, answer in zip(track(items), requests.map(send, items), strict=True):
                yield answer

    @classmethod
    def settled(cls, response: Response) -> bytes:
        """
        Reads the bytes a tape keeps of `response`, so the same answer
        always writes the same bytes.

        Returns:
            The body as the service sent it, or where `moving` names members
            of its JSON that move while the answer stands, that JSON without
            them wherever they sit.
        """
        if not cls.moving:
            return response.content

        return dumps(
            response.json(
                object_hook = lambda members: {
                    name: value
                    for name, value in members.items()
                    if name not in cls.moving
                }
            ),
            indent = 2
        ).encode()

    @staticmethod
    @contextmanager
    def taping(tape: Tape) -> Iterator[Tape]:
        """
        Holds `tape` open for every request any record sends in the block,
        on any thread, since a pool thread inherits no context of its
        caller.

        Yields:
            `tape`.
        """
        with Fetched.tape.set(tape):
            yield tape


def causes(error: BaseException | None) -> Iterator[BaseException]:
    """
    Yields `error` and then each exception it was raised from or while
    handling, in turn, back to the first.
    """
    while error is not None:
        yield error
        error = error.__cause__ or error.__context__
