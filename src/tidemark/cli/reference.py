"""
Reads the `tidemark` command into the reference the `docs:render` task
writes, meaning each subcommand's summary, the line `--help` opens on, what
each of its options accepts, the worked examples its docstring closes on,
and the `mise` task that runs it. Each summary, option, and default comes
from the help cyclopts renders, each example from the `Examples` section
cyclopts leaves out of it, and each task setting from the task's own command
line, so a reworded docstring or task reaches the page and the site alike.
"""

from collections.abc    import Iterator, Mapping, Sequence
from cyclopts           import App, Argument, ArgumentCollection
from cyclopts.docs.base import iterate_commands
from cyclopts.help      import create_parameter_help_panel, format_usage
from cyclopts.help.help import docstring_parse
from datetime           import date
from pydantic           import BaseModel, Field
from re                 import DOTALL, split, sub
from typing             import Self


class Option(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One option or argument a subcommand takes, as its help describes it.
    """

    accepts: str
    """
    What the option takes, in plain words.
    """

    choices: list[str]
    """
    Every value the option takes where it takes one of a closed set, and
    none otherwise.
    """

    default: str | None
    """
    The value the option takes when it is left out, as `--help` prints it,
    or nothing where the help names none or the option is a flag.
    """

    flag: bool
    """
    Whether the option takes no value of its own.
    """

    help: str
    """
    What the option sets, on one line.
    """

    name: str
    """
    The name a reader types, or the name `--help` gives an argument read by
    its position.
    """

    positional: bool
    """
    Whether the option is read by its position rather than by its name.
    """

    required: bool
    """
    Whether the subcommand refuses to run without it.
    """

    @property
    def cells(self) -> list[str]:
        """
        Lays the option out as a row of the command page's table, naming it
        beside what it accepts, what it takes when a reader leaves it out,
        and what it sets.
        """
        if self.required:
            left = "*Required*"
        elif self.flag:
            left = "*Off*"
        else:
            left = f"`{self.default}`" if self.default else "*Optional*"

        return [
            f"`{self.name}`",
            self.accepts, left,
            f"*{self.help.removesuffix('.')}*"
        ]

    @classmethod
    def read(cls, argument: Argument) -> Self:
        """
        Reads one argument as the entry `--help` prints for it, taking the
        description of the group it sits in where it carries none of its
        own.

        Args:
            argument: The argument cyclopts assembled from the subcommand's
                      signature.
        """
        group = argument.parameter.group[0]
        entry = create_parameter_help_panel(
            group,
            ArgumentCollection([argument]),
            "plaintext"
        ).entries[0]
        flag  = entry.type is bool
        words = {
            bool  : "No value",
            date  : "A date, as `YYYY-MM-DD`",
            float : "A number",
            int   : "A whole number",
            str   : "Text"
        }
        choices = list(entry.choices or ())
        accepts = (
            "One of " + ", ".join(f"`{choice}`" for choice in choices)
            if choices
            else words[entry.type]
        )
        if argument.field_info.kind is argument.field_info.VAR_POSITIONAL:
            accepts += ", any number of times"

        return cls(
            accepts    = accepts,
            choices    = choices,
            default    = None if flag else entry.default,
            flag       = flag,
            help       = " ".join((argument.parameter.help or group.help).split()),
            name       = entry.names[0],
            positional = argument.field_info.is_positional,
            required   = entry.required
        )


class Task(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    The `mise` task that runs a subcommand, read from the command line its
    file hands `tidemark`.
    """

    name: str
    """
    The task's name, which `mise run` takes.
    """

    passes: bool
    """
    Whether the task hands the subcommand whatever a reader types after the
    task's name, as a command line closing on `"$@"` does.
    """

    sets: dict[str, str]
    """
    Each option the task's command line sets, beside the value it gives
    that option, which is empty for a flag, in the order the line writes
    them.
    """

    @property
    def said(self) -> str:
        """
        Says that the task runs the subcommand, naming the options its
        command line sets and whether it passes on what a reader types after
        the task's name.
        """
        setting = " ".join(
            f"{key} {value}".rstrip() for key, value in self.sets.items()
        )
        passing = "whatever follows `--`" if self.passes else "nothing typed after it"

        return (
            f"`mise run {self.name}` runs it"
            + (f" with `{setting}`" if setting else "")
            + f", passing on {passing}."
        )

    @classmethod
    def read(cls, *, name: str, options: Sequence[Option], words: Sequence[str]) -> Self:
        """
        Reads the task named `name` from the words its command line hands
        the subcommand after the subcommand's own name.

        Args:
            name    : The task's name.
            options : Every option the subcommand takes, which says whether
                      a word the line sets takes the word after it as its
                      value.
            words   : The words the task's command line writes after the
                      subcommand's name.

        Raises:
            KeyError: The line sets a word no option of the subcommand
                      names, such as an argument read by its position.
        """
        named  = {option.name: option for option in options}
        pinned = iter(word for word in words if word != "$@")
        sets   = {}
        for word in pinned:
            key, _, value = word.partition("=")
            sets[key]     = "" if named[key].flag else value or next(pinned)

        return cls(name=name, passes="$@" in words, sets=sets)


class Subcommand(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    One subcommand a reader can run, as its help describes it, beside the
    task that runs it.
    """

    name: str
    """
    The words that run the subcommand, from `tidemark` on.
    """

    options: list[Option]
    """
    Every option the subcommand takes, in the order its signature declares
    them.
    """

    summary: str
    """
    The sentence the subcommand's help opens on.
    """

    task: Task | None
    """
    The `mise` task that runs the subcommand, where one does.
    """

    usage: str
    """
    The line `--help` opens on, naming each option the subcommand requires
    and marking where the rest go.
    """

    description: str = Field(exclude=True)
    """
    The paragraphs the subcommand's help sets beneath its summary, which
    say what it prints and when it exits 1.
    """

    examples: str = Field(exclude=True)
    """
    The worked examples the subcommand's docstring closes on, as Markdown.
    """

    @property
    def ran(self) -> str:
        """
        Says which `mise` task runs the subcommand, or that none does.
        """
        return self.task.said if self.task else "No `mise` task runs it."

    @classmethod
    def read(
        cls,
        apps  : Sequence[App],
        tasks : Mapping[tuple[str, ...], tuple[str, Sequence[str]]]
    ) -> Self:
        """
        Reads the subcommand the last of `apps` runs.

        Args:
            apps  : Every app from the `tidemark` command down to the
                    one running the subcommand, which cyclopts reads a
                    subcommand's defaults through.
            tasks : Each subcommand a task runs, as the names that reach it
                    from `tidemark`, beside that task's name and the words
                    its command line hands the subcommand.
        """
        root, *_, app    = apps
        parsed           = docstring_parse(app.help, "markdown")
        path             = tuple(one.name[0] for one in apps[1:])
        task_name, words = tasks.get(path, (None, ()))
        with app.app_stack(list(apps)):
            options = [
                Option.read(argument)
                for argument in app.assemble_argument_collection(
                    parse_docstring = True
                ).filter_by(show=True)
            ]

        return cls(
            description = cls.unwrapped(parsed.long_description or ""),
            examples    = cls.unwrapped(
                "\n\n".join(example.description for example in parsed.examples)
            ),
            name    = " ".join([root.name[0], *path]),
            options = options,
            summary = parsed.short_description,
            task    = Task.read(
                name    = task_name,
                options = options,
                words   = words
            ) if task_name else None,
            usage = format_usage(root, path).plain.strip()
        )

    @staticmethod
    def unwrapped(text: str) -> str:
        """
        Joins each paragraph of a docstring's Markdown onto one line, the
        form every page under `docs/` writes its prose in, leaving a code
        block and the items of a list each on their own lines.

        Args:
            text: Markdown wrapped at the width a docstring keeps.
        """
        return "".join(
            part if part.startswith("```") else sub(
                r"(?<=.)\n(?!\n|$|- |\d+\. ) *",
                " ",
                part
            )
            for part in split(r"(```.*?```)", text, flags=DOTALL)
        )


class Reference(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    Every subcommand the `tidemark` command carries, as the command page
    sets them out and the site's panel builds a command line from them.
    """

    subcommands: list[Subcommand]
    """
    Every subcommand a reader can run, in the order `--help` lists them.
    """

    runner: str = "uv run"
    """
    The words typed ahead of every subcommand, which build the environment
    from `uv.lock` before running it.
    """

    @classmethod
    def read(cls, app: App, invocations: Mapping[str, Sequence[str]]) -> Self:
        """
        Reads every subcommand `app` carries, beside the task whose command
        line runs each one.

        Args:
            app         : The `tidemark` command.
            invocations : Each task's name beside the words its command line
                          hands `tidemark`.
        """
        tasks = {
            path: (name, rest)
            for name, words in invocations.items()
            for path, _, rest in [app.parse_commands(words)]
        }
        return cls(
            subcommands = [Subcommand.read(apps, tasks) for apps in cls.walked(app)]
        )

    @staticmethod
    def walked(*apps: App) -> Iterator[tuple[App, ...]]:
        """
        Walks every subcommand beneath the last of `apps` a reader can run,
        leaving out the flags cyclopts answers itself and any command it
        hides from the help.

        Yields:
            Every app from the first of `apps` down to one that runs a
            subcommand, in the order `--help` lists them.
        """
        for _, app in iterate_commands(apps[-1]):
            if app.default_command:
                yield (*apps, app)
            yield from Reference.walked(*apps, app)
