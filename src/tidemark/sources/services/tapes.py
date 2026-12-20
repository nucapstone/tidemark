"""
Holds `Tape`, the answers one run of a command's requests received,
recorded as `Fetched.settled` reads them into one directory and
replayed from there in place of the service. `Fetched.answered` in
`tidemark.sources.services.schemas` consults the tape `Fetched.taping` holds
open, which `tidemark catalog` records and replays through `Responses` in
`tidemark.sources.gauges.responses`.
"""

from collections.abc   import Mapping
from hashlib           import sha256
from io                import BytesIO
from json              import dumps, loads
from os                import stat_result
from pathlib           import Path
from pydantic          import BaseModel
from requests          import PreparedRequest, Request, Response
from requests.adapters import HTTPAdapter
from typing            import ClassVar, Self
from urllib.parse      import urlsplit
from urllib3           import HTTPResponse

from tidemark.sources.services.exceptions import Unrecorded
from tidemark.sources.storage.atomic      import published, refreshing


class Tape(BaseModel, extra="forbid", use_attribute_docstrings=True):
    """
    The answers one run's requests received, each filed under the address
    its request names, which holds the query and no header, so no key a
    session sends in a header reaches the tape.

    On disk, `index` names each address beside the content type its service
    answered with and each body sits in a file named for the digest of its
    address, holding the bytes `Fetched.settled` reads with no time of its
    own, so the same answers always write the same files.
    """

    index: ClassVar[str] = "answers.json"

    directory: Path
    """
    The directory holding the tape's files.
    """

    bodies: dict[str, bytes] = {}
    """
    The body of each answer recorded so far, under its address, held until
    `write`, so a run that fails leaves the directory as it stood.
    """

    hosts: frozenset[str] = frozenset()
    """
    The hosts a recording keeps the answers of, each other host's being read
    and left off the tape.
    """

    kinds: dict[str, str] = {}
    """
    The content type of each answer, under its address.
    """

    replaying: bool = False
    """
    Whether every request reads its answer off the tape, sending nothing.
    """

    @staticmethod
    def address(params: Mapping[str, str], url: str) -> PreparedRequest:
        """
        Prepares the request `params` and `url` name as a session would send
        it, whose `url` is the address the tape files its answer under.
        """
        return Request("GET", url, params=params).prepare()

    def body(self, address: str) -> Path:
        """
        Locates the file holding the body of the answer filed under
        `address`, named for the SHA-256 digest of that address.
        """
        return self.directory / sha256(address.encode()).hexdigest()

    def files(self) -> list[Path]:
        """
        Locates the tape's index and the body of each answer the index names
        on disk, wherever the directory holds an index.
        """
        index = self.directory / self.index

        return (
            [index, *map(self.body, loads(index.read_bytes()))]
            if index.is_file()
            else []
        )

    @classmethod
    @published()
    def played(cls, directory: Path) -> Self:
        """
        Opens the tape `directory` holds for replaying, with no answer at
        all where it holds no index.
        """
        def state() -> stat_result | None:

            try:
                return directory.stat()
            except FileNotFoundError:
                return None

        before = state()
        index  = directory / cls.index

        tape = cls(
            directory = directory,
            kinds     = (
                loads(index.read_bytes())
                if before is not None and index.is_file()
                else {}
            ),
            replaying = True
        )
        for address in tape.kinds:
            try:
                tape.bodies[address] = tape.body(address).read_bytes()
            except OSError as error:
                raise Unrecorded(address) from error
        if before != state():
            raise Unrecorded(str(directory))
        return tape

    def record(
        self,
        body     : bytes,
        params   : Mapping[str, str],
        response : Response,
        url      : str
    ):
        """
        Keeps `body` and the content type of `response`, the answer to the
        request `params` and `url` name, where `hosts` names its host.
        """
        if urlsplit(url).netloc in self.hosts:
            address              = self.address(params, url).url
            self.bodies[address] = body
            self.kinds[address]  = response.headers.get("Content-Type", "")

    def replay(self, params: Mapping[str, str], url: str) -> Response:
        """
        Builds the response the tape holds for the request `params` and
        `url` name, as `requests` builds one a service sent.

        Raises:
            Unrecorded: When the tape holds no answer for that address.
        """
        prepared = self.address(params, url)

        if (kind := self.kinds.get(prepared.url)) is None:
            raise Unrecorded(prepared.url)

        return HTTPAdapter().build_response(
            prepared,
            HTTPResponse(
                body            = BytesIO(self.bodies[prepared.url]),
                headers         = {"Content-Type": kind},
                preload_content = False,
                status          = 200
            )
        )

    def store(self):
        """
        Write the complete index and each body into a private directory.
        """
        if self.bodies.keys() != self.kinds.keys():
            raise ValueError("Incomplete tape")
        for stale in self.files():
            stale.unlink()

        self.directory.mkdir(exist_ok=True, parents=True)

        for address, body in self.bodies.items():
            if self.body(address).write_bytes(body) != len(body):
                raise OSError(f"Incomplete response for {address}")

        (self.directory / self.index).write_text(
            f"{dumps(self.kinds, indent=2, sort_keys=True)}\n",
            encoding = "utf-8"
        )

    def write(self):
        """
        Writes the answers recorded in place of the files the directory's
        index names, the new index with its addresses sorted.
        """
        with refreshing(self.directory) as staged:
            self.model_copy(update={"directory": staged}).store()
