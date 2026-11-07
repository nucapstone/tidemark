"""
Holds `OperatorCheck`, which holds every operator the station catalog names
to an entry in `docs/references.bib` crediting the data it publishes, as
`repo:audit` runs it.
"""

from collections.abc import Iterator
from functools       import partial
from pydantic        import Field

from tidemark.site.citations.schemas import Bibliography
from tidemark.sources.gauges.catalog import Catalog
from tidemark.tooling.repo.checks    import Check
from tidemark.tooling.repo.schemas   import Finding


class OperatorCheck(Check):
    """
    Every operator the station catalog's `operator` column names is a
    producer of a data product's entry in `docs/references.bib`, or that
    entry's short name, so a gauge of a new operator reaches the site's maps
    and tables only once an entry credits its data.
    """

    bibliography: Bibliography = Field(
        default_factory = partial(Bibliography.read, Bibliography.file)
    )
    """
    The entries an operator is looked up among, read from the checkout in
    the working directory.
    """

    catalog: Catalog = Field(default_factory=Catalog.shipped)
    """
    The station table whose operators the check reads.
    """

    def scan(self) -> Iterator[Finding]:
        """
        Names each operator no entry credits, in one finding placed at
        `docs/references.bib`.
        """
        yield from self.listed(
            {
                operator
                for operator in self.catalog.stations["operator"]
                if not self.bibliography.covers(operator)
            },
            "operators the station catalog names that no entry credits",
            file = Bibliography.file
        )
