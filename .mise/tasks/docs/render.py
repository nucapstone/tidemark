#!/usr/bin/env -S uv run --exact --locked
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
that no other record extends, the checks `mise doctor project` runs
from the `[doctor.checks]` tables of `.mise/config.toml`, and the
label table `.github/CONTRIBUTING.md` carries from the registry at
`.github/labels.toml`. The files written whole are the palette from
`Palette.shipped()`, the stylesheet both coverage reports take from that
same palette, the gauge positions from the catalog, the analysis graph the
site draws from `Graph.shape`, and the fields of those same service records,
which the front page sets out as a thumbnail.
"""

from collections.abc import Callable, Iterable, Sequence
from cyclopts        import App, Parameter
from dataclasses     import dataclass
from difflib         import unified_diff
from inspect         import getmembers, isclass
from json            import dumps as to_json
from pandas          import isna
from pathlib         import Path
from pydantic        import BaseModel
from tomllib         import loads as from_toml

from tidemark.gauges           import schemas
from tidemark.gauges.catalog   import Catalog
from tidemark.gauges.frames    import StationSchema
from tidemark.identity.schemas import Palette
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


def coverage() -> str:
    """
    Returns the stylesheet both coverage reports take, declaring each color
    of the palette under the custom property the site names it by, then the
    few roles a report page draws, meaning its page, its raised surfaces,
    its ink, its quieter text, its links, its rules, and its two typefaces,
    each set from the palette once for a light scheme and once for a dark
    one.

    The rules name the classes coverage.py and Vitest each give their own
    report and read only those roles, so the two reports follow the reader's
    color scheme together and color the lines and totals a report marks
    as covered in celadon, as partly covered in eureka, and as missed in
    apricot, at a lighter tint under the dark scheme. A link on one of those
    tints takes a shade of the link color further from the page's own, and
    code inside a mark takes the mark's own ink rather than its token's
    color, while a rule that has to outrank one the report marks important
    carries the mark as well.
    """
    return (
        ":root {\n"
        + "".join(
            f"  --tm-{name}: {color};\n"
            for name, color in sorted(Palette.shipped().colors.items())
        )
        + "}\n"
        + """
:root {
  color-scheme : light dark;

  --tm-ink         : var(--tm-dark);
  --tm-link        : var(--tm-toronto);
  --tm-link-tinted : var(--tm-toronto-deep);
  --tm-mono        : SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --tm-number      : var(--tm-ube-ink);
  --tm-page        : var(--tm-ground);
  --tm-quiet       : var(--tm-muted-ink);
  --tm-raised      : var(--tm-ground-lift);
  --tm-rule        : color-mix(in srgb, var(--tm-muted) 40%, transparent);
  --tm-sans        : -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
                     Ubuntu, "Helvetica Neue", sans-serif;
  --tm-sprite      : none;
  --tm-string      : var(--tm-toronto-deep);
  --tm-tint        : 25%;
}

@media (prefers-color-scheme: dark) {
  :root {
    --tm-ink         : var(--tm-ground);
    --tm-link        : var(--tm-toronto-mid);
    --tm-link-tinted : var(--tm-toronto-pale);
    --tm-number      : var(--tm-ube-lift);
    --tm-page        : var(--tm-dark);
    --tm-quiet       : var(--tm-muted);
    --tm-raised      : var(--tm-dark-lift);
    --tm-rule        : color-mix(in srgb, var(--tm-muted) 30%, transparent);
    --tm-sprite      : invert(1);
    --tm-string      : var(--tm-chambray);
    --tm-tint        : 15%;
  }
}

body {
  background  : var(--tm-page);
  color       : var(--tm-ink);
  font-family : var(--tm-sans);
}

pre,
kbd,
#source,
#index {
  font-family: var(--tm-mono);
}

a,
a:visited,
div.path a:visited {
  color: var(--tm-link);
}

:is(.high, .medium, .low) a {
  color: var(--tm-link-tinted);
}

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
#source p .annotate {
  color: var(--tm-quiet);
}

.fraction,
kbd,
span.cline-neutral,
header button,
header h2 a.button,
#help_panel {
  background   : var(--tm-raised);
  border-color : var(--tm-rule);
  color        : var(--tm-ink);
}

header button.current,
header h2 a.button.current,
#filter_container #filter {
  background   : var(--tm-page);
  border-color : var(--tm-quiet);
  color        : var(--tm-ink);
}

.coverage-summary tr,
.coverage-summary td,
.coverage-summary tbody,
.keyline-all,
pre.prettyprint,
#index td,
#index th,
#scroll_marker {
  border-color: var(--tm-rule);
}

#index th {
  color: var(--tm-ink);
}

.cover-empty,
#index th:hover,
#index th[aria-sort="ascending"],
#index th[aria-sort="descending"],
#index tr.region:hover,
#source p .t:hover {
  background: var(--tm-raised);
}

#scroll_marker {
  background: var(--tm-page);
}

#scroll_marker .marker {
  background: var(--tm-muted);
}

.coverage-summary .sorter {
  filter: var(--tm-sprite);
}

.pln,
.pun,
.opn,
.clo,
.typ,
.tag,
.atn,
.dec,
.var,
.fun {
  color: inherit;
}

.kwd,
#source p .t .key {
  color       : inherit;
  font-weight : bold;
}

.str,
.atv,
#source p .t .str,
#source p .t .fst {
  color: var(--tm-string);
}

.lit,
#source p .t .num {
  color: var(--tm-number);
}

.com,
#source p .t .com {
  color      : var(--tm-quiet) !important;
  font-style : italic;
}

:is(.cbranch-no, .cstat-no, .fstat-no, .cstat-yes) * {
  color: inherit !important;
}

#source p .t {
  border-left-color: var(--tm-page);
}

#source p.run .t,
#source p.run.run2 .t,
header button.run.show_run {
  border-color: var(--tm-celadon);
}

#source p.par .t,
#source p.par.par2 .t,
header button.par.show_par {
  border-color: var(--tm-eureka);
}

#source p.mis .t,
#source p.mis.mis2 .t,
header button.mis.show_mis {
  border-color: var(--tm-apricot);
}

#source p.run.show_run .t,
#source p.run.run2.show_run .t,
header button.run,
header button.run.show_run,
.high,
.cline-yes {
  background: color-mix(in srgb, var(--tm-celadon) var(--tm-tint), transparent);
}

#source p.par.show_par .t,
#source p.par.par2.show_par .t,
header button.par,
header button.par.show_par,
.medium {
  background: color-mix(in srgb, var(--tm-eureka) var(--tm-tint), transparent);
}

#source p.mis.show_mis .t,
#source p.mis.mis2.show_mis .t,
header button.mis,
header button.mis.show_mis,
.low,
.cline-no {
  background: color-mix(in srgb, var(--tm-apricot) var(--tm-tint), transparent);
}

.cstat-yes {
  background: color-mix(in srgb, var(--tm-celadon) 50%, transparent);
}

.cstat-no,
.fstat-no {
  background: color-mix(in srgb, var(--tm-apricot) 50%, transparent);
}

.cstat-skip,
.fstat-skip,
.cbranch-skip,
.skip-if-branch {
  background : color-mix(in srgb, var(--tm-muted) 30%, transparent) !important;
  color      : inherit !important;
}

.cbranch-no {
  background : var(--tm-eureka) !important;
  color      : var(--tm-dark);
}

.missing-if-branch,
.highlighted .cstat-no,
.highlighted .fstat-no,
.highlighted .cbranch-no {
  background : var(--tm-apricot-ink) !important;
  color      : var(--tm-ground);
}

#source p .n.highlight {
  background: var(--tm-eureka);
}

.status-line.high,
.high .cover-fill {
  background: var(--tm-celadon);
}

.status-line.medium,
.medium .cover-fill {
  background: var(--tm-eureka);
}

.status-line.low,
.low .cover-fill {
  background: var(--tm-apricot);
}

.high .chart {
  border-color: var(--tm-celadon);
}

.medium .chart {
  border-color: var(--tm-eureka);
}

.low .chart {
  border-color: var(--tm-apricot);
}
"""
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
        value = [
            {
                "anchor"    : bool(row.anchor),
                "datum"     : said(row.datum),
                "latitude"  : float(row.latitude),
                "longitude" : float(row.longitude),
                "name"      : row.name,
                "operator"  : row.operator,
                "retired"   : said(row.retired),
                "sensor"    : said(row.sensor),
                "station"   : row.station,
                "vendor"    : said(row.vendor)
            }
            for row in (
                Catalog.shipped()
                       .stations.sort_values("name")
                       .reset_index()
                       .itertuples()
            )
        ]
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


def regions() -> list[Region]:
    """
    Returns every region the task renders, each naming the page it sits on
    and the function that renders it.
    """
    return [
        Document(
            name     = "coverage",
            page     = Path("docs/.vitepress/lib/shared/coverage.css"),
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
        )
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
