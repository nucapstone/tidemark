"""
Checks each `Bash` tool command against the git and file rules the project
keeps, denying a shallow fetch or a pathspec checkout inside the workspace,
a push to main or a forced push, a stash another session can reach, and a
notebook write, and otherwise returning the commit advisory, the PR body
advisory ahead of a draft lint, a `gh pr create`, or a `gh pr edit`, and the
advisories the files it writes call for.
"""

from pathlib import Path

from hooks.git      import Git
from hooks.paths    import Checkout
from hooks.protocol import Request, Verdict
from hooks.shell    import Script


def denial(calls: list[tuple[Git, Path]], shared: Path) -> str | None:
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
    `git` call's directory from its `-C` options and any `cd` before it,
    where a bare `cd` moves to the home directory, `cd -` and `popd` move
    back to the directory before it, and a subshell keeps its own scope that
    closes at its end, the way a shell reads each.

    The payload's own directory is resolved before anything compares against
    it, since a session under a symlinked path would otherwise report a
    directory that no rule matches.
    """
    checkout = Checkout()
    resolve  = checkout.resolve
    script   = Script.parsed(request.arguments.command)
    here     = request.cwd.resolve()
    calls    = []
    previous = here
    scopes   = []

    for args, depth in zip(script.commands, script.depths):
        while len(scopes) > depth:
            here, previous = scopes.pop()
        while len(scopes) < depth:
            scopes.append((here, previous))

        match args, Git.from_argv(args):
            case ("cd" | "pushd", *rest), _:
                target         = rest[0] if rest else "~"
                moved          = previous if target == "-" else resolve(here, target)
                here, previous = moved, here
            case ("popd", *_), _: here, previous = previous, here
            case _, Git(directory=directory) as call:
                calls.append((call, resolve(here, directory) if directory else here))

    commits = any(call.subcommand == "commit" for call, _ in calls)
    drafts  = any(
        args[:3] in {("gh", "pr", "create"), ("gh", "pr", "edit")}
        or (args[:1] == ("mise",) and "drafts:lint" in args)
        for args in script.commands
    )

    return Verdict.merged(
        Verdict(deny=denial(calls, checkout.shared)),
        Verdict(advice=("commit",)) if commits else Verdict(),
        Verdict(advice=("pr",)) if drafts else Verdict(),
        *(checkout.rule(resolve(here, path)) for path in script.writes)
    )
