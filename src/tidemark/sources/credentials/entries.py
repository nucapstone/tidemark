"""
Holds `NetrcFile`, the `~/.netrc` file each login writes its own entry into,
which changes only the lines of that entry and leaves every other line of
the file as it was.
"""

from collections.abc  import Iterator
from contextlib       import contextmanager
from earthaccess.auth import netrc_path
from netrc            import NetrcParseError, netrc
from pathlib          import Path
from pydantic         import BaseModel, Field
from re               import DOTALL, compile, sub
from typing           import Self

from tidemark.sources.credentials.exceptions import Unsaved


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
    def entries(text: str) -> Iterator[tuple[str, slice]]:
        """
        Reads `text`, which `netrc` reads without an error, the way `netrc`
        reads it, yielding the machine each entry names beside the span from
        its `machine` keyword to the end of its last value, which leaves a
        comment or a blank line beside the entry outside it.

        A `default`, a `machine`, or a `macdef` closes the entry open before
        it, and a macro runs to the first empty line after its name. A token
        opening on `#` where a keyword belongs is passed over, along with
        the rest of its line where it sits on the line `netrc` last read
        from, inside an entry or as a bare `#` outside one.
        """
        name, start, end, after = None, 0, 0, 0

        while token := NetrcToken.read(text, after):
            alone, after = "\n" in text[after : token.start], token.after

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
                case _ if not alone and (name is not None or token.word == "#"):
                    after = text.find("\n", token.stop) + 1 or len(text)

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

    @contextmanager
    def kept(self) -> Iterator[None]:
        """
        Puts the file back as it was before the block wherever the block
        raises `Unsaved`, removing it where it was not there before.
        """
        before = self.path.read_bytes() if self.path.exists() else None

        try:
            yield
        except Unsaved:
            if before is None:
                self.path.unlink(missing_ok=True)
            else:
                self.path.write_bytes(before)

            raise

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
            NetrcParseError : When the file holds a line `netrc` cannot
                              read, which leaves what it holds as it was.
            Unsaved         : When the file as written no longer parses, or
                              reads any other entry or macro differently,
                              as a comment whose words `netrc` reads as
                              keywords after the saved entry can, which puts
                              the file back as it was.
        """
        with self.kept():
            self.path.touch(mode=0o600)
            self.path.chmod(0o600)  # `touch` sets the mode on creation alone.

            held  = netrc(self.path)
            text  = self.path.read_text(encoding="utf-8", newline="")
            entry = f"machine {host}\n\tlogin {login}\n\tpassword {password}"
            spans = dict(self.entries(text))

            if host in spans:
                text = text[: spans[host].start] + entry + text[spans[host].stop :]
            else:
                at        = spans["default"].start if "default" in spans else len(text)
                separator = "\n" if at and text[at - 1] != "\n" else ""
                text      = f"{text[:at]}{separator}{entry}\n{text[at:]}"

            self.path.write_text(text, encoding="utf-8", newline="")

            try:
                saved = netrc(self.path)
            except NetrcParseError as error:
                raise Unsaved from error

            if (
                saved.macros != held.macros
                or saved.hosts | {host: None} != held.hosts | {host: None}
            ):
                raise Unsaved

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
