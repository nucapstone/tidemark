"""
Checks each `Bash` tool command against the git and file rules the
project keeps. It denies a shallow fetch or a pathspec checkout inside
the workspace, a push to main or a forced push, a stash another session
can reach, a notebook write, any command that removes a file, and an issue
filed or edited around `/file`. Otherwise it returns the commit advisory,
beside the part of the conventional form a commit message lacks and the
steps its build has not completed, the merge advisory when a command merges
`main` into the branch, the PR body advisory ahead of a draft lint, a `gh pr
create`, or a `gh pr edit`, and the advisory the path rules attach to each
file the command writes, beside the `links` advisory where it writes the
decisions queue or a handoff file and names a number without its link.
"""

from collections.abc import Iterator
from dataclasses     import dataclass, replace
from itertools       import takewhile
from pathlib         import Path
from shlex           import join
from typing          import Self

from hooks.gh       import Gh
from hooks.git      import Git
from hooks.options  import program
from hooks.paths    import Checkout
from hooks.protocol import Advice, Handoff, Request, Verdict
from hooks.shell    import Script


@dataclass(frozen=True)
class Place:
    """
    A directory the shell moves to as a command line runs, held as `path`.
    `unsure` holds once a `cd` on the way there may not have been taken, so
    the shell may stand in another directory instead.
    """

    path   : Path
    unsure : bool = False

    @property
    def doubted(self) -> Self:
        """
        Copies this directory with `unsure` set.
        """
        return replace(self, unsure=True)

    def entered(self, join: str, word: str) -> Self:
        """
        Moves from this directory to the one `word` names, for a `cd` or a
        `pushd` joined to the command before it by `join`.

        The move clears `unsure` where `word` names a directory that
        resolves the same from anywhere, meaning an absolute path, a `~`, or
        a variable the hook's own environment expands to one, and `join` is
        anything but `||`, since each command joined after the `cd` by `&&`
        then runs only once the shell stands there. Behind an `||`, that
        command also runs when the shell skipped the `cd`.
        """
        anywhere = Checkout.expanded(word).is_absolute()

        return replace(
            self,
            path   = Checkout.resolve(self.path, word),
            unsure = self.unsure and (join == "||" or not anywhere)
        )


def committed(call: Git, directory: Path) -> Verdict:
    """
    Builds the verdict on the `git commit` `call` running in `directory`,
    the commit advisory beside the advisory naming each part of the form its
    message lacks and the one naming each step its build holds open.
    """
    return Verdict.merged(
        Verdict(advice=("commit",)),
        Advice.declared().form.advisory(call.message),
        Checkout.holding(directory).build.advisory
    )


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
    `git` call's directory from its `-C` options and any `cd` before it,
    the way a shell reads each. A bare `cd` is read as moving to the home
    directory, and so is a bare `pushd`, which keeps any unsure mark, since
    a shell holding a directory stack swaps to the directory before it
    instead. `cd -` and `popd` are read as moving back to the `Place` before
    it, which matches the shell for a `popd` while no other `cd`, `pushd`,
    or `popd` falls between it and its `pushd`. A subshell, a command
    substitution, and a process substitution each keep a scope of their own
    that closes at its end.

    A `cd` holds for each later command joined to the one before it by `&&`.
    The shell runs a command after a `;` or a newline whatever the command
    before it returned, and one after an `||` only once that command has
    failed, so once such a command follows a `cd` away from the payload's
    directory, the current and the previous `Place` are both marked unsure,
    and a `git` call from an unsure `Place` is read as running in the
    checkout. The mark holds until a later `cd` names a directory that
    resolves the same from anywhere, which `Place.entered` checks.

    The payload's own directory is resolved before anything compares against
    it, since a session under a symlinked path would otherwise report a
    directory that no rule matches.
    """
    checkout = Checkout()
    handoff  = Handoff.of(request)
    resolve  = checkout.resolve
    script   = Script.parsed(request.arguments.command)
    start    = request.cwd.resolve()
    calls    = []
    here     = Place(start)
    issues   = []
    opened   = []
    previous = here

    for args, scope, join in zip(script.commands, script.scopes, script.joins):
        while opened and opened[-1][0] != scope[: len(opened)]:
            _, here, previous = opened.pop()
        if here.path != start and join != "&&":
            here, previous = here.doubted, previous.doubted
        while len(opened) < len(scope):
            opened.append((scope[: len(opened) + 1], here, previous))

        match args, Git.from_argv(args):
            case ("cd" | "pushd", "-", *_) | ("popd", *_), _:
                here, previous = previous, here
            case ("pushd",), _:
                here, previous = replace(here, path=resolve(here.path, "~")), here
            case ("cd" | "pushd", *rest), _:
                here, previous = here.entered(join, rest[0] if rest else "~"), here
            case _, Git(directory=directory) as call:
                ran = checkout.root if here.unsure else here.path
                calls.append((call, resolve(ran, directory) if directory else ran))
            case _, None if issue := Gh.from_argv(args, here.path): issues.append(issue)

    drafts = any(
        args[:3] in {("gh", "pr", "create"), ("gh", "pr", "edit")}
        or (args[:1] == ("mise",) and "drafts:lint" in args)
        for args in script.commands
    )

    return Verdict.merged(
        *(
            Verdict(deny=call.denial(directory.is_relative_to(checkout.shared)))
            for call, directory in calls
        ),
        Verdict(deny="remove") if any(map(removes, script.commands)) else Verdict(),
        *(Verdict(deny=issue.denial()) for issue in issues),
        *(
            committed(call, directory)
            for call, directory in calls
            if call.subcommand == "commit"
        ),
        Verdict(advice=("merge",)) if merges(calls) else Verdict(),
        Verdict(advice=("pr",)) if drafts else Verdict(),
        *(checkout.rule(resolve(here.path, path)) for path in script.writes),
        *(
            checkout.linking(
                handoff,
                resolve(here.path, path),
                request.arguments.command
            )
            for path in script.writes
        )
    )
