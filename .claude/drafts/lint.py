"""
Flags content a public-bound draft must not carry to GitHub.

Checks a PR body or issue spec for local-only path citations beside the
marks and words `drafts.rules` rules out. Prints one line per finding
as `path:line: kind (token) -> snippet` and exits nonzero when any fire,
leaving a clean draft to print `clean` and exit zero. Pass one or more draft
paths as arguments, or `-` to read a draft from stdin. The `drafts:lint`
task runs it.
"""

from collections.abc import Iterator
from pathlib         import Path
from sys             import argv, exit, stderr, stdin

from drafts.rules    import LOCAL_PATH, banned, outside_code, outside_links


def check(path: str) -> list[tuple[int, str, str, str]]:
    """
    Returns one finding per violation in the draft at `path`, each carrying
    the line number, the kind, the token that fired, and the line it sits
    on, in that order so a sort reads the findings down the page. Reading
    `-` takes the draft from standard input.
    """
    try:
        text = stdin.read() if path == "-" else Path(path).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as error:
        return [(0, "unreadable", str(error), path)]

    # The path scan keeps code spans, since a backticked citation still ships.
    findings = [
        (number, "local-only path", match.group(1), line.strip())
        for number, line in enumerate(text.splitlines(), 1)
        for match in LOCAL_PATH.finditer(outside_links(line))
    ]
    findings += [
        (number, kind, token, line.strip())
        for number, line in prose(text)
        for kind, token in banned(line)
    ]

    return sorted(findings)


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
        for number, kind, token, snippet in check(path):
            failed = True
            # 120 characters keeps a finding on one line beside its location.
            print(f"{label}:{number}: {kind} ({token!r}) -> {snippet[:120]}")

    if not failed:
        print("clean")

    return 1 if failed else 0


def prose(text: str) -> Iterator[tuple[int, str]]:
    """
    Yields each line of `text` beside its number, with a fenced block, an
    inline code span, and a link dropped, so a prose check reads only what
    the draft says in its own voice.

    A fence opens on three backticks or three tildes and closes on the
    mark that opened it, so a block holding one mark inside the other stays
    whole.
    """
    fence = ""

    for number, line in enumerate(text.splitlines(), 1):
        opener = next(
            (mark for mark in ("```", "~~~") if line.lstrip().startswith(mark)),
            ""
        )

        if fence:
            if opener == fence:
                fence = ""
            yield number, ""
        elif opener:
            fence = opener
            yield number, ""
        else:
            yield number, outside_code(line)


if __name__ == "__main__":
    exit(main(argv[1:]))
