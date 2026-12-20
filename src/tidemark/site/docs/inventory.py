"""
Holds `Outputs`, every file `docs:render` writes, which the task and the
audit's `RenderCheck` both read, so the list is declared once.
"""

from collections.abc import Iterator
from coverage        import Coverage
from functools       import cache, partial
from pathlib         import Path
from pydantic        import RootModel
from typing          import Self

from tidemark.analysis.matchup.comparison import Comparison, PORTLAND
from tidemark.analysis.matchup.findings   import Findings
from tidemark.analysis.matchup.neighbors  import Neighbors
from tidemark.analysis.network.fitted     import Accuracy
from tidemark.analysis.pipeline.graph     import Graph
from tidemark.analysis.scores.tuning      import Tuning
from tidemark.analysis.temperature.fitted import Temperature
from tidemark.analysis.tides.fitted       import Tides
from tidemark.site.citations.licenses     import Licensing
from tidemark.site.citations.reports      import Reports
from tidemark.site.citations.schemas      import Bibliography
from tidemark.site.docs.captions          import Caption
from tidemark.site.docs.commands          import Commands
from tidemark.site.docs.corrections       import Corrections
from tidemark.site.docs.holdings          import Holdings
from tidemark.site.docs.kit               import Kit
from tidemark.site.docs.lineage           import Lineage
from tidemark.site.docs.outputs           import Document, Footnotes, Layout, Noted, Output, Region
from tidemark.site.docs.records           import Identity, Records
from tidemark.site.docs.repository        import Doctor, Labels, Pins, Tasks
from tidemark.site.docs.summary           import Summary
from tidemark.site.docs.talks             import Talk
from tidemark.site.identity.marks         import Marks
from tidemark.site.identity.schemas       import Report
from tidemark.site.identity.terminal      import documented
from tidemark.site.identity.values        import Values
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.storage.atomic      import published
from tidemark.sources.storage.releases    import Release
from tidemark.sources.swot.corrections    import Correction
from tidemark.sources.swot.example        import Example
from tidemark.sources.swot.products       import Products
from tidemark.sources.swot.samples        import Samples
from tidemark.sources.swot.schedule       import Schedule
from tidemark.tooling.cli                 import app
from tidemark.tooling.repo.schemas        import Citation
from tidemark.tooling.repo.tree           import Tree

# The directory holding each file the site reads that `docs:render` writes
RENDERED = Path("docs/.vitepress/lib/rendered")


class Outputs(RootModel[list[Output]]):
    """
    The files `docs:render` writes, in the order the task writes them, each
    naming the path it is written to.
    """

    def __iter__(self) -> Iterator[Output]:
        """
        Reads the outputs in the order the task writes them.
        """
        return iter(self.root)

    @classmethod
    @published()
    def shipped(cls, tree: Tree | None = None) -> Self:
        """
        Lists every file the repository's declarations render into, the
        marks first, then every JSON file written by hand, ending on the
        footnotes of every Markdown file git tracks. The footnotes come
        last because they read each page after its regions are written, so
        a region that cites an entry, as a caption does, gets its definition
        in the same run. The command page and the file the site's panel
        reads share one reading of the command, taken by the first output
        that needs it. The pass the methods page draws at each gauge is
        drawn out of the store, as `Example.drawn` draws it, and where the
        store holds no pass, each gauge's file the repository tracks stays
        as it stands.

        Args:
            tree: The checkout the task page reads its listing through and
                  the pins are read from, where the caller already holds
                  one.
        """
        bibliography = Bibliography.shipped()
        holdings     = Holdings.shipped()
        identity     = Identity()
        kit          = Kit.read()
        marks        = Marks()
        records      = Records.documented()
        tasks        = Tasks(tree=tree)
        values       = Values.shipped()
        accuracy     = cache(Accuracy.shipped)
        catalog      = cache(Catalog.shipped)
        commands     = cache(lambda: Commands.read(app, tasks.invocations(app)))
        comparison   = cache(Comparison.shipped)
        corrections  = cache(Corrections.shipped)
        example      = cache(Example.drawn)
        findings     = cache(Findings.shipped)
        neighbors    = cache(Neighbors.shipped)
        portland     = cache(lambda: catalog().series(PORTLAND)[0])
        products     = cache(lambda: Products.drawn(catalog()))
        schedule     = cache(Schedule.shipped)
        summary      = cache(
            lambda: Summary.read(accuracy(), catalog(), comparison(), neighbors())
        )
        temperature = cache(Temperature.shipped)
        tides       = cache(Tides.shipped)
        tuning      = cache(Tuning.shipped)
        tracked     = ("counts", "ground_tracks")
        licensing   = cache(Licensing.shipped)
        for read in (
            accuracy, catalog, comparison, findings, neighbors,
            schedule, temperature, tides, tuning
        ):
            read()
        stations = example().stations or sorted(
            [
                Example.STATION,
                *(
                    page.stem.removeprefix("pass-")
                    for page in Output.listed(f"{RENDERED}/pass-*.json")
                )
            ]
        )
        drawn = partial(
            Document.json,
            command = "compare",
            steps   = ("samples",),
            tables  = (Samples.folder(),)
        )
        passed  = partial(drawn, kept=example().samples.is_empty)
        undrawn = lambda: products() is None

        rendered = [
            *(
                Document(
                    name     = Path(path).stem,
                    page     = Path(path),
                    rendered = partial(marks.file, path)
                )
                for path in marks.palette.emblems
            ),
            Document(
                name     = "risen",
                page     = RENDERED / "risen.svg",
                rendered = lambda: marks.risen
            ),
            Document(
                name     = "stamp",
                page     = RENDERED / "stamp.svg",
                rendered = lambda: marks.stamped
            ),
            Document(
                name     = "site-credits",
                page     = Path("docs/public/CREDITS.md"),
                rendered = lambda: licensing().pointed(
                    Release.site,
                    bibliography,
                    sources = (
                        "Each data source's notice stands on **[Credits]"
                        f"({documented('data/#credits')})**."
                    )
                )
            ),
            Document(
                name     = "coverage",
                page     = Path(Coverage().get_option("html:extra_css")),
                rendered = lambda: Report.shipped().stylesheet
            ),
            Document.json(
                name  = "authors",
                page  = RENDERED / "authors.json",
                value = lambda: Citation.read(tree).listed
            ),
            Document.json(
                name  = "kept",
                page  = RENDERED / "holdings.json",
                value = lambda: Document.columned(holdings.document, "holdings")
            ),
            *(
                passed(
                    name = station,
                    page = (
                        RENDERED / "example.json"
                        if station == Example.STATION
                        else RENDERED / f"pass-{station}.json"
                    ),
                    value = partial(
                        lambda key: example().document(catalog(), key),
                        station
                    )
                )
                for station in stations
            ),
            Document.json(
                name  = "credited",
                page  = RENDERED / "credits.json",
                value = lambda: licensing().credited(bibliography)
            ),
            passed(
                name  = "talk",
                page  = RENDERED / "talk.json",
                value = lambda: example().document(
                    catalog(),
                    Example.STATION,
                    pinned = True
                )
            ),
            Document.json(
                name  = "faces",
                page  = RENDERED / "faces.json",
                value = lambda: identity.faces.model_dump(mode="json")
            ),
            Document.json(
                name  = "graph",
                page  = RENDERED / "graph.json",
                value = lambda: [step.model_dump() for step in Graph.over().shape]
            ),
            Document.json(
                name  = "palette",
                page  = RENDERED / "palette.json",
                value = lambda: identity.palette.model_dump()
            ),
            Document.json(
                name  = "roles",
                page  = RENDERED / "roles.json",
                value = lambda: identity.palette.roles.paged
            ),
            Document(
                name     = "properties",
                page     = Kit.root / "styles" / "values.css",
                rendered = lambda: values.stylesheet
            ),
            Document(
                name     = "theme",
                page     = Kit.root / "styles" / "theme.css",
                rendered = lambda: values.tailwind
            ),
            Document.json(
                name  = "values",
                page  = Kit.root / "manifest" / "values.json",
                value = lambda: values.model_dump()
            ),
            Document.json(
                name  = "paged",
                page  = Kit.root / "manifest" / "paged.json",
                value = lambda: values.paged
            ),
            Document.json(
                command = "catalog",
                name    = "positions",
                page    = RENDERED / "stations.json",
                tables  = (Catalog.destination(),),
                value   = lambda: catalog().positions
            ),
            Document.json(
                name  = "reported",
                page  = RENDERED / "reported.json",
                value = lambda: Reports.shipped().listed
            ),
            Document.json(
                command = "compare",
                name    = "neighbors",
                page    = RENDERED / "neighbors.json",
                steps   = tuple(Comparison.model_fields),
                tables  = Comparison.destinations(),
                value   = lambda: comparison().neighbored(catalog(), neighbors())
            ),
            Document.json(
                command = "compare",
                name    = "residuals",
                page    = RENDERED / "residuals.json",
                steps   = tuple(Comparison.model_fields),
                tables  = Comparison.destinations(),
                value   = lambda: comparison().document(catalog())
            ),
            Document.json(
                command = "measure",
                name    = "jumps",
                page    = RENDERED / "jumps.json",
                steps   = tuple(Findings.model_fields),
                tables  = Findings.destinations(),
                value   = lambda: findings().jumped
            ),
            Document.json(
                command = "measure",
                name    = "spreads",
                page    = RENDERED / "spreads.json",
                steps   = tuple(Findings.model_fields),
                tables  = Findings.destinations(),
                value   = lambda: findings().document
            ),
            Document.json(
                command = "compare",
                name    = "tides",
                page    = RENDERED / "tides.json",
                steps   = tuple(Tides.model_fields),
                tables  = Tides.destinations(),
                value   = lambda: tides().drawn(catalog())
            ),
            Document.json(
                command = "tune",
                name    = "tuning",
                page    = RENDERED / "tuning.json",
                steps   = tuple(Tuning.model_fields),
                tables  = Tuning.destinations(),
                value   = lambda: tuning().drawn
            ),
            Document.json(
                command = "compare",
                name    = "traces",
                page    = RENDERED / "traces.json",
                steps   = tuple(Comparison.model_fields),
                tables  = Comparison.destinations(),
                value   = lambda: comparison().traced
            ),
            Document.json(
                command = "compare",
                kept    = lambda: not portland().ranges.held,
                name    = "levels",
                page    = RENDERED / "levels.json",
                steps   = tuple(Comparison.model_fields),
                tables  = Comparison.destinations(),
                value   = lambda: comparison().leveled(portland())
            ),
            Document.json(
                command = "schedule",
                name    = "schedule",
                page    = RENDERED / "schedule.json",
                steps   = tuple(Schedule.model_fields),
                tables  = Schedule.destinations(),
                value   = lambda: schedule().document
            ),
            Document.json(
                command = "schedule",
                name    = "passes",
                page    = RENDERED / "passes.json",
                steps   = tracked,
                tables  = tuple(map(Schedule.destination, tracked)),
                value   = lambda: schedule().passes
            ),
            drawn(
                kept  = undrawn,
                name  = "products",
                page  = RENDERED / "products.json",
                value = lambda: Document.columned(products().document, "products")
            ),
            Document.json(
                name  = "studies",
                page  = RENDERED / "studies.json",
                value = lambda: bibliography.listed
            ),
            Document.json(
                name  = "subcommands",
                page  = RENDERED / "commands.json",
                value = lambda: Document.columned(
                    commands().model_dump(),
                    "subcommands"
                )
            ),
            Document.json(
                name  = "talks",
                page  = RENDERED / "talks.json",
                value = lambda: [talk.name for talk in Talk.named()]
            ),
            Document.json(
                name  = "title",
                page  = RENDERED / "title.json",
                value = lambda: identity.title.model_dump()
            ),
            Region(
                name     = "checks",
                page     = Path("docs/pages/reproduce/clone.md"),
                rendered = lambda: Doctor.read().table
            ),
            Region(
                name     = "commands",
                page     = Path("docs/pages/reproduce/commands.md"),
                rendered = lambda: commands().sections
            ),
            Region(
                name     = "credits",
                page     = holdings.overview,
                rendered = lambda: f"{licensing().credits}\n\n{licensing().offered}"
            ),
            *(
                Region(
                    name     = "offer",
                    page     = Path(page),
                    rendered = lambda: licensing().offered
                )
                for page in (
                    "docs/pages/data/swot.md", "docs/pages/methods/heights.md",
                    "docs/pages/reproduce/commands.md",
                    "docs/pages/reproduce/sandbox/index.md"
                )
            ),
            Region(
                name     = "licenses",
                page     = Path(".github/README.md"),
                rendered = lambda: licensing().attribution
            ),
            *identity.regions(),
            Region(
                name     = "kit-sources",
                page     = Path("docs/pages/identity/kit.md"),
                rendered = lambda: kit.sources
            ),
            Region(
                name     = "labels",
                page     = Path(".github/CONTRIBUTING.md"),
                rendered = lambda: Labels.read().table
            ),
            Noted(
                name     = "pins",
                page     = Path("docs/pages/reproduce/clone.md"),
                rendered = Pins.read(tree).table
            ),
            Region(
                kept     = undrawn,
                name     = "products",
                page     = Path("docs/pages/data/swot.md"),
                rendered = lambda: products().table
            ),
            Region(
                name     = "records",
                page     = records.page,
                rendered = lambda: records.sections
            ),
            Region(
                name     = "services",
                page     = records.page,
                rendered = lambda: holdings.services
            ),
            *holdings.regions(),
            *Region.each(
                Path("docs/pages/methods/schedule.md"),
                "schedule-",
                {
                    "looks" : lambda: schedule().tally(catalog()),
                    "sides" : lambda: schedule().sides(catalog())
                }
            ),
            *Region.each(
                Path("docs/pages/findings/coverage.md"),
                "paired-",
                {
                    "gapped"  : lambda: comparison().gapped(catalog(), schedule()),
                    "most"    : lambda: comparison().most(catalog()),
                    "reached" : lambda: comparison().reached(catalog(), schedule()),
                    "single"  : lambda: comparison().single(catalog())
                }
            ),
            Region(
                name     = "schedule-held",
                page     = Path("docs/pages/findings/coverage.md"),
                rendered = lambda: schedule().held
            ),
            *Region.each(
                Path("docs/pages/methods/comparison.md"),
                "comparison-",
                {"outlined": Comparison.outlined}
            ),
            Region(
                name     = "heights-corrections",
                page     = Path("docs/pages/methods/heights.md"),
                rendered = Correction.tabled
            ),
            Document.json(
                command = "compare",
                name    = "corrections",
                page    = RENDERED / "corrections.json",
                steps   = tuple(Comparison.model_fields),
                tables  = Comparison.destinations(),
                value   = lambda: corrections().document(catalog(), comparison())
            ),
            *Region.each(
                Path("docs/pages/findings/corrections.md"),
                "corrections-",
                {
                    "bar"      : lambda: corrections().bar(catalog(), comparison()),
                    "meanings" : lambda: corrections().meant(),
                    "table"    : lambda: corrections().table(catalog(), comparison())
                }
            ),
            *Region.each(
                Path("docs/pages/findings/summary.md"),
                "summary-",
                {
                    "anchors"   : lambda: summary().held,
                    "concluded" : lambda: summary().concluded,
                    "table"     : lambda: summary().table,
                    "targets"   : lambda: summary().counted
                }
            ),
            *Region.each(
                Path("docs/pages/findings/statistics.md"),
                "statistics-",
                {
                    "biased" : lambda: comparison().biased(catalog(), neighbors()),
                    "brook"  : lambda: comparison().brook(catalog(), neighbors()),
                    "opened" : lambda: comparison().opened(catalog(), neighbors()),
                    "published": lambda: comparison().published(catalog(), neighbors()),
                    "settled" : lambda: comparison().settled(catalog(), neighbors()),
                    "stepped" : lambda: comparison().stepped(catalog(), neighbors()),
                    "tabled"  : lambda: comparison().statistic_tables(catalog())
                }
            ),
            Region(
                name     = "offsets-portland",
                page     = Path("docs/pages/findings/offsets.md"),
                rendered = lambda: comparison().portland(catalog())
            ),
            *Region.each(
                Path("docs/pages/findings/jumps.md"),
                "jumps-",
                {
                    "dropped": lambda: comparison().dropped(catalog(), neighbors()),
                    "raised": lambda: findings().raised(comparison().labels(catalog())),

                    "sensors": lambda: findings().changed(
                        comparison().labels(catalog()),
                        True
                    ),

                    "switched": lambda: findings().switched(
                        comparison().labels(catalog())
                    ),

                    "switches": lambda: findings().changed(
                        comparison().labels(catalog()),
                        False
                    )
                }
            ),
            *Region.each(
                Path("docs/pages/findings/accuracy.md"),
                "accuracy-",
                {
                    "anchored" : lambda: accuracy().anchored(catalog()),
                    "spread"   : lambda: accuracy().spread
                }
            ),
            *Region.each(
                Path("docs/pages/findings/temperature.md"),
                "temperature-",
                {
                    "acoustic" : lambda: temperature().acoustic(catalog()),
                    "control"  : lambda: temperature().control(catalog()),
                    "direct"   : lambda: temperature().direct(catalog()),
                    "network"  : lambda: temperature().network(catalog())
                }
            ),
            *Region.each(
                Path("docs/pages/findings/tides.md"),
                "tides-",
                {
                    "checked"    : lambda: tides().checked(catalog()),
                    "contrasted" : lambda: tides().contrasted,
                    "matched"    : lambda: tides().matched(catalog()),
                    "missed"     : lambda: tides().missed,
                    "modeled"    : lambda: tides().differed(catalog()),
                    "short"      : lambda: tides().short(catalog()),
                    "unpaired"   : lambda: tides().unpaired
                }
            ),
            *Region.each(
                Path("docs/pages/data/stations.md"),
                "",
                {
                    "offsets" : lambda: catalog().offsets,
                    "vendors" : lambda: catalog().vendors
                }
            ),
            *tasks.regions(),
            *(
                *caption.regions(bibliography, licensing().seals)
                for caption in Caption.committed()
            )
        ]
        lineage = Document.json(
            name  = "lineage",
            page  = RENDERED / "lineage.json",
            value = lambda: Lineage.read(rendered).document
        )
        return cls(
            [
                *rendered,
                lineage,
                *Layout.tracked([*rendered, lineage]),
                *Footnotes.tracked(bibliography)
            ]
        )
