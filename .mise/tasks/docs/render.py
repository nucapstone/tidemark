#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "render"
# MISE description = "Render each page's tables from the repository's declarations"
"""
Rewrites each region of a page that a declaration in the repository already
describes, as the `docs:render` task, so a column renamed in a schema or
a field added to a record reaches the page documenting it. A region sits
between a pair of HTML comments named for it, which neither GitHub nor the
site shows a reader. Run with `--check` it writes nothing, prints the lines
of each page that have drifted, and exits nonzero, and the `🦈 Audit` row
reads the same regions in its own process.

The regions are the station table's columns from `StationSchema`,
the service records from every record in `tidemark.gauges.schemas`
that no other record extends, the checks `mise doctor project`
runs from the `[doctor.checks]` tables of `.mise/config.toml`, the
label table `.github/CONTRIBUTING.md` carries from the registry at
`.github/labels.toml`, every `tidemark` subcommand from the docstring each
one carries, every `mise` task from the frontmatter each one declares, and
the identity page's tables of the colors, the roles, the series, and the
marks from `Palette.shipped()`. The files written whole are the palette from
`Palette.shipped()`, the stylesheet both coverage reports take from that
same palette, at the path coverage.py's own configuration names for it, the
gauge positions from the catalog, the analysis graph the site draws from
`Graph.shape`, and the fields of those same service records, which the front
page sets out as a thumbnail.
"""

from collections.abc import Callable, Iterable, Sequence
from coverage        import Coverage
from cyclopts        import App, Parameter
from cyclopts.docs   import generate_markdown_docs
from dataclasses     import dataclass
from difflib         import unified_diff
from functools       import partial
from inspect         import getmembers, isclass
from json            import dumps as to_json, loads as from_json
from operator        import itemgetter
from pathlib         import Path
from polars          import col, when
from pydantic        import BaseModel, Field
from re              import MULTILINE, findall, sub
from subprocess      import check_output
from tomllib         import loads as from_toml
from typing          import Self

from tidemark.cli              import app as command_line
from tidemark.gauges           import schemas
from tidemark.gauges.catalog   import Catalog
from tidemark.gauges.frames    import StationSchema
from tidemark.identity.schemas import Color, Mix, Pair, Palette, Roles
from tidemark.pipeline.graph   import Graph, summary_of

app = App(
    default_parameter = Parameter(negative=()),
    name              = "docs:render",
    version_flags     = ()
)


@dataclass(frozen=True, kw_only=True)
class Region:
    """
    One generated region of a page, bracketed by a pair of HTML comments
    named for it.
    """

    name     : str
    page     : Path
    rendered : Callable[[], str]

    @property
    def annotation(self) -> str:
        """
        Returns the annotation naming this region as drifted from the
        declaration it is rendered from.
        """
        return (
            f"::error file={self.page}::the {self.name} region has drifted from "
            "the declaration it is rendered from, so run `mise run docs:render`"
        )

    @property
    def closes(self) -> str:
        """
        Returns the comment that ends the region, which carries a leading
        slash the way a closing HTML tag does.
        """
        return self.marker(self.name, closing=True)

    @property
    def committed(self) -> str:
        """
        Returns the page as it stands on disk.
        """
        return read(self.page)

    @property
    def drift(self) -> list[str]:
        """
        Returns the lines by which the page differs from its freshly
        rendered form, as a unified diff with no context, and an empty list
        where the two agree.
        """
        committed = self.committed
        return list(
            unified_diff(
                committed.splitlines(),
                self.spliced(committed).splitlines(),
                "committed",
                "rendered",
                lineterm = "",
                n        = 0
            )
        )

    @property
    def opens(self) -> str:
        """
        Returns the comment that begins the region.
        """
        return self.marker(self.name)

    @staticmethod
    def marker(name: str, closing: bool = False) -> str:
        """
        Returns the comment bracketing a region named `name`, which is the
        one place a marker's shape is written.

        Args:
            name    : The region the marker brackets.
            closing : Whether to return the marker that ends the region,
                      which carries a leading slash the way a closing HTML
                      tag does.

        Returns:
            That comment.
        """
        return f"<!-- {'/' if closing else ''}tidemark-{name} -->"

    @classmethod
    def named(cls, page: Path, prefix: str) -> list[str]:
        """
        Reads off `page` the name of every region whose own name opens with
        `prefix`, taking each one from the marker the page carries rather
        than from a second listing of the groups elsewhere.

        Args:
            page   : The page whose markers are read.
            prefix : What each name this returns opens with.

        Returns:
            Those names in alphabetical order.
        """
        opening, closing = cls.marker(prefix).split(prefix)
        return sorted(
            {
                f"{prefix}{rest.partition(closing)[0]}"
                for rest in read(page).split(f"{opening}{prefix}")[1:]
                if rest.partition(closing)[0].isalnum()
            }
        )

    def spliced(self, text: str) -> str:
        """
        Returns `text` with the region between the markers replaced by its
        freshly rendered form, raising where the page carries anything other
        than one opening marker followed by one closing marker.

        Each marker is counted across the whole page, so a page whose prose
        names a marker of its own, in backticks for instance, is refused
        rather than split at that mention with the text after it lost.
        """
        counted = text.count(self.opens) == text.count(self.closes) == 1
        if not counted or text.index(self.opens) > text.index(self.closes):
            raise ValueError(
                f"{self.page} carries no single ordered pair of {self.name} markers"
            )
        head = text.partition(self.opens)[0]
        tail = text.partition(self.closes)[2]
        return f"{head}{self.opens}\n\n{self.rendered()}\n\n{self.closes}{tail}"

    def write(self) -> bool:
        """
        Rewrites the page where it has drifted and returns whether it did.
        """
        committed = self.committed
        rendered  = self.spliced(committed)
        if drifted := rendered != committed:
            self.page.write_text(rendered, encoding="utf-8")
        return drifted


@dataclass(frozen=True, kw_only=True)
class Document(Region):
    """
    One file the task writes whole, which carries no markers because its
    format has no comment to hold them.
    """

    @property
    def committed(self) -> str:
        """
        Returns the file as it stands on disk, or nothing where the task has
        yet to write it.
        """
        return read(self.page) if self.page.exists() else ""

    def spliced(self, text: str) -> str:
        """
        Returns the freshly rendered file, whatever `text` held.
        """
        return self.rendered()


class Identity(BaseModel, extra="forbid", frozen=True):
    """
    The identity page, whose tables each read one part of the palette,
    handed out as one region apiece so the page's prose sits between them.
    """

    page    : Path
    palette : Palette = Field(default_factory=Palette.shipped)

    def declared(self, colors: dict[str, Color]) -> str:
        """
        Renders one table of declared colors, each row naming the color's
        token, its hex, its name, and what it is for.

        Args:
            colors: The colors the table holds, under the name each is filed
                    by.

        Returns:
            That table.
        """
        return table(
            headers = ["Token", "Hex", "Name", "Purpose"],
            rows    = [
                [
                    f"`{key}`",
                    f"`{color.hex}`",
                    self.palette.names[key],
                    f"*{color.purpose}*"
                ]
                for key, color in colors.items()
            ]
        )

    def emblems(self) -> str:
        """
        Renders the table of marks, each row naming the file, what it draws,
        where it appears, and the colors its fills take.
        """
        return table(
            headers = ["Mark", "Carries", "Appears On", "Colors"],
            rows    = [
                [
                    f"`{path}`",
                    emblem.carries,
                    f"*{emblem.surface}*",
                    ", ".join(map(self.shade, emblem.colors))
                ]
                for path, emblem in self.palette.emblems.items()
            ]
        )

    def paired(self, role: Mix | Pair) -> list[str]:
        """
        Writes the color `role` takes under the light and then the dark
        scheme, a mix as its color beside the share each scheme lays over
        the ground.

        Returns:
            The light cell and the dark cell.
        """
        if isinstance(role, Mix):
            return [f"{self.shade(role.color)} at {share}%" for share in (
                role.light, role.dark
            )]
        return [self.shade(role.light), self.shade(role.dark)]

    def ramps(self) -> str:
        """
        Renders the table of ramp steps, each row naming the step's token,
        its hex, its name, and the CSS that derives it from its color.
        """
        return table(
            headers = ["Token", "Hex", "Name", "Mix"],
            rows    = [
                [
                    f"`{token}`",
                    f"`{self.palette.colors[token]}`",
                    self.palette.names[token],
                    f"`{mix}`"
                ]
                for token, mix in self.palette.mixes.items()
            ]
        )

    def regions(self) -> list[Region]:
        """
        Builds one region per table the page carries.

        Returns:
            Those regions, each rendering its own table.
        """
        tables = {
            "emblems"  : self.emblems,
            "hues"     : partial(
                self.declared,
                self.palette.hues | self.palette.labels
            ),
            "neutrals" : partial(self.declared, self.palette.neutrals),
            "ramps"    : self.ramps,
            "roles"    : self.roles,
            "series"   : self.series,
            "shown"    : partial(self.steps, self.palette.roles.shown),
            "text"     : partial(self.steps, self.palette.roles.text)
        }
        return [
            Region(name=f"identity-{name}", page=self.page, rendered=rendered)
            for name, rendered in tables.items()
        ]

    def roles(self) -> str:
        """
        Renders the table of roles, each row naming the role, what it
        colors, and the color it takes under the light and the dark scheme,
        with the rule written as the share of its color each scheme lays
        over the ground.
        """
        return table(
            headers = ["Role", "Meaning", "Light", "Dark"],
            rows    = [
                [
                    f"`{name}`",
                    f"*{cell(Roles.model_fields[name].description)}*",
                    *self.paired(role)
                ]
                for name, role in self.palette.roles
                if isinstance(role, Mix | Pair)
            ]
        )

    def series(self) -> str:
        """
        Renders the order a chart takes its series colors in, as a numbered
        list naming each hue beside its token and its hex.
        """
        return "\n".join(
            f"{number}. {self.palette.names[name]} {self.shade(name)}"
            for number, name in enumerate(self.palette.series, start=1)
        )

    def shade(self, name: str) -> str:
        """
        Writes one palette color as its token beside its hex, which the site
        sets a swatch beside.
        """
        return f"`{name}` `{self.palette.colors[name]}`"

    def steps(self, pairs: dict[str, Pair]) -> str:
        """
        Renders one table of the steps a set of colors takes, each row
        naming the color beside the step it takes under the light and the
        dark scheme.

        Args:
            pairs: The step of each color under each scheme, filed under
                   the color.

        Returns:
            That table.
        """
        return table(
            headers = ["Color", "Light", "Dark"],
            rows    = [
                [f"`{color}`", *self.paired(pair)] for color, pair in pairs.items()
            ]
        )


def as_json(value: object) -> str:
    """
    Returns `value` as the JSON a `Document` holds, indented, sorted by
    key, and closed with a newline, so the file reads the same however the
    declaration it came from is ordered.
    """
    return to_json(value, indent=2, sort_keys=True) + "\n"


def cell(text: str) -> str:
    """
    Returns a description as one table cell holds it, on a single line and
    without the closing period a docstring carries.
    """
    return " ".join(text.split()).removesuffix(".")


def checks() -> str:
    """
    Returns the table of the checks `mise doctor project` runs, one row
    per check `.mise/config.toml` declares, giving what the check confirms
    beside the hint mise prints when it fails.
    """
    config = from_toml(read(Path(".mise/config.toml")))
    return table(
        headers = ["Check", "What It Confirms", "When It Fails"],
        rows    = [
            [f"`{name}`", f"*{cell(check['description'])}*", cell(check["hint"])]
            for name, check in config["doctor"]["checks"].items()
        ]
    )


@dataclass(frozen=True, kw_only=True)
class Tasks:
    """
    The task reference, read as the listing mise keeps rather than as the
    reference mise renders, so this task decides the shape the page takes.
    """

    page: Path

    @property
    def declared(self) -> list[dict]:
        """
        Reads every task mise carries.

        Returns:
            One entry per task in name order, each naming the task, the
            aliases it answers to, and what it does, with a hidden task left
            out because it exists for a workflow or a hook rather than for a
            reader.
        """
        listed = from_json(check_output(["mise", "tasks", "--json"], encoding="utf-8"))
        return sorted(
            (task for task in listed if not task["hide"]),
            key = itemgetter("name")
        )

    @property
    def documented(self) -> list[str]:
        """
        Reads off the page the groups it carries markers for.

        Returns:
            Each group's own prefix, in the order the page opens a section
            on it.
        """
        return [
            name.removeprefix("tasks-") for name in Region.named(self.page, "tasks-")
        ]

    def regions(self) -> list[Region]:
        """
        Builds one region per group the page documents, so a group's tasks
        sit under the prose describing that group.

        Returns:
            Those regions, each rendering its own group's table.
        """
        return [
            Region(
                name     = f"tasks-{group}",
                page     = self.page,
                rendered = partial(self.tabled, group)
            )
            for group in self.documented
        ]

    def tabled(self, group: str) -> str:
        """
        Renders one group's table, each row leading with the shortest form a
        reader types.

        Args:
            group: The prefix every task in the group is named under.

        Returns:
            That table.
        """
        return table(
            headers = ["Run", "Task", "What It Does"],
            rows    = [
                [
                    f"`mise {task['aliases'][0]}`"
                    if task["aliases"]
                    else f"`mise run {task['name']}`",
                    f"`{task['name']}`",
                    f"*{cell(task['description'])}*"
                ]
                for task in self.declared
                if task["name"].startswith(f"{group}:")
            ]
        )


def commands() -> str:
    """
    Returns the reference cyclopts renders for the package's own app and
    each subcommand beneath it, one heading level below the heading the
    region sits under, without the table of contents that heading stands in
    for, and with each heading's invocation in backticks the way the task
    reference writes a task's own name.

    cyclopts decides whether to render an app's own usage block from how
    deep `app_stack` is, so a render asked for while a subcommand runs
    describes that app as a subcommand and drops the block, whereas reading
    from the root frame alone renders one text either way.
    """
    running = command_line.app_stack.stack
    command_line.app_stack.stack = running[:1]
    try:
        rendered = generate_markdown_docs(
            command_line,
            generate_toc  = False,
            heading_level = 3
        ).strip()
    finally:
        command_line.app_stack.stack = running

    return sub(r"^(#+) (.+)$", r"\1 `\2`", rendered, flags=MULTILINE)


@dataclass(frozen=True, kw_only=True)
class Report:
    """
    What a coverage report draws beyond the roles every surface shares,
    where `pairs` names the color each level of coverage is marked in, the
    ink on a solid mark, and the color of a string in the report's code, and
    `mixes` names the wash each level lays over a marked line, the wash a
    skipped or excluded line takes, and the fill on a missed statement.
    """

    mixes : dict[str, Mix]
    pairs : dict[str, Pair]

    @classmethod
    def shipped(cls) -> Self:
        """
        Builds the report both coverage pages take, marking a covered line
        in celadon, a partial one in eureka, and a missed one in apricot,
        the colors the palette gives success, a warning, and a critical
        state.
        """
        levels = {"covered": "celadon", "missed": "apricot", "partial": "eureka"}
        return cls(
            mixes = {
                f"{level}-wash": Mix(color=hue, dark=15, light=25)
                for level, hue in levels.items()
            } | {
                "missed-fill" : Mix(color="apricot", dark=50, light=50),
                "skipped"     : Mix(color="muted", dark=20, light=30)
            },
            pairs = {level: Pair(dark=hue, light=hue) for level, hue in levels.items()} | {
                "on-mark" : Pair(dark="dark", light="dark"),
                "string"  : Pair(dark="chambray", light="toronto-deep")
            }
        )


def coverage() -> str:
    """
    Writes out the stylesheet both coverage reports take, declaring each
    role its rules read, from the `Roles` every surface shares and the
    colors only a `Report` draws, through `light-dark()` wherever the two
    schemes give a role different colors, beside the two typefaces.

    The rules name the classes coverage.py and Vitest each give their own
    report and read only those roles, so the two reports follow the reader's
    color scheme together and mark each line and total by its level of
    coverage through `--tm-mark` and `--tm-wash`, which the rule for each
    level sets. A link on a wash takes the deeper link color, code inside
    a mark takes the mark's own ink rather than its token's color, and a
    rule that has to outrank one the report marks important carries the mark
    as well.
    """
    rules = """body {
  background  : var(--tm-page);
  color       : var(--tm-ink);
  font-family : var(--tm-sans);
}

pre { font-family: var(--tm-mono); }

a { color: var(--tm-link); }

/* A Vitest page opens on a band that carries no class of its own. */
header,
.wrapper > .pad1:first-child {
  background    : var(--tm-raised);
  border-bottom : 1px solid var(--tm-rule);
}

.quiet,
.coverage-summary td.empty,
header p.text,
footer .content,
#index th .arrows,
#source p .n,
#source p .n a,
#source p .n a:hover,
#source p .annotate { color: var(--tm-quiet); }

.fraction,
kbd,
span.cline-neutral,
header button,
header h2 a.button,
#help_panel,
#source p .annotate.long {
  background   : var(--tm-raised);
  border-color : var(--tm-rule);
  color        : var(--tm-ink);
}

header h2 a.button.current,
#filter_container #filter {
  background   : var(--tm-page);
  border-color : var(--tm-quiet);
  color        : var(--tm-ink);
}

.coverage-summary :is(tr, td, tbody),
.keyline-all,
#index :is(td, th),
#index tr.grouphead th { border-color: var(--tm-rule); }

#index th { color: var(--tm-ink); }

.cover-empty,
#index th:hover,
#index th[aria-sort="ascending"],
#index th[aria-sort="descending"],
#index tr.region:hover,
#source p .t:hover { background: var(--tm-raised); }

#scroll_marker {
  background   : var(--tm-page);
  border-color : var(--tm-rule);
}

#scroll_marker .marker { background: var(--tm-muted-shown); }

#source p .n.highlight {
  background : var(--tm-partial);
  color      : var(--tm-on-mark);
}

#source p .n.highlight a { color: var(--tm-on-mark); }

#source p .t { border-left-color: var(--tm-page); }

/* Every token takes the page's ink but for keywords, strings, numbers, and comments,
   across the prettify classes of Vitest and the token classes of coverage.py. */
:is(.pln, .pun, .opn, .clo, .typ, .tag, .atn, .dec, .var, .fun, .kwd) {
  color: inherit;
}

.kwd { font-weight: bold; }

.str,
.atv,
#source p .t :is(.str, .fst) { color: var(--tm-string); }

.lit,
#source p .t .num { color: var(--tm-ube-text); }

.com,
#source p .t .com {
  color      : var(--tm-quiet) !important;
  font-style : italic;
}

/* Code inside a mark takes the mark's own ink, which outranks the comment color only
   from below it, since both are important. */
:is(.cbranch-no, .cstat-no, .fstat-no) * { color: inherit !important; }

/* Each level of coverage sets the color its marks read and the wash its lines take,
   whether coverage.py marks a line run, partial, missed, or excluded, or Vitest marks a
   line or a total. A line coverage.py marks both run and partial reads as partial,
   whose rule comes later, except that it takes the run wash while only run lines show,
   as coverage.py's own sheet has it. */
:is(.run, .high, .cline-yes) {
  --tm-mark : var(--tm-covered);
  --tm-wash : var(--tm-covered-wash);
}

:is(.par, .medium) {
  --tm-mark : var(--tm-partial);
  --tm-wash : var(--tm-partial-wash);
}

:is(.mis, .low, .cline-no) {
  --tm-mark : var(--tm-missed);
  --tm-wash : var(--tm-missed-wash);
}

.exc {
  --tm-mark : var(--tm-muted-shown);
  --tm-wash : var(--tm-skipped);
}

#source p.run.show_run:not(.show_par) { --tm-wash: var(--tm-covered-wash); }

#source p:is(.run, .par, .mis, .exc) {
  & .t,
  &:is(.run2, .par2, .mis2, .exc2) .t { border-color: var(--tm-mark); }

  /* A shown line keeps its wash under the pointer, where coverage.py's own hover rule
     would otherwise replace it. */
  &:is(.show_run, .show_par, .show_mis, .show_exc) {
    & :is(.t, .t:hover),
    &:is(.run2, .par2, .mis2, .exc2) :is(.t, .t:hover) { background: var(--tm-wash); }
  }
}

header button:is(.run, .par, .mis, .exc) {
  background: var(--tm-wash);

  &:is(.show_run, .show_par, .show_mis, .show_exc) {
    background   : var(--tm-wash);
    border-color : var(--tm-mark);
  }
}

:is(.high, .medium, .low, .cline-yes, .cline-no) { background: var(--tm-wash); }

/* A link on a tint takes the deeper link color, which holds its contrast there. */
:is(.high, .medium, .low) {
  & a { color: var(--tm-deep); }

  &.status-line,
  & .cover-fill { background: var(--tm-mark); }

  & .chart { border-color: var(--tm-mark); }
}

/* A missed statement inside a missed function takes one fill rather than two, which
   would stack past what the ink reads against. */
:is(.cstat-no, .fstat-no) { background: var(--tm-missed-fill); }

:is(.cstat-no, .fstat-no) :is(.cstat-no, .fstat-no) { background: none; }

/* Vitest marks these states important, so each rule here does too. */
:is(.cstat-skip, .fstat-skip, .cbranch-skip, .skip-if-branch) {
  background : var(--tm-skipped) !important;
  color      : inherit !important;
}

/* A branch mark inside a missed statement keeps its own ink, which outranks the ink it
   would inherit from the statement only as the later of two important rules. */
.cbranch-no {
  background : var(--tm-partial) !important;
  color      : var(--tm-on-mark) !important;
}

/* Vitest marks the mark it steps to as highlighted, and each mark inside a block it
   steps to. */
.missing-if-branch,
.highlighted,
.highlighted :is(.cstat-no, .fstat-no, .cbranch-no) {
  background : var(--tm-missed) !important;
  color      : var(--tm-on-mark);
}
"""
    palette = Palette.shipped()
    report  = Report.shipped()
    read    = set(findall(r"var\(--tm-([a-z-]+)\)", rules))
    roles   = palette.roles.pairs | report.pairs | report.mixes
    written = {
        name: switched(palette.colors, role)
        for name, role in (roles | {"rule": palette.roles.rule}).items()
    } | {
        "mono" : "SFMono-Regular, Menlo, Monaco, Consolas, monospace",
        "sans" : (
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Ubuntu, '
            '"Helvetica Neue", sans-serif'
        )
    }
    declared = {name: value for name, value in written.items() if name in read}
    width    = max(map(len, declared))
    return (
        ":root {\n  color-scheme: light dark;\n\n"
        + "".join(
            f"  --tm-{name:<{width}} : {value};\n"
            for name, value in sorted(declared.items())
        )
        + "}\n\n@media (prefers-color-scheme: dark) {\n"
        + "  .coverage-summary .sorter { filter: invert(1); }\n}\n\n"
        + rules
    )


def documented() -> list[type[BaseModel]]:
    """
    Returns every service record the site documents, which is each record in
    `tidemark.gauges.schemas` that carries fields and that no other record
    extends.
    """
    return [
        model
        for _, model in getmembers(schemas, isclass)
        if issubclass(model, BaseModel)
        and model.__module__ == schemas.__name__
        and model.model_fields
        and not model.__subclasses__()
    ]


def fields() -> str:
    """
    Returns every documented service record as the JSON the site reads,
    naming each of its fields beside the type it holds.
    """
    held = {model.__name__: properties(model) for model in documented()}
    return as_json(
        value = {
            record: {name: kind(schema) for name, schema in declared.items()}
            for record, declared in held.items()
        }
    )


def graph() -> str:
    """
    Returns the analysis graph as the JSON the site draws it from, holding
    each step a reader can ask for, the steps it reads, what it returns, and
    the sentence its docstring opens on.
    """
    return as_json([step.model_dump() for step in Graph.over().shape])


def kind(schema: dict) -> str:
    """
    Returns a plain name for the type a JSON Schema property declares, which
    reads a reference as the record it names, a union as its alternatives,
    and an array as a list of whatever it holds.
    """
    named = {
        "boolean" : "true or false",
        "integer" : "whole number",
        "null"    : "empty",
        "number"  : "number",
        "string"  : "text"
    }
    if reference := schema.get("$ref"):
        return f"`{reference.rpartition('/')[2]}`"
    if alternatives := schema.get("anyOf"):
        return " or ".join(map(kind, alternatives))
    if schema.get("type") == "array":
        return f"list of {kind(schema['items'])}"
    return schema.get("format") or named[schema["type"]]


def labels() -> str:
    """
    Returns the label table `.github/CONTRIBUTING.md` carries, one row per
    label the registry at `.github/labels.toml` declares, in its order.
    """
    registry = from_toml(read(Path(".github/labels.toml")))["labels"]
    return table(
        headers = ["Label", "Covers"],
        rows    = [[f"`{label['name']}`", label["description"]] for label in registry]
    )


def palette() -> str:
    """
    Returns the palette as the JSON the site imports.
    """
    return as_json(Palette.shipped().model_dump())


def positions() -> str:
    """
    Returns every gauge the catalog carries as the JSON the site's map
    reads, holding what each one is, where it sits, who runs it, and whether
    its vertical reference is already established, with every position
    written unrounded.
    """
    return as_json(
        value = Catalog.shipped().stations.sort("name").select(
            "anchor",
            "latitude",
            "longitude",
            "name",
            "operator",
            "station",
            *(
                when(col(name).str.strip_chars() != "").then(col(name)).alias(name)
                for name in ["datum", "retired", "sensor", "vendor"]
            )
        ).to_dicts()
    )


def properties(model: type[BaseModel]) -> dict[str, dict]:
    """
    Returns the JSON Schema of each field `model` declares, under the name
    the package gives it.
    """
    return model.model_json_schema(by_alias=False)["properties"]


def read(path: Path) -> str:
    """
    Returns the text of the file at `path`.
    """
    return path.read_text(encoding="utf-8")


def records() -> str:
    """
    Returns one section per service record, its heading naming the record,
    its opening sentence taken from the record's docstring, and its table
    naming each field, the type it holds, and what it means.
    """
    return "\n\n".join(
        "\n\n".join(
            [
                f"{'#' * 3} `{model.__name__}`",
                summary_of(model.__doc__) + ".",
                table(
                    headers = ["Field", "Holds", "Meaning"],
                    rows    = [
                        [f"`{name}`", kind(schema), f"*{cell(schema['description'])}*"]
                        for name, schema in properties(model).items()
                    ]
                )
            ]
        )
        for model in documented()
    )


def stations() -> str:
    """
    Returns the table naming each column of the station table, what it
    holds, and the service that fills it, in the order the schema declares
    them.
    """
    schema = StationSchema.to_schema()
    return table(
        headers = ["Column", "Holds", "Filled From"],
        rows    = [
            [
                f"`{column.name}`",
                f"*{cell(column.description)}*",
                column.metadata["source"]
            ]
            for column in (schema.columns[name] for name in StationSchema.columns())
        ]
    )


def switched(colors: dict[str, str], role: Mix | Pair) -> str:
    """
    Writes `role` as the value its custom property holds, reading each
    color it names out of `colors`, one color where both schemes agree and a
    `light-dark()` choosing between two where they differ, a mix laying its
    color over the ground at each scheme's share.
    """
    light, dark = (
        (colors[role.light], colors[role.dark])
        if isinstance(role, Pair)
        else (
            f"color-mix(in srgb, {colors[role.color]} {share}%, transparent)"
            for share in (role.light, role.dark)
        )
    )
    return light if light == dark else f"light-dark({light}, {dark})"


def table(headers: Sequence[str], rows: Iterable[Sequence[str]]) -> str:
    """
    Returns a Markdown table whose header cells are bold, the form every
    table under `docs/` takes.
    """
    lines = [[f"**{header}**" for header in headers], *rows]
    ruled = [f"| {' | '.join(line)} |" for line in lines]
    return "\n".join([ruled[0], "|" + "---|" * len(headers), *ruled[1:]])


def regions() -> list[Region]:
    """
    Returns every region the task renders, each naming the page it sits on
    and the function that renders it.

    The task reference carries one region per group rather than one list, so
    a group's tasks sit under the prose describing that group. Which groups
    those are is read off the markers the page already carries, which keeps
    this list free of a second naming of them and free of the task listing
    itself, whereas `main` holds the run to covering every group a task
    belongs to.
    """
    return [
        Document(
            name     = "coverage",
            page     = Path(Coverage().get_option("html:extra_css")),
            rendered = coverage
        ),
        Document(
            name     = "fields",
            page     = Path("docs/.vitepress/lib/shared/records.json"),
            rendered = fields
        ),
        Document(
            name     = "graph",
            page     = Path("docs/.vitepress/lib/shared/graph.json"),
            rendered = graph
        ),
        Document(
            name     = "palette",
            page     = Path("docs/.vitepress/lib/shared/palette.json"),
            rendered = palette
        ),
        Document(
            name     = "positions",
            page     = Path("docs/.vitepress/lib/shared/stations.json"),
            rendered = positions
        ),
        Region(
            name     = "checks",
            page     = Path("docs/pages/reproduce/clone.md"),
            rendered = checks
        ),
        Region(
            name     = "commands",
            page     = Path("docs/pages/reference/commands.md"),
            rendered = commands
        ),
        Region(
            name     = "labels",
            page     = Path(".github/CONTRIBUTING.md"),
            rendered = labels
        ),
        Region(
            name     = "records",
            page     = Path("docs/pages/reference/records.md"),
            rendered = records
        ),
        Region(
            name     = "stations",
            page     = Path("docs/pages/sources/stations.md"),
            rendered = stations
        ),
        *Identity(page=Path("docs/pages/reference/identity.md")).regions(),
        *Tasks(page=Path("docs/pages/reference/tasks.md")).regions()
    ]


@app.default
def main(*, check: bool = False) -> int:
    """
    Rewrites each region whose page has drifted from the declaration it is
    rendered from, and returns the exit status.

    Args:
        check: Write nothing, and print each drifted page's lines beneath an
               annotation naming it, exiting nonzero where one drifted.
    """
    if not check:
        for region in regions():
            if region.write():
                print(f"🖋️ Rendered {region.page}.")
        return 0

    drifted = [(region, drift) for region in regions() if (drift := region.drift)]
    for region, drift in drifted:
        print(region.annotation)
        print("\n".join(drift))
    return 1 if drifted else 0


if __name__ == "__main__":

    app()
