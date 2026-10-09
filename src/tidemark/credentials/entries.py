"""
Holds `NetrcFile`, the `~/.netrc` file each login writes its own entry into,
which changes only the lines of that entry and leaves every other line of
the file as it was.
"""

from collections.abc  import Iterator
from contextlib       import contextmanager
from earthaccess.auth import netrc_path
from netrc            import netrc
from pathlib          import Path
from pydantic         import BaseModel, Field
from re               import DOTALL, compile

from tidemark.credentials.exceptions import Unsaved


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
        it, a macro runs to the first empty line after its name, and a `#`
        where a keyword belongs runs to the end of its line, as does any
        other word there.

        A token is a quoted value running to its closing quote or a bare one
        running to whitespace, each taking the character after a backslash
        as it stands, as `netrc` reads one.
        """
        token = compile(r'"(?:\\.|[^"\\])*"?|(?:\\.|[^\t\n\r \\])+', DOTALL)
        name  = None
        position = start = end = 0

        while found := token.search(text, position):
            word, position = found[0], found.end()

            if word in {"default", "macdef", "machine"} and name is not None:
                yield name, slice(start, end)
                name = None

            match word:
                case "default": name, start, end = word, found.start(), position
                case "macdef":
                    position = text.index(
                        "\n\n",
                        token.search(text, position).end()
                    ) + 2
                case "machine" | "login" | "user" | "account" | "password" if (
                    value := token.search(text, position)
                ):
                    position = end = value.end()

                    if word == "machine":
                        name, start = value[0], found.start()
                case _: position = text.find("\n", position) + 1 or len(text)

        if name is not None:
            yield name, slice(start, end)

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
                self.path.unlink()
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
        try:
            return netrc(self.path).hosts.get(host, ("",))[0]
        except FileNotFoundError:
            return ""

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
        """
        self.path.touch(mode=0o600)
        self.path.chmod(0o600)  # `touch` sets the mode on creation alone.
        netrc(self.path)

        text  = self.path.read_text(encoding="utf-8")
        entry = f"machine {host}\n\tlogin {login}\n\tpassword {password}"
        spans = dict(self.entries(text))

        if host in spans:
            text = text[: spans[host].start] + entry + text[spans[host].stop :]
        else:
            at        = spans["default"].start if "default" in spans else len(text)
            separator = "\n" if at and text[at - 1] != "\n" else ""
            text      = f"{text[:at]}{separator}{entry}\n{text[at:]}"

        self.path.write_text(text, encoding="utf-8")
