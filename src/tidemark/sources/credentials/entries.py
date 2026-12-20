"""
Holds `NetrcFile`, the `~/.netrc` file each login writes its own entry into,
which changes only the lines of that entry and leaves every other line of
the file as it was.
"""

from collections.abc  import Iterator
from contextlib       import contextmanager
from earthaccess.auth import netrc_path
from fcntl            import LOCK_EX, flock
from netrc            import NetrcParseError, netrc
from os               import O_DIRECTORY, O_NOFOLLOW, O_NONBLOCK, O_RDONLY, close, fchmod, fdopen, fstat, fsync, getuid
from os               import open as os_open
from os.path          import samestat
from pathlib          import Path
from pydantic         import BaseModel, Field
from re               import DOTALL, compile, sub
from stat             import S_IMODE, S_ISREG
from tempfile         import NamedTemporaryFile
from typing           import Self

from tidemark.sources.credentials.exceptions import Unsaved
from tidemark.sources.storage.atomic         import exchange


class NetrcFile(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The netrc file a login writes its entry into and reads a saved login
    from, read the way the standard library's `netrc` reads it, since
    `requests` reads the file through that module and `earthaccess` through
    `tinynetrc`, which parses it with that module.

    No installed or maintained package changes one entry of a netrc file in
    place, because `tinynetrc` saves by rewriting the whole file from what
    `netrc` parsed out of it, dropping its comments, unquoting a quoted
    value, and turning a `default` entry into `machine default`.
    """

    path: Path = Field(default_factory=netrc_path)
    """
    Where the file sits, which `earthaccess.auth.netrc_path` gives as the
    path `NETRC` names and as `~/.netrc` otherwise.
    """

    @staticmethod
    def entries(text: str, comments: list[slice] | None = None) -> Iterator[tuple[str, slice]]:
        """
        Reads `text`, which `netrc` reads without an error, the way `netrc`
        reads it, yielding the machine each entry names beside the span from
        its `machine` keyword to the end of its last value, which leaves a
        comment or a blank line beside the entry outside it.

        A `default`, a `machine`, or a `macdef` closes the entry open before
        it, and a macro runs to the first empty line after its name. A token
        opening on `#` where a keyword belongs is passed over, along with
        the rest of its line where it sits on the line `netrc` last read
        from, inside an entry or as a bare `#` outside one. Keep a comment
        only when the rest of its line holds no fields for `netrc` to read.
        """
        name, start, end, after = None, 0, 0, 0

        while token := NetrcToken.read(text, after):
            crossed, after = "\n" in text[after : token.after], token.after

            if token.word in {"default", "macdef", "machine"} and name is not None:
                yield name, slice(start, end)
                name = None

            match token.word:
                case "default": name, start, end = token.word, token.start, token.stop
                case "macdef" if macro := NetrcToken.read(text, after):
                    after = (
                        compile(r"(?:[^\n]*\n)*?\r?\n")
                        .match(text, macro.after)
                        .end()
                    )
                case "machine" | "login" | "user" | "account" | "password" if (
                    value := NetrcToken.read(text, after)
                ):
                    after, end = value.after, value.stop

                    if token.word == "machine":
                        name, start = value.word, token.start
                case _ if token.word.startswith("#"):
                    line_end = text.find("\n", token.stop) + 1 or len(text)
                    if not crossed and (name is not None or token.word == "#"):
                        after = line_end
                    if comments is not None and not text[after:line_end].strip():
                        line  = text.rfind("\n", 0, token.start) + 1
                        first = token.start if text[line:token.start].strip() else line
                        comments.append(slice(first, line_end))

        if name is not None:
            yield name, slice(start, end)

    def held(self, host: str) -> tuple[str, str] | None:
        """
        Reads the login and the password the entry naming `host` holds,
        passing over the `default` entry, which `netrc` hands any host no
        entry names.

        Returns:
            That login and that password, or `None` where the file or the
            entry is absent.

        Raises:
            NetrcParseError: When the file holds a line `netrc` cannot read.
        """
        try:
            login, _, password = netrc(self.path).hosts[host]
        except (FileNotFoundError, KeyError):
            return None

        return login, password

    def remembered(self, host: str) -> str:
        """
        Reads the username the entry for `host` holds.

        Returns:
            That username, or an empty string where the file or the entry is
            absent, which is what a first login finds.

        Raises:
            NetrcParseError: When the file holds a line `netrc` cannot read.
        """
        return (self.held(host) or ("",))[0]

    def save(self, host: str, login: str, password: str):
        """
        Writes the entry for `host` holding `login` and `password`, readable
        by its owner alone, in place of the last entry naming `host`, which
        is the one `netrc` reads, or where no entry names it, ahead of the
        `default` entry, which the GNU Inetutils manual's description of the
        file places after every `machine` entry, and after the file's last
        line otherwise.

        Raises:
            NetrcParseError: When the file holds a line `netrc` cannot read,
                             which leaves what it holds as it was.
            Unsaved: When the file as written no longer parses, or reads any
                     other entry or macro differently, as a comment whose
                     words `netrc` reads as keywords after the saved entry
                     can. The original stays in place on failure.
        """
        with self.updating(host, login, password):
            pass

    def snapshot(
        self,
        *,
        private: bool = False
    ) -> tuple[bytes, tuple[int, ...] | None]:
        """
        Read a private regular file without following a link or opening a
        FIFO for blocking I/O.
        """
        try:
            descriptor = os_open(self.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
        except FileNotFoundError:
            return b"", None
        except OSError as error:
            raise Unsaved from error

        with fdopen(descriptor, "rb") as stream:
            info = fstat(descriptor)
            if (
                not S_ISREG(info.st_mode)
                or info.st_nlink != 1
                or info.st_uid   != getuid()
                or (private and S_IMODE(info.st_mode) != 0o600)
            ):
                raise Unsaved
            return stream.read(), (
                info.st_dev, info.st_ino, info.st_ctime_ns,
                info.st_mtime_ns, info.st_mode
            )

    @staticmethod
    def unparsed(error: NetrcParseError) -> str:
        """
        Writes the line naming the file `error` was raised over, the line it
        stops parsing at, and what a reader does about it.
        """
        return (
            f"{error.filename} does not parse at line {error.lineno}, so correct or "
            "remove that file"
        )

    @contextmanager
    def updating(self, host: str, login: str, password: str) -> Iterator[Path]:
        """
        Verify the candidate while the parent directory stays locked across
        replacement.
        """
        for field in (host, login, password):
            if (
                not field
                or not field.isprintable()
                or any(c.isspace() or c in '\\"' for c in field)
            ):
                raise Unsaved
        if host == "default":
            raise Unsaved

        parent = os_open(self.path.parent, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
        try:
            flock(parent, LOCK_EX)
            before = self.snapshot()
            text   = before[0].decode("utf-8")
            with NamedTemporaryFile(
                delete = False,
                dir    = self.path.parent,
                prefix = f"{self.path.name}."
            ) as stream:
                staged  = type(self)(path=Path(stream.name))
                discard = True
                try:
                    fchmod(stream.fileno(), 0o600)
                    # Parse the captured bytes even if an editor changes the source.
                    if stream.write(before[0]) != len(before[0]):
                        raise Unsaved
                    stream.flush()
                    try:
                        held = netrc(staged.path)
                    except NetrcParseError as error:
                        error.filename = self.path
                        raise
                    entry = f"machine {host}\n\tlogin {login}\n\tpassword {password}"
                    comments: list[slice] = []
                    spans                 = dict(self.entries(text, comments))
                    if host in spans:
                        span = spans[host]
                        kept = "".join(
                            text[item].removesuffix("\n") + "\n" for item in comments
                            if span.start < item.start < span.stop
                        )
                        text = text[:span.start] + entry.replace(
                            "\n",
                            "\n" + kept,
                            1
                        ) + text[span.stop:]
                    else:
                        at = spans["default"].start if "default" in spans else len(text)
                        separator = "\n" if at and text[at-1] != "\n" else ""
                        text      = f"{text[:at]}{separator}{entry}\n{text[at:]}"

                    data = text.encode()
                    stream.seek(0)
                    stream.truncate()
                    if stream.write(data) != len(data):
                        raise Unsaved
                    stream.flush()
                    fsync(stream.fileno())
                    inode = fstat(stream.fileno())
                    stream.close()
                    candidate = staged.snapshot(private=True)
                    try:
                        saved = netrc(staged.path)
                    except NetrcParseError as error:
                        raise Unsaved from error
                    if (
                        candidate[0]        != data
                        or candidate[1][:2] != (inode.st_dev, inode.st_ino)
                        or saved.macros     != held.macros
                        or saved.hosts != held.hosts | {host: (login, "", password)}
                    ):
                        raise Unsaved

                    yield staged.path

                    if (
                        staged.snapshot(private=True) != candidate
                        or self.snapshot()            != before
                        or not samestat(self.path.parent.lstat(), fstat(parent))
                    ):
                        raise Unsaved
                    if before[1] is None:
                        try:
                            self.path.hardlink_to(staged.path)
                        except FileExistsError as error:
                            raise Unsaved from error
                    else:
                        def unchanged() -> bool:
                            """
                            Exchange changes ctime even when the bytes,
                            mode, modification time, and inode remain
                            intact.
                            """
                            content, stamp = staged.snapshot(private=True)
                            return (
                                content           == candidate[0]
                                and stamp     is not None
                                and stamp[:2]     == candidate[1][:2]
                                and stamp[3:]     == candidate[1][3:]
                            )

                        discard = False
                        try:
                            exchange(self.path, staged.path)
                        except OSError:
                            discard = unchanged()
                            raise
                        try:
                            data, identity = staged.snapshot()
                            if (
                                data            != before[0]
                                or identity     is None
                                or identity[:2] != before[1][:2]
                                or identity[3:] != before[1][3:]
                            ):
                                raise Unsaved
                        except BaseException:
                            if self.path.exists(follow_symlinks=False) and samestat(
                                self.path.lstat(),
                                inode
                            ):
                                exchange(self.path, staged.path)
                                discard = unchanged()
                            raise
                        discard = True
                finally:
                    if discard:
                        staged.path.unlink(missing_ok=True)
        finally:
            close(parent)


class NetrcToken(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One token of a netrc file as the standard library's `netrc` reads
    it, meaning a quoted value running to its closing quote or a bare one
    running to whitespace, each taking the character after a backslash as
    it stands.
    """

    after: int
    """
    Where `netrc` stands once it has read the token, past the whitespace
    that ends a bare one, a CRLF line ending counting as the one newline
    `netrc` reads it as.
    """

    start: int
    """
    Where the token opens in the text.
    """

    stop: int
    """
    Where the token closes in the text.
    """

    word: str
    """
    The token as `netrc` reads it, without the quotes around a quoted one
    and with each escaped character as it stands.
    """

    @classmethod
    def read(cls, contents: str, position: int) -> Self | None:
        """
        Reads the first token at or after `position` in `contents`.

        Returns:
            That token, or `None` where only whitespace follows `position`.
        """
        if not (found := compile(
            r'"((?:\\.|[^"\\])*)"?|((?:\\.|[^\t\n\r \\])+)',
            DOTALL
        ).search(contents, position)):
            return None

        quoted, bare = found.groups()

        return cls(
            after = found.end() if quoted is not None else (
                compile(r"\r\n|[\t\n\r ]?")
                .match(contents, found.end())
                .end()
            ),
            start = found.start(),
            stop  = found.end(),
            word  = sub(
                r"\\(.)",
                r"\1",
                bare if quoted is None else quoted,
                flags = DOTALL
            )
        )
