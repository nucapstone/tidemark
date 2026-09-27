"""
Flags content a public-bound draft must not carry to GitHub, meaning a
local-only path citation, a mark or a word `Line` rules out, and a Key
Changes bullet that only supports another. The `drafts:lint` task runs it
over each draft path it is given, or over a draft from stdin for `-`. It
reads the draft as a `Body` and each Key Changes bullet that names a path
as a `Bullet`, and records each finding as a `Violation`. It prints one line
per finding as `path:line: kind (token) -> snippet` and exits nonzero where
there is any finding.
"""

from functools import cached_property
from operator  import attrgetter
from pathlib   import Path
from pydantic  import BaseModel
from re        import Pattern, compile
from sys       import argv, exit, stderr, stdin
from typing    import ClassVar

from drafts.rules import Line


class Bullet(BaseModel, extra="forbid", frozen=True):
    """
    One bullet of a draft's Key Changes section, beside the number of the
    line it sits on.
    """

    code     : ClassVar[Pattern[str]] = compile(r"`([^`]+)`")
    pathlike : ClassVar[Pattern[str]] = compile(r"/|\.(css|json|md|py|toml|ts|ya?ml)$")

    number : int
    text   : str

    @property
    def instructs(self) -> bool:
        """
        Tells whether every path the bullet names is a test or an
        instruction file, meaning a Markdown file or anything under
        `.claude/docs/` or `.claude/skills/`, rather than code a change
        ships.
        """
        return all(
            path.startswith(("tests/", ".claude/docs/", ".claude/skills/"))
            or "/tests/" in path
            or path.endswith(".md")
            for path in self.paths
        )

    @property
    def paths(self) -> list[str]:
        """
        Reads every code span in the bullet that names a path.
        """
        return list(filter(self.pathlike.search, self.code.findall(self.text)))


class Violation(BaseModel, extra="forbid", frozen=True):
    """
    One thing a draft must not carry, at the number of the line it sits on,
    naming its kind, the token that matched, and the text of that line.
    """

    kind    : str
    number  : int
    snippet : str
    token   : str

    def reported(self, label: str) -> str:
        """
        Formats the line the lint prints for the violation, prefixed with
        `label`, the path of the draft or `stdin`.
        """
        # 120 characters keeps a finding on one line beside its location.
        return (
            f"{label}:{self.number}: {self.kind} ({self.token!r}) -> "
            f"{self.snippet[:120]}"
        )


class Body(BaseModel, extra="forbid", frozen=True):
    """
    One draft bound for GitHub, such as a PR body or an issue spec.
    """

    text: str

    @cached_property
    def bullets(self) -> list[Bullet]:
        """
        Reads every Key Changes bullet that names at least one path.
        """
        bullets = []
        section = False

        for number, line in self.numbered:
            if line.startswith("#"):
                section = "Key Changes" in line
            elif section and line.startswith("- "):
                bullet = Bullet(number=number, text=line.strip())
                if bullet.paths:
                    bullets.append(bullet)

        return bullets

    @property
    def findings(self) -> list[Violation]:
        """
        Names each violation in the draft, sorted by the line number, then
        the kind, then the token that matched. For a banned mark or word,
        the snippet is the line as `Line.outside_code` leaves it.
        """
        cited = [
            Violation(
                kind    = "local-only path",
                number  = number,
                snippet = line.strip(),
                token   = path
            )
            for number, line in self.numbered
            for path in Line(text=line).cited
        ]
        worded = [
            Violation(
                kind    = kind,
                number  = number,
                snippet = line.text,
                token   = token
            )
            for number, line in self.prose
            for kind, token in line.banned
        ]
        return sorted(
            cited + worded + self.supporting,
            key = attrgetter("number", "kind", "token")
        )

    @cached_property
    def numbered(self) -> list[tuple[int, str]]:
        """
        Numbers each line of the draft from one, the way an editor does.
        """
        return list(enumerate(self.text.splitlines(), 1))

    @property
    def prose(self) -> list[tuple[int, Line]]:
        """
        Numbers each line of the draft, emptying every line of a fenced
        block and reading every other line as `Line.outside_code` leaves it,
        so a prose check reads only the draft's own prose.

        A fence opens on three backticks or three tildes and closes on the
        mark that opened it, so a block holding one mark inside the other
        stays whole.
        """
        fence = ""
        lines = []

        for number, line in self.numbered:
            head = line.lstrip()[:3]

            if fence:
                if head == fence:
                    fence = ""
                lines.append((number, Line(text="")))
            elif head in {"```", "~~~"}:
                fence = head
                lines.append((number, Line(text="")))
            else:
                lines.append((number, Line(text=line).outside_code))

        return lines

    @property
    def supporting(self) -> list[Violation]:
        """
        Names each Key Changes bullet whose every path is a test or an
        instruction file, where another bullet names a path outside them,
        and gives the bullet's first path as the token. Such a bullet lists
        a step that the bullet for the change it supports can name instead.
        """
        if all(bullet.instructs for bullet in self.bullets):
            return []

        return [
            Violation(
                kind    = "supporting bullet",
                number  = bullet.number,
                snippet = bullet.text,
                token   = bullet.paths[0]
            )
            for bullet in self.bullets
            if bullet.instructs
        ]

    @classmethod
    def checked(cls, path: str) -> list[Violation]:
        """
        Reads the draft at `path`, or from standard input for `-`, and names
        each violation it carries, or the one error that kept it from being
        read.
        """
        try:
            text = stdin.read() if path == "-" else Path(path).read_text(
                encoding = "utf-8"
            )
        except (OSError, UnicodeDecodeError) as error:
            return [
                Violation(
                    kind    = "unreadable",
                    number  = 0,
                    snippet = path,
                    token   = str(error)
                )
            ]

        return cls(text=text).findings


def main(arguments: list[str]) -> int:
    """
    Prints every finding across the drafts `arguments` names and returns the
    exit status, `2` for no arguments, `1` for any finding, and `0` for a
    clean run, which prints `clean`.
    """
    if not arguments:
        print("usage: lint.py <draft.md|-> [<draft.md> ...]", file=stderr)
        return 2

    failed = False

    for path in arguments:
        label = "stdin" if path == "-" else path
        for violation in Body.checked(path):
            failed = True
            print(violation.reported(label))

    if not failed:
        print("clean")

    return 1 if failed else 0


if __name__ == "__main__":
    exit(main(argv[1:]))
