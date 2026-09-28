"""
Holds `Targets`, every file `docs:render` writes, which the task and the
audit's `RenderCheck` both read, so the list is declared once.
"""

from collections.abc import Iterator
from coverage        import Coverage
from functools       import cache
from pathlib         import Path
from pydantic        import RootModel
from typing          import Self

from tidemark.citations.schemas import Bibliography
from tidemark.cli               import app
from tidemark.docs.commands     import Commands
from tidemark.docs.records      import Columns, Records
from tidemark.docs.repository   import Doctor, Labels, Tasks
from tidemark.docs.targets      import Document, Footnotes, Region, Target
from tidemark.gauges.catalog    import Catalog
from tidemark.gauges.frames     import StationSchema
from tidemark.identity.schemas  import Palette, Report
from tidemark.pipeline.graph    import Graph
from tidemark.repo.tree         import Tree


class Targets(RootModel[list[Target]]):
    """
    The files `docs:render` writes, in the order the task writes them, each
    naming the path it is written to.
    """

    def __iter__(self) -> Iterator[Target]:
        """
        Reads the targets in the order the task writes them.
        """
        return iter(self.root)

    @classmethod
    def shipped(cls, tree: Tree | None = None) -> Self:
        """
        Lists every file the repository's declarations render into, ending
        on the footnotes of every Markdown file git tracks. The footnotes
        come last because they read each page after its regions are written,
        so a region that cites a study gets its definition in the same
        run. The command page and the file the site's panel reads share one
        reading of the command, taken on the first target that needs it.

        Args:
            tree: The checkout the task reference reads its listing through,
                  where the caller already holds one.
        """
        records  = Records.documented()
        tasks    = Tasks(page=Path("docs/pages/reference/tasks.md"), tree=tree)
        commands = cache(lambda: Commands.read(app, tasks.invocations(app)))
        return cls(
            [
                Document(
                    name     = "coverage",
                    page     = Path(Coverage().get_option("html:extra_css")),
                    rendered = lambda: Report.shipped().stylesheet
                ),
                Document.json(
                    name  = "fields",
                    page  = Path("docs/.vitepress/lib/shared/records.json"),
                    value = lambda: records.fields
                ),
                Document.json(
                    name  = "graph",
                    page  = Path("docs/.vitepress/lib/shared/graph.json"),
                    value = lambda: [step.model_dump() for step in Graph.over().shape]
                ),
                Document.json(
                    name  = "palette",
                    page  = Path("docs/.vitepress/lib/shared/palette.json"),
                    value = lambda: Palette.shipped().model_dump()
                ),
                Document.json(
                    name  = "positions",
                    page  = Path("docs/.vitepress/lib/shared/stations.json"),
                    value = lambda: Catalog.shipped().positions
                ),
                Document.json(
                    name  = "studies",
                    page  = Path("docs/.vitepress/lib/shared/studies.json"),
                    value = lambda: Bibliography.shipped().listed
                ),
                Document.json(
                    name  = "subcommands",
                    page  = Path("docs/.vitepress/lib/shared/commands.json"),
                    value = lambda: commands().model_dump()
                ),
                Region(
                    name     = "checks",
                    page     = Path("docs/pages/reproduce/clone.md"),
                    rendered = lambda: Doctor.read().table
                ),
                Region(
                    name     = "commands",
                    page     = Path("docs/pages/reference/commands.md"),
                    rendered = lambda: commands().sections
                ),
                Region(
                    name     = "labels",
                    page     = Path(".github/CONTRIBUTING.md"),
                    rendered = lambda: Labels.read().table
                ),
                Region(
                    name     = "records",
                    page     = Path("docs/pages/reference/records.md"),
                    rendered = lambda: records.sections
                ),
                Region(
                    name     = "stations",
                    page     = Path("docs/pages/sources/stations.md"),
                    rendered = lambda: Columns(model=StationSchema).table
                ),
                *tasks.regions(),
                *Footnotes.tracked(Bibliography.shipped())
            ]
        )
