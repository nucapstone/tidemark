"""
Checks each `Bash` tool command against the git and file rules the project
keeps, denying a shallow fetch or a pathspec checkout inside the workspace,
a push to main or a forced push, a stash another session can reach, and
a notebook write, and otherwise returning the commit advisory and the
advisories the files it writes call for.
"""

from os      import getcwd
from os.path import expandvars
from pathlib import Path

from hooks          import paths, shell
from hooks.protocol import Verdict


def denial(calls: list[tuple[shell.Git, Path]]) -> str | None:
    """
    Returns the `[deny]` key for the first `git` call the project forbids,
    given each call beside the directory it runs in, or `None`.

    A call counts as live when it runs inside the workspace that holds every
    worktree, falling back to this checkout where no such workspace sits
    above it, since the bare clone and the sibling worktrees are the shared
    state these denials guard.
    """
    base = paths.workspace() or paths.root()
    for call, directory in calls:
        live = directory.is_relative_to(base)
        match call.subcommand:
            case "fetch" | "pull" if live and shallow(call.args) : return "shallow"
            case "checkout" if live and pathspec(call.args)      : return "pathspec"
            case "push" if forced(call.args)             : return "push"
            case "stash" if live and untagged(call.args) : return "stash"
    return None


def forced(args: tuple[str, ...]) -> bool:
    """
    Reports whether `git push` arguments force the push, push every ref, or
    name `main` as a destination.
    """
    flags = {arg.split("=")[0] for arg in args if arg.startswith("-")}
    refs  = shell.operands(
        args,
        {"--exec", "--push-option", "--receive-pack", "--repo", "-o"}
    )[1:]
    if flags & {"--all", "--branches", "--mirror"}:
        return True
    if any(ref.startswith("+") for ref in refs):
        return True
    if any(flag.startswith("--force") or shell.short(flag, "f") for flag in flags):
        return True
    return bool({ref.rpartition(":")[2] for ref in refs} & {"main", "refs/heads/main"})


def pathspec(args: tuple[str, ...]) -> bool:
    """
    Reports whether `git checkout` arguments name a ref followed by paths,
    with or without a `--` between them, the form that stages that ref's
    copy of each path into the index. Every operand after the first counts
    as a path.
    """
    rest = shell.operands(args, {"--orphan", "-B", "-b"})
    return len(rest) > 1 and "--" not in args[: len(args) - len(rest)]


def resolve(cwd: Path, word: str) -> Path:
    """
    Returns the absolute, normalized path `word` names from `cwd`, with a
    leading `~` and any `$VAR` expanded.
    """
    return (cwd / Path(expandvars(word)).expanduser()).resolve()


def run(payload: dict) -> Verdict:
    """
    Returns the verdict for the command in a `Bash` payload, reading each
    `git` call's directory from its `-C` options and any `cd` before it.

    The payload's own directory is resolved before anything compares against
    it, since a session under a symlinked path would otherwise report a
    directory that no rule matches.
    """
    script = shell.parse(payload.get("tool_input", {}).get("command", ""))
    here   = Path(payload.get("cwd") or getcwd()).resolve()
    calls  = []
    for args in script.commands:
        match args, shell.git(args):
            case ("cd" | "pushd", target, *_), _: here = resolve(here, target)
            case _, shell.Git(directory=directory) as call:
                calls.append((call, resolve(here, directory) if directory else here))
    rules   = [paths.rule(resolve(here, path)) for path in script.writes]
    denials = [denial(calls), *(rule.deny for rule in rules)]
    if deny := next(filter(None, denials), None):
        return Verdict(deny=deny)
    keys = [key for rule in rules for key in rule.advice]
    if any(call.subcommand == "commit" for call, _ in calls):
        keys.insert(0, "commit")
    return Verdict(advice=tuple(dict.fromkeys(keys)))


def shallow(args: tuple[str, ...]) -> bool:
    """
    Reports whether `git fetch` or `git pull` arguments limit the history
    depth, the forms that write `.bare/shallow`.
    """
    return any(arg.startswith(("--deepen", "--depth", "--shallow-")) for arg in args)


def untagged(args: tuple[str, ...]) -> bool:
    """
    Reports whether `git stash` arguments pop or clear the shared stack,
    drop or branch from its top entry without naming one, or create an entry
    with no message, the forms that can take or destroy another session's
    entry. A help request counts as none of them.
    """
    if {"--help", "-h"} & set(args):
        return False
    match args:
        case ("clear" | "pop", *_) : return True
        case ("drop", *rest)       : return not shell.operands(tuple(rest), set())
        case ("branch", *rest)     : return len(shell.operands(tuple(rest), set())) < 2
        case ("save", *rest)       : return all(arg.startswith("-") for arg in rest)
        case (first, *_) if first != "push" and not first.startswith("-"): return False
    return not {"--message", "-m"} & set(shell.spread(args, frozenset("m")))
