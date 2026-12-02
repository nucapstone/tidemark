"""
Flags content a public-bound draft must not carry to GitHub, meaning a
local-only path citation, a mark or a word `Line` rules out, and a Key
Changes bullet that only supports another. The `drafts:lint` task runs it
over each draft path it is given, or over a draft from stdin for `-`. It
reads the draft as a `Body`, or as a `Spec` where it opens on frontmatter,
each Key Changes bullet that names a path as a `Bullet`, and each finding as
a `Violation`. It prints one line per finding as `path:line: kind (token) ->
snippet` and exits nonzero where any finding is more than a candidate.
"""

from bisect      import bisect_right
from collections import defaultdict
from functools   import cached_property
from itertools   import accumulate
from operator    import attrgetter
from pathlib     import Path
from pydantic    import BaseModel, ValidationError
from re          import DOTALL, MULTILINE, Match, Pattern, compile
from sys         import argv, exit, stderr, stdin
from typing      import ClassVar, Self
from yaml        import YAMLError, safe_dump, safe_load

from tidemark.tooling.repo.lines   import Line
from tidemark.tooling.repo.schemas import Frontmatter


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
        `.claude/docs/`, `.claude/rules/`, or `.claude/skills/`, rather than
        code a change ships.
        """
        return all(
            path.startswith(
                ("tests/", ".claude/docs/", ".claude/rules/", ".claude/skills/")
            )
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

    candidate: bool = False
    """
    Whether a reading round settles the violation, which then prints beside
    the findings and fails neither the lint nor a filing.
    """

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
        Sorts each violation in the draft by the line number, then the kind,
        then the token that matched.
        """
        return sorted(self.violations, key=attrgetter("number", "kind", "token"))

    @cached_property
    def lines(self) -> dict[int, str]:
        """
        Maps each line number to the text of that line.
        """
        return dict(self.numbered)

    @cached_property
    def numbered(self) -> list[tuple[int, str]]:
        """
        Numbers each line of the draft from one, the way an editor does.
        """
        return list(enumerate(self.text.splitlines(), 1))

    @property
    def prose(self) -> list[tuple[int, Line]]:
        """
        Numbers each line of the draft, reading every line outside a fenced
        block as `Line.outside_code` leaves it, so a prose check reads only
        the draft's own prose.
        """
        return [(
            number,
            Line(text=line).outside_code
        ) for number, line in self.unfenced]

    @property
    def supporting(self) -> list[Violation]:
        """
        Names each Key Changes bullet whose every path is a test or an
        instruction file, where another bullet names a path outside them,
        and gives the bullet's first path as the token. Such a bullet lists
        a piece of work that the bullet for the change it supports can name
        instead.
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

    @cached_property
    def unfenced(self) -> list[tuple[int, str]]:
        """
        Numbers each line of the draft, emptying every line of a fenced
        block and the fences around it.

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
                lines.append((number, ""))
            elif head in {"```", "~~~"}:
                fence = head
                lines.append((number, ""))
            else:
                lines.append((number, line))

        return lines

    @property
    def violations(self) -> list[Violation]:
        """
        Names each violation in the draft in the order its check reads
        it. For a banned mark or word, the snippet is the line as
        `Line.outside_code` leaves it.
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
        return cited + worded + self.supporting

    @classmethod
    def checked(cls, path: str) -> list[Violation]:
        """
        Reads the draft at `path`, or from standard input for `-`, as a
        `Spec` where it opens on frontmatter, and names each violation it
        carries, or the one error that kept it from being read.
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

        return (Spec if Spec.fence.match(text) else cls)(text=text).findings


class Spec(Body):
    """
    One issue spec, meaning the frontmatter `spec-writing.md` sets out above
    the body that becomes the issue, which `drafts:lint` reads from a draft
    and the Bash hook builds from a `gh` command, holding it to the checks
    that document names beside every check a `Body` takes.
    """

    enumerated: ClassVar[Pattern[str]] = compile(r"\d+\. (.*)")
    """
    One top-level numbered item, its text captured without its number.
    """

    fence: ClassVar[Pattern[str]] = compile(r"---\n(.*?)^---$", DOTALL | MULTILINE)
    """
    The frontmatter heading a draft, the YAML between two lines of three
    hyphens.
    """

    item: ClassVar[Pattern[str]] = compile(r" *(?:[-*+]|\d+[.)]) (.*)")
    """
    One list item, its text captured without its marker.
    """

    limits: ClassVar[dict[str, int]] = {"lead": 160, "requirement": 60, "title": 12}
    """
    The most words a lead, a numbered requirement, and a title each carry
    before the lint reports it, per `spec-writing.md` → The Checks a Spec
    Takes.
    """

    @property
    def block(self) -> str:
        """
        Reads the YAML between the frontmatter's fences.
        """
        return self.header.group(1)

    @cached_property
    def body(self) -> list[tuple[int, str]]:
        """
        Numbers each line below the frontmatter, emptying every line of a
        fenced block.
        """
        return self.unfenced[self.closing :]

    @cached_property
    def children(self) -> dict[int, list[tuple[int, int, str]]]:
        """
        Groups each nested list item under the line that leads it in, giving
        each item's line number, indent, and text.
        """
        children = defaultdict(list)
        above    = []

        for number, line in self.body:
            if not line.strip():
                continue
            indent = len(line) - len(line.lstrip(" "))
            if indent and (matched := self.item.fullmatch(line)):
                parent = next(
                    (earlier for earlier, depth in reversed(above) if depth < indent),
                    number
                )
                children[parent].append((number, indent, matched.group(1)))
            above.append((number, indent))

        return children

    @cached_property
    def closing(self) -> int:
        """
        Numbers the line the frontmatter closes on.
        """
        return self.header.group().count("\n") + 1

    @property
    def failing(self) -> list[Violation]:
        """
        Keeps each finding a reading round cannot settle, which is what
        fails the lint and denies a filing.
        """
        return [violation for violation in self.findings if not violation.candidate]

    @property
    def fields(self) -> dict[str, object]:
        """
        Reads the frontmatter as a mapping, which is empty where the YAML
        does not read or holds no mapping, since `frontmatter` reports both.
        """
        try:
            loaded = safe_load(self.block)
        except YAMLError:
            return {}
        return loaded if isinstance(loaded, dict) else {}

    @property
    def frontmatter(self) -> list[Violation]:
        """
        Names each fault in the frontmatter at the line of the field it sits
        in, meaning YAML that does not read, a field `Frontmatter` does not
        declare, a label the registry lacks, and a `depends` entry that is
        neither an issue number nor a slug.
        """
        try:
            Frontmatter.model_validate(safe_load(self.block) or {})
        except YAMLError as error:
            mark   = getattr(error, "problem_mark", None)
            number = mark.line + 2 if mark else 1
            return [
                Violation(
                    kind    = "frontmatter",
                    number  = number,
                    snippet = self.lines[number],
                    token   = getattr(error, "problem", None) or str(error)
                )
            ]
        except ValidationError as invalid:
            kinds  = {"depends": "depends entry", "labels": "unregistered label"}
            faults = {}
            for error in invalid.errors(include_url=False):
                field  = str(error["loc"][0]) if error["loc"] else ""
                number = self.keyed(field)
                if error["type"] == "extra_forbidden":
                    kind, token = "frontmatter field", field
                elif len(error["loc"]) > 1:
                    kind, token = kinds[field], str(error["input"])
                else:
                    kind, token = "frontmatter", field or error["msg"]
                faults.setdefault(
                    error["loc"][:2],
                    Violation(
                        kind    = kind,
                        number  = number,
                        snippet = self.lines[number],
                        token   = token
                    )
                )
            return list(faults.values())

        return []

    @cached_property
    def header(self) -> Match[str]:
        """
        Finds the frontmatter at the head of the spec, which `Body.checked`
        matched before building it and `posted` writes.
        """
        return self.fence.match(self.text)

    @cached_property
    def heading(self) -> int | None:
        """
        Finds the line `### Requirements` sits on, or `None` where the spec
        carries no such section.
        """
        return next(
            (
                number
                for number, line in self.body
                if line.strip() == "### Requirements"
            ),
            None
        )

    @cached_property
    def lead(self) -> list[tuple[int, Line]]:
        """
        Numbers each line of the lead, which runs from the frontmatter to
        `### Requirements` or to the end where no such heading appears,
        leaving out each footnote definition.
        """
        end = self.heading or len(self.numbered) + 1
        return [
            (number, Line(text=line))
            for number, line in self.body
            if number < end and not line.startswith("[^")
        ]

    @property
    def lengths(self) -> list[Violation]:
        """
        Names the title, the lead, and each numbered requirement past its
        limit, the lead at the line on which its words exceed the limit and
        a requirement as a candidate.
        """
        flagged = []

        if isinstance(title := self.fields.get("title"), str):
            if (count := Line(text=title).word_count) > self.limits["title"]:
                number = self.keyed("title")
                flagged.append(
                    Violation(
                        kind    = "long title",
                        number  = number,
                        snippet = self.lines[number],
                        token   = f"{count} words"
                    )
                )

        running = list(accumulate(line.word_count for _, line in self.lead))
        if running and running[-1] > self.limits["lead"]:
            number, line = self.lead[bisect_right(running, self.limits["lead"])]
            flagged.append(
                Violation(
                    kind    = "long lead",
                    number  = number,
                    snippet = line.text.strip(),
                    token   = f"{running[-1]} words"
                )
            )

        flagged += [
            Violation(
                candidate = True,
                kind      = "long requirement",
                number    = number,
                snippet   = text.strip(),
                token     = f"{count} words"
            )
            for number, text in self.requirements
            if (count := Line(text=text).word_count) > self.limits["requirement"]
        ]

        return flagged

    @property
    def links(self) -> list[Violation]:
        """
        Names every address on `tidemark.fyi` the body links outside bold.
        """
        return [
            Violation(
                kind    = "site link",
                number  = number,
                snippet = line.strip(),
                token   = address
            )
            for number, line in self.body
            for address in Line(text=line).unbolded
        ]

    @property
    def lists(self) -> list[Violation]:
        """
        Names each nested list whose lead-in lacks its `:`, each child off
        the three-space indent, and each child whose trailing period differs
        from its first sibling's, per `writing-style.md` → Lists.
        """
        flagged = []

        for parent, group in self.children.items():
            if not self.lines[parent].rstrip().endswith(":"):
                flagged.append(
                    Violation(
                        kind    = "list lead-in",
                        number  = parent,
                        snippet = self.lines[parent].strip(),
                        token   = self.lines[parent].split()[-1]
                    )
                )
            flagged += [
                Violation(
                    kind    = "list indent",
                    number  = number,
                    snippet = text,
                    token   = f"{indent} spaces"
                )
                for number, indent, text in group
                if indent % 3
            ]
            ends = [
                (number, text.rstrip().endswith("."), text)
                for number, _, text in group
                if not text.rstrip().endswith(":")
            ]
            flagged += [
                Violation(
                    kind    = "list period",
                    number  = number,
                    snippet = text,
                    token   = "." if period else "no period"
                )
                for number, period, text in ends[1:]
                if period != ends[0][1]
            ]

        return flagged

    @cached_property
    def requirements(self) -> list[tuple[int, str]]:
        """
        Numbers each top-level requirement below `### Requirements`, its
        number dropped.
        """
        if self.heading is None:
            return []
        return [
            (number, matched.group(1))
            for number, line in self.body
            if number > self.heading and (matched := self.enumerated.fullmatch(line))
        ]

    @property
    def sections(self) -> list[Violation]:
        """
        Names a `### Requirements` section holding fewer than three numbered
        requirements.
        """
        if self.heading is None or len(self.requirements) >= 3:
            return []
        return [
            Violation(
                kind    = "few requirements",
                number  = self.heading,
                snippet = self.lines[self.heading],
                token   = f"{len(self.requirements)} requirements"
            )
        ]

    @property
    def violations(self) -> list[Violation]:
        """
        Names each violation `Body` reports beside each fault in the
        frontmatter, the lengths, the Requirements section, the nested
        lists, and the links to the site.
        """
        return (
            super().violations
            + self.frontmatter
            + self.lengths
            + self.lists
            + self.links
            + self.sections
        )

    def keyed(self, field: str) -> int:
        """
        Finds the frontmatter line naming `field`, or the opening fence
        where no line does.
        """
        return next(
            (
                number
                for number, line in self.numbered[1 : self.closing - 1]
                if line.partition(":")[0].strip() == field
            ),
            1
        )

    @classmethod
    def posted(cls, body: str, **fields: object) -> Self:
        """
        Builds the spec a `gh` command files, writing the title and the
        labels it names as frontmatter above the text of the file it names
        through `--body-file`.
        """
        return cls(text=f"---\n{safe_dump(fields, allow_unicode=True)}---\n\n{body}")


def main(arguments: list[str]) -> int:
    """
    Prints every finding across the drafts `arguments` names and returns the
    exit status, `2` for no arguments, `1` for any finding a reading round
    cannot settle, and `0` otherwise, printing `clean` where nothing fired.
    """
    if not arguments:
        print("usage: drafts.py <draft.md|-> [<draft.md> ...]", file=stderr)
        return 2

    found = [
        ("stdin" if path == "-" else path, violation)
        for path in arguments
        for violation in Body.checked(path)
    ]

    for label, violation in found:
        print(violation.reported(label))

    if not found:
        print("clean")

    return 1 if any(not violation.candidate for _, violation in found) else 0


if __name__ == "__main__":
    exit(main(argv[1:]))
