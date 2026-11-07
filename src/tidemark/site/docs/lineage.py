"""
Holds `Lineage`, what each file `docs:render` writes for the site
from a table the package ships is built from, which the task writes to
`lineage.json` beside those files, naming the command, the tables, the
analysis steps upstream of those tables, and the parts behind each beside
the release whose tars carry them, so the site reads the command, the parts,
and the release behind a visual's data, and the rail's card its tables,
without a list of its own.
"""

from collections.abc import Iterable
from pydantic        import BaseModel
from typing          import Self

from tidemark.analysis.pipeline.graph import Graph
from tidemark.site.docs.outputs       import Document, Output
from tidemark.sources.storage.store   import Store
from tidemark.sources.swot.origins    import Origins


class Lineal(BaseModel, extra="forbid", frozen=True, use_attribute_docstrings=True):
    """
    What one file `docs:render` writes for the site is built from.
    """

    command: str
    """
    The `tidemark` subcommand writing the tables the file is written from.
    """

    parts: frozendict[str, int]
    """
    How many SWOT parts that subcommand recorded reading in each directory
    under `data/swot/`, as `parts.json` records them, none for a subcommand
    reading no part.
    """

    release: str | None
    """
    The release whose tars carry those parts or those answers, as
    `parts.json` records it for that subcommand, `None` for a subcommand it
    records nothing for.
    """

    responses: int
    """
    How many service answers that subcommand recorded, as `parts.json` names
    them beside the index filing them, none for a subcommand recording no
    answer.
    """

    steps: list[str]
    """
    Every analysis step upstream of the tables, as Hamilton's
    `what_is_upstream_of` finds them, in the order of their names, none for
    a table no step computes.
    """

    tables: list[str]
    """
    The path of each table below the repository's root.
    """

    @classmethod
    def of(cls, document: Document, graph: Graph, recorded: Origins) -> Self:
        """
        Reads what `document` is built from, the parts and the release
        its subcommand recorded in `recorded`, and every step of `graph`
        upstream of the steps computing its tables.
        """
        upstream = graph.uncached.what_is_upstream_of(*document.steps)

        return cls(
            command = document.command,
            parts   = frozendict(
                {
                    folder: len(fingerprint.digests)
                    for folder, fingerprint in recorded.parts(document.command).items()
                }
            ),
            release   = recorded.releases.get(document.command),
            responses = recorded.responses(document.command),
            steps     = sorted({node.name for node in upstream} & set(graph.declared)),
            tables    = [
                table.relative_to(Store.repository()).as_posix()
                for table in document.tables
            ]
        )


class Lineage(BaseModel, extra="forbid", frozen=True):
    """
    The lineage of each file `docs:render` writes for the site from a table
    the package ships, under the file's name.
    """

    files: frozendict[str, Lineal]

    @property
    def document(self) -> dict[str, object]:
        """
        Gathers the lineage the way the site reads it, each file's lineage
        under its name.
        """
        return {name: lineal.model_dump() for name, lineal in self.files.items()}

    @classmethod
    def read(cls, rendered: Iterable[Output]) -> Self:
        """
        Reads the lineage of each document among `rendered` written from a
        table the package ships, as `Lineal.of` reads it.
        """
        graph    = Graph.over()
        recorded = Origins.shipped()

        return cls(
            files = frozendict(
                {
                    output.page.name: Lineal.of(output, graph, recorded)
                    for output in rendered
                    if isinstance(output, Document) and output.command is not None
                }
            )
        )
