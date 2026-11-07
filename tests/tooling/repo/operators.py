"""
Pins that the operator check names each operator of the station catalog no
data product's entry credits, and passes the catalog the package ships.
"""

from pytest import mark, param

from tidemark.site.citations.schemas import Bibliography
from tidemark.sources.gauges.catalog import Catalog
from tidemark.tooling.repo.operators import OperatorCheck


@mark.parametrize(
    ("dropped", "message"),
    [
        param((), None, id="every-operator-credited"),
        param(
            ("usgs1994", "gmri2026"),
            "operators the station catalog names that no entry credits: Brown "
            "University, Gulf of Maine Research Institute, and USGS",
            id = "three-uncredited"
        )
    ]
)
def test_the_operator_check_names_each_operator_no_entry_credits(
    catalog    : Catalog,
    dropped    : tuple[str, ...],
    message    : str | None,
    references : Bibliography
):
    """
    Asserts that the shipped catalog's operators are each credited by an
    entry `docs/references.bib` holds, and that taking entries away names
    every operator left uncredited, in one finding at the bibliography.
    """
    kept = {key: one for key, one in references.datasets.items() if key not in dropped}

    assert [
        (finding.message, finding.file)
        for finding in OperatorCheck(
            bibliography = references.model_copy(update={"datasets": kept}),
            catalog      = catalog
        ).scan()
    ] == ([(message, Bibliography.file)] if message else [])
