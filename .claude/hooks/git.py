"""
Splits one `git` invocation around its subcommand and reports which of
the forms the project forbids it takes, meaning a forced push, a pathspec
checkout, a depth-limited fetch, and a stash another session can reach.

Each rule `hooks.bash` keeps about a `git` call reads this record alone,
where `hooks.shell` supplies the argument vector and decides nothing about
it.
"""

from dataclasses import dataclass
from pathlib     import Path
from typing      import Self

from hooks.options import Usage, program, short
from hooks.shell   import captures, word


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
    def cleans(self) -> bool:
        """
        Reports whether `git clean` arguments remove files, meaning any call
        that is not a dry run, reading its options as `git` does, so `-nd`
        and `--dry` read as a dry run while the `nx` in `-enx` reads as the
        pattern `-e` takes.
        """
        clean = Usage(
            flags  = {"--dry-run", "--force", "--interactive", "--quiet"},
            valued = {"--exclude", "-e"}
        )
        names = [option.name for option in clean.options(self.args)]

        return not any(name == "--dry-run" or short(name, "n") for name in names)

    @property
    def forced(self) -> bool:
        """
        Reports whether `git push` arguments force the push, push every ref,
        or name `main` as a destination, reading a unique prefix of a long
        option as `git` does, so `--mi` reads as `--mirror`.
        """
        push = Usage(
            flags = {
                "--all", "--atomic", "--branches", "--delete",
                "--dry-run", "--follow-tags", "--force", "--force-if-includes",
                "--force-with-lease", "--ipv4", "--ipv6", "--mirror",
                "--no-verify", "--porcelain", "--progress", "--prune",
                "--quiet", "--set-upstream", "--signed", "--tags",
                "--thin", "--verbose", "--verify"
            },
            valued = {
                "--exec", "--push-option", "--receive-pack",
                "--recurse-submodules", "--repo", "-o"
            }
        )
        flags = {
            push.named(arg)[0] if arg.startswith("--") else arg
            for arg in self.args if arg.startswith("-")
        }
        refs = push.operands(self.args)[1:]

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
    def message(self) -> str | None:
        """
        Reads the message a `git commit` gives through `-m` or `--message`,
        joining several as `git` does, where a value opening on `$` reads as
        the heredoc it feeds to `cat`.

        Returns:
            The message, or `None` for a call giving none, such as one reading
            `-F`, and for a value holding any other substitution.
        """
        commit = Usage(
            valued = {
                "--author", "--cleanup", "--date", "--file",
                "--fixup", "--message", "--reedit-message", "--reuse-message",
                "--squash", "--template", "--trailer", "-C",
                "-F", "-c", "-m", "-t"
            }
        )
        given = [
            next(map(word, captures(option.value)["body"]), None)
            if option.value.startswith("$") else option.value
            for option in commit.options(self.args)
            if option.name in {"--message", "-m"}
        ]

        return "\n\n".join(given) if given and all(given) else None

    @property
    def pathspec(self) -> bool:
        """
        Reports whether `git checkout` arguments name paths rather than
        a branch to switch to, covering a ref followed by paths with or
        without a `--` between them, every operand after a `--`, and a lone
        `.`, each form staging a tree over the working copy.
        """
        rest = Usage(valued={"--orphan", "-B", "-b"}).operands(self.args)

        if "--" in self.args[: len(self.args) - len(rest)]:
            return bool(rest)

        return len(rest) > 1 or rest[:1] == (".",)

    @property
    def shallow(self) -> bool:
        """
        Reports whether `git fetch` or `git pull` arguments limit the
        history depth, the forms that write `.bare/shallow`, reading a
        unique prefix of a long option against the options `git fetch`
        takes, which `git pull` passes on, so `--dept` reads as `--depth`.
        """
        fetch = Usage(
            flags = {
                "--all", "--append", "--atomic", "--auto-gc",
                "--auto-maintenance", "--dry-run", "--force", "--ipv4",
                "--ipv6", "--keep", "--multiple", "--negotiate-only",
                "--porcelain", "--prefetch", "--progress", "--prune",
                "--prune-tags", "--quiet", "--recurse-submodules", "--refetch",
                "--set-upstream", "--show-forced-updates", "--stdin", "--tags",
                "--unshallow", "--update-head-ok", "--update-shallow",
                "--verbose", "--write-commit-graph", "--write-fetch-head"
            },
            valued = {
                "--deepen", "--depth", "--filter", "--jobs",
                "--negotiation-tip", "--refmap", "--server-option", "--shallow-exclude",
                "--shallow-since", "--upload-pack", "-j", "-o"
            }
        )
        names = {fetch.named(arg)[0] for arg in self.args if arg.startswith("--")}

        return bool(
            names & {"--deepen", "--depth", "--shallow-exclude", "--shallow-since"}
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
            case ("drop", *rest)       : return not Usage().operands(rest)
            case ("branch", *rest)     : return len(Usage().operands(rest)) < 2
            case ("save", *rest)       : return all(arg.startswith("-") for arg in rest)
            case (first, *_) if first != "push" and not first.startswith("-"):
                return False

        message = Usage(valued={"--message", "-m"})
        given   = {message.named(arg)[0] for arg in self.args if arg.startswith("-")}

        return not given & message.valued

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

        usage = Usage(
            valued = {
                "--attr-source", "--config-env", "--git-dir", "--namespace",
                "--work-tree", "-C", "-c"
            }
        )
        read, rest = usage.partition(args[1:])
        folders    = [option.value for option in read if option.name == "-C"]

        return cls(
            args       = tuple(rest[1:]),
            directory  = Path(*folders) if folders else None,
            subcommand = rest[0] if rest else ""
        )
