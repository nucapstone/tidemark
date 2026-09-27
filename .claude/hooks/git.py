"""
Splits one `git` invocation around its subcommand and reports which of
the forms the project forbids it takes, meaning a forced push, a pathspec
checkout, a depth-limited fetch, and a stash another session can reach.

Each rule `hooks.bash` keeps about a `git` call reads this record alone,
where `hooks.shell` supplies the argument vector and decides nothing about
it.
"""

from dataclasses import dataclass
from itertools   import pairwise
from pathlib     import Path
from typing      import Self

from hooks.options import operands, program, short, spread


@dataclass(frozen=True)
class Git:
    """
    One `git` invocation split around its subcommand, where `subcommand`
    is the verb such as `push` or an empty string, `args` is everything
    after it, and `directory` is the path the `-C` options name where any is
    given. `hooks.bash` matches on `subcommand` and reads one property for
    the rest.
    """

    args       : tuple[str, ...]
    directory  : Path | None
    subcommand : str

    @property
    def forced(self) -> bool:
        """
        Reports whether `git push` arguments force the push, push every ref,
        or name `main` as a destination.
        """
        flags = {arg.partition("=")[0] for arg in self.args if arg.startswith("-")}
        refs  = operands(
            args   = self.args,
            valued = {"--exec", "--push-option", "--receive-pack", "--repo", "-o"}
        )[1:]

        if flags & {"--all", "--branches", "--mirror"}:
            return True
        if any(ref.startswith("+") for ref in refs):
            return True
        if any(flag.startswith("--force") or short(flag, "f") for flag in flags):
            return True

        return bool(
            {ref.rpartition(":")[2] for ref in refs} & {"main", "refs/heads/main"}
        )

    @property
    def pathspec(self) -> bool:
        """
        Reports whether `git checkout` arguments name paths rather than
        a branch to switch to, covering a ref followed by paths with or
        without a `--` between them, every operand after a `--`, and a lone
        `.`, each form staging a tree over the working copy.
        """
        rest = operands(self.args, {"--orphan", "-B", "-b"})

        if "--" in self.args[: len(self.args) - len(rest)]:
            return bool(rest)

        return len(rest) > 1 or rest[:1] == (".",)

    @property
    def shallow(self) -> bool:
        """
        Reports whether `git fetch` or `git pull` arguments limit the
        history depth, the forms that write `.bare/shallow`.
        """
        return any(
            arg.startswith(("--deepen", "--depth", "--shallow-")) for arg in self.args
        )

    @property
    def untagged(self) -> bool:
        """
        Reports whether `git stash` arguments pop or clear the shared stack,
        drop or branch from its top entry without naming one, or create an
        entry with no message, the forms that can take or destroy another
        session's entry. A help request counts as none of them.
        """
        if {"--help", "-h"} & set(self.args):
            return False

        match self.args:
            case ("clear" | "pop", *_) : return True
            case ("drop", *rest)       : return not operands(rest)
            case ("branch", *rest)     : return len(operands(rest)) < 2
            case ("save", *rest)       : return all(arg.startswith("-") for arg in rest)
            case (first, *_) if first != "push" and not first.startswith("-"):
                return False

        return not {"--message", "-m"} & set(spread(self.args, frozenset("m")))

    def denial(self, live: bool) -> str | None:
        """
        Names the `[deny]` key that matches this call, or returns `None`
        where the project allows it. `live` tells whether the call runs
        inside the tree holding the bare clone and the worktrees beside it,
        the shared state a shallow fetch, a pathspec checkout, and a stash
        reach.
        """
        match self.subcommand:
            case "fetch" | "pull" if live and self.shallow : return "shallow"
            case "checkout" if live and self.pathspec      : return "pathspec"
            case "push" if self.forced             : return "push"
            case "stash" if live and self.untagged : return "stash"
        return None

    @classmethod
    def from_argv(cls, args: tuple[str, ...]) -> Self | None:
        """
        Splits a `git` argument vector around its subcommand, reading every
        `-C` directory whether it is a separate word or glued to the option,
        and stepping over the other global options, or returns `None` when
        `args` does not run `git`.
        """
        if program(args[0]) != "git":
            return None

        valued = {
            "--attr-source", "--config-env", "--git-dir", "--namespace",
            "--work-tree", "-C", "-c"
        }
        words   = spread(args[1:], frozenset("Cc"))
        rest    = operands(words, valued)
        options = words[: len(words) - len(rest)]
        folders = [value for flag, value in pairwise(options) if flag == "-C"]

        return cls(
            args       = tuple(rest[1:]),
            directory  = Path(*folders) if folders else None,
            subcommand = rest[0] if rest else ""
        )
