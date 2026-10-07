"""
Checks each `Bash` tool command against the git and file rules the
project keeps. It denies a shallow fetch or a pathspec checkout inside the
workspace, a push to main or a forced push, a stash another session can
reach, a notebook write, any command that removes a file, and an issue filed
or edited around `/file`. Otherwise it returns the commit advisory, the
merge advisory when a command merges `main` into the branch, the PR body
advisory ahead of a draft lint, a `gh pr create`, or a `gh pr edit`, the
sandbox advisory when a call keeps a command `excludedCommands` names inside
the sandbox, and the advisory the path rules attach to each file the command
writes.
"""

from collections.abc import Iterator
from itertools       import takewhile
from pathlib         import Path
from shlex           import join

from hooks.gh       import Gh
from hooks.git      import Git
from hooks.options  import program
from hooks.paths    import Checkout
from hooks.protocol import Request, Verdict
from hooks.sandbox  import Sandbox
from hooks.shell    import Script


def executed(args: tuple[str, ...]) -> Iterator[tuple[str, ...]]:
    """
    Yields each command a `find` runs through `-exec`, `-execdir`, `-ok`,
    or `-okdir`, parsed again as a shell script, which reads past a wrapper
    such as `sudo` and into a script handed to `sh -c`.
    """
    for index, flag in enumerate(args):
        if flag in {"-exec", "-execdir", "-ok", "-okdir"}:
            words = takewhile(
                lambda word: word not in {"+", ";"},
                args[index + 1 :]
            )
            yield from Script.parsed(join(words)).commands


def merges(calls: list[tuple[Git, Path]]) -> bool:
    """
    Tells whether any call merges `main` into the branch, given each call
    beside the directory it runs in. Such a call is a `merge`, a `pull`,
    or a `rebase` naming `main` or `origin/main`, other than a `merge` or a
    `pull` run with `--ff-only`, or a `commit` or a `merge --continue` in a
    checkout where a merge is in progress.
    """
    for call, directory in calls:
        match call.subcommand, call.args:
            case "merge" | "pull" | "rebase", rest if (
                {"main", "origin/main"} & set(rest) and "--ff-only" not in rest
            ):
                return True
            case ("commit", _) | ("merge", ("--continue",)) if (
                Checkout.holding(directory).merging
            ):
                return True
    return False


def removes(args: tuple[str, ...]) -> bool:
    """
    Tells whether a command removes a file, meaning any of the following:

    - An `rm`, an `rmdir`, or an `unlink`
    - A `find` carrying `-delete`, or running a command that removes a
      file through `-exec`, `-execdir`, `-ok`, or `-okdir`
    - A `git clean` that is not a dry run
    """
    name = program(args[0])

    match name, Git.from_argv(args):
        case _, _ if name in {"rm", "rmdir", "unlink"}: return True
        case "find", _: return "-delete" in args or any(map(removes, executed(args)))
        case _, Git(subcommand="clean") as call: return call.cleans

    return False


def run(request: Request) -> Verdict:
    """
    Decides the verdict for the command in a `Bash` payload, reading each
    `git` call's directory from its `-C` options and any `cd` before it, the
    way a shell reads each. A bare `cd` moves to the home directory, `cd -`
    and `popd` move back to the directory before it, and a subshell keeps
    its own scope that closes at its end.

    A `cd` holds for each later command joined to the one before it by `&&`.
    The shell runs a command after a `;` or a newline whatever the command
    before it returned, and one after an `||` only once that command has
    failed, so once such a command follows a `cd` away from the payload's
    directory, every `git` call from it on in that scope is read as running
    in the checkout.

    The payload's own directory is resolved before anything compares against
    it, since a session under a symlinked path would otherwise report a
    directory that no rule matches.
    """
    checkout = Checkout()
    resolve  = checkout.resolve
    script   = Script.parsed(request.arguments.command)
    start    = request.cwd.resolve()
    calls    = []
    here     = start
    issues   = []
    previous = start
    scopes   = []
    unsure   = False

    for args, depth, join in zip(script.commands, script.depths, script.joins):
        while len(scopes) > depth:
            here, previous, unsure = scopes.pop()
        unsure |= here != start and join != "&&"
        while len(scopes) < depth:
            scopes.append((here, previous, unsure))

        match args, Git.from_argv(args):
            case ("cd" | "pushd", *rest), _:
                destination    = rest[0] if rest else "~"
                here, previous = (
                    previous if destination == "-" else resolve(here, destination),
                    here
                )
            case ("popd", *_), _: here, previous = previous, here
            case _, Git(directory=directory) as call:
                ran = checkout.root if unsure else here
                calls.append((call, resolve(ran, directory) if directory else ran))
            case _, None if issue := Gh.from_argv(args, here): issues.append(issue)

    commits = any(call.subcommand == "commit" for call, _ in calls)
    drafts  = any(
        args[:3] in {("gh", "pr", "create"), ("gh", "pr", "edit")}
        or (args[:1] == ("mise",) and "drafts:lint" in args)
        for args in script.commands
    )
    kept = Sandbox.declared().keeps(script)

    return Verdict.merged(
        *(
            Verdict(deny=call.denial(directory.is_relative_to(checkout.shared)))
            for call, directory in calls
        ),
        Verdict(deny="remove") if any(map(removes, script.commands)) else Verdict(),
        *(Verdict(deny=issue.denial()) for issue in issues),
        Verdict(advice=("commit",)) if commits else Verdict(),
        Verdict(advice=("merge",)) if merges(calls) else Verdict(),
        Verdict(advice=("pr",)) if drafts else Verdict(),
        Verdict(advice=("sandboxed",)) if kept else Verdict(),
        *(checkout.rule(resolve(here, path)) for path in script.writes)
    )
