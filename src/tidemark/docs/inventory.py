"""
Holds `Targets`, every file `docs:render` writes, which the task and the
audit's `RenderCheck` both read, so the list is declared once.
"""

from collections.abc import Iterator
from coverage        import Coverage
from pathlib         import Path
from pydantic        import RootModel
from typing          import Self

from tidemark.citations.schemas import Bibliography
from tidemark.cli               import app
from tidemark.docs.records      import Columns, Identity, Records
from tidemark.docs.repository   import Commands, Doctor, Labels, Tasks
from tidemark.docs.targets      import Document, Footnotes, Layout, Region, Target
from tidemark.gauges.catalog    import Catalog
from tidemark.gauges.frames     import StationSchema
from tidemark.identity.schemas  import Report
from tidemark.pipeline.graph    import Graph
from tidemark.repo.tree         import Tree
from tidemark.swot.timetable    import Timetable

# The directory holding each JSON file the site reads and `docs:render` writes
SHARED = Path("docs/.vitepress/lib/shared")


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
        Lists every file the repository's declarations render into, then
        every JSON file written by hand, ending on the footnotes of every
        Markdown file git tracks. The footnotes come last because they read
        each page after its regions are written, so a region that cites a
        study gets its definition in the same run.

        Args:
            tree: The checkout the task reference reads its listing through,
                  where the caller already holds one.
        """
        identity = Identity()
        records  = Records.documented()
        rendered = [
            Document(
                name     = "coverage",
                page     = Path(Coverage().get_option("html:extra_css")),
                rendered = lambda: Report.shipped().stylesheet
            ),
            Document.json(
                name  = "fields",
                page  = SHARED / "records.json",
                value = lambda: records.fields
            ),
            Document.json(
                name  = "faces",
                page  = SHARED / "faces.json",
                value = lambda: identity.faces.model_dump(mode="json")
            ),
            Document.json(
                name  = "graph",
                page  = SHARED / "graph.json",
                value = lambda: [step.model_dump() for step in Graph.over().shape]
            ),
            Document.json(
                name  = "palette",
                page  = SHARED / "palette.json",
                value = lambda: identity.palette.model_dump()
            ),
            Document.json(
                name  = "positions",
                page  = SHARED / "stations.json",
                value = lambda: Catalog.shipped().positions
            ),
            Document.json(
                name  = "timetable",
                page  = SHARED / "timetable.json",
                value = lambda: Timetable.shipped().document
            ),
            Document.json(
                name  = "title",
                page  = SHARED / "title.json",
                value = lambda: identity.title.model_dump()
            ),
            Region(
                name     = "checks",
                page     = Path("docs/pages/reproduce/clone.md"),
                rendered = lambda: Doctor.read().table
            ),
            Region(
                name     = "commands",
                page     = Path("docs/pages/reference/commands.md"),
                rendered = lambda: Commands(app).reference
            ),
            *identity.regions(),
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
                name     = "schedule-looks",
                page     = Path("docs/pages/methods/schedule.md"),
                rendered = lambda: Timetable.shipped().tally(Catalog.shipped())
            ),
            Region(
                name     = "schedule-sides",
                page     = Path("docs/pages/methods/schedule.md"),
                rendered = lambda: Timetable.shipped().sides(Catalog.shipped())
            ),
            Region(
                name     = "stations",
                page     = Path("docs/pages/sources/stations.md"),
                rendered = lambda: Columns(model=StationSchema).table
            ),
            *Tasks(tree=tree).regions()
        ]
        return cls(
            [
                *rendered,
                *Layout.tracked(rendered),
                *Footnotes.tracked(Bibliography.shipped())
            ]
        )
