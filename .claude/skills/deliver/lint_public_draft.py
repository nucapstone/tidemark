"""
Flags content a public-bound draft must not carry to GitHub.

Checks a PR body or issue spec for local-only path citations, em-dashes,
semicolon clause connectives, and the banned words. Prints one line per
finding as `path:line: kind (token) -> snippet` and exits nonzero when any
fire, leaving a clean draft to print `clean` and exit zero. Pass one or more
draft paths as arguments, or `-` to read a draft from stdin.
"""

from collections.abc import Iterator
from re              import IGNORECASE, compile, sub
from sys             import argv, exit, stderr, stdin

# Artifacts that `git ls-files` never returns, forbidden in a body even when
# wrapped in backticks. The `~/.claude/` here is the user's own global
# folder, whereas the project's `.claude/` is tracked and citable. The
# lookbehind keeps a prefix from matching
# mid-token, so `mydocs/unfiled/` stays clear. The repository's own `docs/` is
# tracked and is the site, so only its parent-level namesakes are listed, and
# a `~/` narrows to the doc and config homes, leaving runtime cache paths
# (`~/.cache`) alone. The git ls-files cross-check in the skill is the real
# test and catches the long tail this misses.
LOCAL_PATH = compile(
    r"(?<![\w.])("
    r"~/Documents/|~/\.claude/|/Users/|docs/unfiled/|docs/class/|docs/identity/"
    r")"
)
BANNED_WORD = compile(r"\b(footgun|namely)\b", IGNORECASE)
# External links carry `/docs/` path segments and query semicolons, so URLs are
# blanked before either scan to keep them from reading as local citations.
URL     = compile(r"https?://\S+")
EM_DASH = "—"


def check(path: str) -> list[tuple[int, str, str, str]]:
    """
    Returns one finding per violation in the draft at `path`, each carrying
    the line number, the kind, the token that fired, and the line it sits
    on, sorted by line. Reading `-` takes the draft from standard input.
    """
    findings = []
    if path == "-":
        text = stdin.read()
    else:
        try:
            with open(path, encoding="utf-8") as handle:
                text = handle.read()
        except (OSError, UnicodeDecodeError) as error:
            return [(0, "unreadable", str(error), path)]
    # The path scan reads raw lines with URLs blanked, since a backticked
    # citation still ships but an external link is not a local path.
    for number, line in enumerate(text.splitlines(), 1):
        for match in LOCAL_PATH.finditer(URL.sub(" ", line)):
            findings.append((number, "local-only path", match.group(1), line.strip()))
    # The connective and word scans read code-stripped lines.
    for number, line in prose_lines(text):
        if EM_DASH in line:
            findings.append((number, "em-dash", EM_DASH, line.strip()))
        if "; " in line:
            findings.append((number, "semicolon connective", "; ", line.strip()))
        word = BANNED_WORD.search(line)
        if word:
            findings.append((number, "banned word", word.group(1), line.strip()))
    findings.sort()
    return findings


def main(arguments: list[str]) -> int:
    """
    Prints every finding across the drafts `arguments` names and returns the
    exit status, `2` for no arguments, `1` for any finding, and `0` for a
    clean run, which prints `clean`.
    """
    if not arguments:
        print("usage: lint_public_draft.py <draft.md|-> [<draft.md> ...]", file=stderr)
        return 2
    failed = False
    for path in arguments:
        label = "stdin" if path == "-" else path
        for number, kind, token, snippet in check(path):
            failed = True
            print(f"{label}:{number}: {kind} ({token!r}) -> {snippet[:120]}")
    if not failed:
        print("clean")
    return 1 if failed else 0


def prose_lines(text: str) -> Iterator[tuple[int, str]]:
    """
    Yields each line of `text` beside its number, with fenced blocks and
    inline code spans blanked, so the prose-only checks never fire on code.
    """
    in_fence = False
    for number, line in enumerate(text.splitlines(), 1):
        if line.lstrip().startswith("```"):
            in_fence = not in_fence
            yield number, ""
            continue
        if in_fence:
            yield number, ""
            continue
        yield number, URL.sub(" ", sub(r"`[^`]*`", "", line))


if __name__ == "__main__":
    exit(main(argv[1:]))
