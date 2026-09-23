#!/usr/bin/env -S uv run --exact --locked
# MISE description = "Render the tables each page reads from the package's declarations"
"""
Rewrites each region of a page under `docs/` that a declaration in the
package already describes, so a column renamed in a schema or a field added
to a record reaches the page documenting it. A region sits between a pair
of HTML comments named for it, which neither GitHub nor the site shows
a reader. Run with `--check` it writes nothing, prints the lines of each
page that have drifted, and exits nonzero, which is what the `🦈 Audit`
row calls.

The regions rendered today are the station table's columns
from `StationSchema`, the service records from every record in
`tidemark.gauges.schemas` that no other record extends, the checks
`mise doctor project` runs from the `[doctor.checks]` tables of
`.mise/config.toml`, every `tidemark` subcommand from the docstring each
one carries, and every `mise` task from the frontmatter each one declares.
The files written whole are the palette from `Palette.shipped()`, the gauge
positions from the catalog, and the analysis graph the site draws from
`Graph.shape`.
"""

from argparse        import ArgumentParser
from collections.abc import Callable, Iterable, Sequence
from cyclopts.docs   import generate_markdown_docs
from dataclasses     import dataclass
from difflib         import unified_diff
from inspect         import cleandoc, getmembers, isclass
from json            import dumps as to_json
from pandas          import isna
from pathlib         import Path
from pydantic        import BaseModel
from subprocess      import check_output
from tomllib         import loads as from_toml

from tidemark.cli              import app
from tidemark.gauges           import schemas
from tidemark.gauges.catalog   import Catalog
from tidemark.gauges.frames    import StationSchema
from tidemark.identity.schemas import Palette
from tidemark.pipeline.graph   import Graph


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
    def closes(self) -> str:
        """
        Returns the comment that ends the region, which carries a leading
        slash the way a closing HTML tag does.
        """
        return f"<!-- /tidemark-{self.name} -->"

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
        return f"<!-- tidemark-{self.name} -->"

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


def commands() -> str:
    """
    Returns the reference cyclopts renders for the app and each subcommand
    beneath it, one heading level below the heading the region sits under
    and without the table of contents that heading stands in for.

    cyclopts decides whether to render the app's own usage block from how
    deep `app_stack` is, so a render asked for while a subcommand runs
    describes the app as a subcommand and drops that block, whereas reading
    from the root frame alone renders one text either way.
    """
    running             = app.app_stack.stack
    app.app_stack.stack = running[:1]
    try:
        return generate_markdown_docs(app, generate_toc=False, heading_level=3).strip()
    finally:
        app.app_stack.stack = running


def graph() -> str:
    """
    Returns the analysis graph as the JSON the site draws it from, holding
    each step a reader can ask for, the steps it reads, what it returns, and
    the sentence its docstring opens on.

    The drawing therefore follows the package rather than a list kept
    beside it, so a step added to a stage module reaches the site and a step
    removed leaves it.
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


def palette() -> str:
    """
    Returns the palette as the JSON the site imports.
    """
    return as_json(Palette.shipped().model_dump())


def positions() -> str:
    """
    Returns every gauge the catalog carries as the JSON the site's map
    reads, holding what each one is, where it sits, who runs it, and whether
    its vertical reference is already established. Nothing is rounded,
    since the map projects the positions itself and a card states them as
    published.
    """
    # The frame is indexed by each gauge's own id rather than carrying one as a column.
    return as_json(
        value = [
            {
                "anchor"    : bool(row.anchor),
                "datum"     : said(row.datum),
                "latitude"  : float(row.latitude),
                "longitude" : float(row.longitude),
                "name"      : row.name,
                "operator"  : row.operator,
                "retired"   : said(row.retired),
                "station"   : row.Index,
                "vendor"    : said(row.vendor)
            }
            for row in (
                Catalog.shipped()
                       .stations.sort_values("name")
                       .itertuples()
            )
        ]
    )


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
    documented = [
        model
        for _, model in getmembers(schemas, isclass)
        if issubclass(model, BaseModel)
        and model.__module__ == schemas.__name__
        and model.model_fields
        and not model.__subclasses__()
    ]
    return "\n\n".join(
        "\n\n".join(
            [
                f"{'#' * 3} `{model.__name__}`",
                cell(cleandoc(model.__doc__).partition("\n\n")[0]) + ".",
                table(
                    headers = ["Field", "Holds", "Meaning"],
                    rows    = [
                        [f"`{name}`", kind(schema), f"*{cell(schema['description'])}*"]
                        for name, schema in model.model_json_schema(by_alias=False)[
                            "properties"
                        ].items()
                    ]
                )
            ]
        )
        for model in documented
    )


def said(value: object) -> str | None:
    """
    Returns a cell as the site reads it, which is the text it holds or
    nothing at all where the services left it empty.
    """
    return None if isna(value) or not str(value).strip() else str(value)


def stations() -> str:
    """
    Returns the table naming each column of the station table, what it
    holds, and the service that fills it, the index leading the columns
    it keys.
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
            for column in (schema.index, *schema.columns.values())
        ]
    )


def table(headers: Sequence[str], rows: Iterable[Sequence[str]]) -> str:
    """
    Returns a Markdown table whose header cells are bold, the form every
    table under `docs/` takes.
    """
    lines = [[f"**{header}**" for header in headers], *rows]
    ruled = [f"| {' | '.join(line)} |" for line in lines]
    return "\n".join([ruled[0], "|" + "---|" * len(headers), *ruled[1:]])


def tasks() -> str:
    """
    Returns the list mise renders from the frontmatter each task declares,
    naming every task's usage, its alias where it declares one, the tasks
    it waits on, and its description. A task declaring `hide = true` reaches
    neither the list nor the page.
    """
    return check_output(["mise", "generate", "task-docs"], encoding="utf-8").strip()


def main(regions: Sequence[Region], tokens: Sequence[str] | None = None) -> int:
    """
    Writes every drifted page, or under `--check` prints each page's drift
    beneath an annotation naming it, and returns the exit status.
    """
    parser = ArgumentParser(description=cleandoc(__doc__).partition("\n\n")[0])
    parser.add_argument(
        "--check",
        action = "store_true",
        help   = "report drift, write nothing"
    )
    if not parser.parse_args(tokens).check:
        for region in regions:
            if region.write():
                print(f"🖋️ Rendered {region.page}.")
        return 0

    drifted = [(region, drift) for region in regions if (drift := region.drift)]
    for region, drift in drifted:
        print(
            f"::error file={region.page}::the {region.name} region has drifted from "
            "the declaration it is rendered from, so run `mise run docs:render`"
        )
        print("\n".join(drift))
    return 1 if drifted else 0


def regions() -> list[Region]:
    """
    Returns every region the task renders, each naming the page it sits on
    and the function that renders it.
    """
    return [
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
            name     = "records",
            page     = Path("docs/pages/reference/records.md"),
            rendered = records
        ),
        Region(
            name     = "stations",
            page     = Path("docs/pages/sources/stations.md"),
            rendered = stations
        ),
        Region(
            name     = "tasks",
            page     = Path("docs/pages/reference/tasks.md"),
            rendered = tasks
        )
    ]


if __name__ == "__main__":

    raise SystemExit(main(regions()))
