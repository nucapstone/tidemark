"""
Checks each `Bash` tool command against the git and file rules the project
keeps, denying a shallow fetch or a pathspec checkout inside the workspace,
a push to main or a forced push, a stash another session can reach, and
a notebook write, and otherwise returning the commit advisory and the
advisories the files it writes call for.
"""

from pathlib import Path

from hooks          import shell
from hooks.paths    import Checkout
from hooks.protocol import Request, Verdict


def denial(calls: list[tuple[shell.Git, Path]], shared: Path) -> str | None:
    """
    Returns the `[deny]` key for the first `git` call the project forbids,
    given each call beside the directory it runs in, or `None`.

    A call counts as live when it runs inside the tree `shared` names, since
    the bare clone and the sibling worktrees are the shared state these
    denials guard.
    """
    for call, directory in calls:
        live = directory.is_relative_to(shared)
        match call.subcommand:
            case "fetch" | "pull" if live and call.shallow : return "shallow"
            case "checkout" if live and call.pathspec      : return "pathspec"
            case "push" if call.forced             : return "push"
            case "stash" if live and call.untagged : return "stash"
    return None


def run(request: Request) -> Verdict:
    """
    Returns the verdict for the command in a `Bash` payload, reading each
    `git` call's directory from its `-C` options and any `cd` before it.

    The payload's own directory is resolved before anything compares against
    it, since a session under a symlinked path would otherwise report a
    directory that no rule matches.
    """
    checkout = Checkout()
    resolve  = checkout.resolve
    script   = shell.Script.parsed(request.arguments.command)
    here     = request.cwd.resolve()
    calls    = []

    for args in script.commands:
        match args, shell.Git.from_argv(args):
            case ("cd" | "pushd", target, *_), _: here = resolve(here, target)
            case _, shell.Git(directory=directory) as call:
                calls.append((call, resolve(here, directory) if directory else here))

    rules   = [checkout.rule(resolve(here, path)) for path in script.writes]
    denials = [denial(calls, checkout.shared), *(rule.deny for rule in rules)]

    if deny := next(filter(None, denials), None):
        return Verdict(deny=deny)

    keys = [key for rule in rules for key in rule.advice]

    if any(call.subcommand == "commit" for call, _ in calls):
        keys.insert(0, "commit")

    return Verdict(advice=tuple(dict.fromkeys(keys)))


