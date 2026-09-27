"""
Pins the annotation a `Finding` writes, which the runner reads to place the
finding on the file and the line it names.
"""

from pathlib import Path
from pytest  import mark, param

from tidemark.repo.schemas import Finding


@mark.parametrize(
    "finding, annotation",
    [
        param(
            Finding(file=Path("a.yml"), line=3, message="broken"),
            "::error file=a.yml,line=3::broken",
            id = "a-file-and-a-line"
        ),
        param(
            Finding(file=Path("a.yml"), message="broken"),
            "::error file=a.yml::broken",
            id = "a-file-alone"
        ),
        param(Finding(message="broken"), "::error::broken", id="no-file-or-line"),
        param(
            Finding(level="warning", message="passed on"),
            "::warning::passed on",
            id = "a-warning"
        )
    ]
)
def test_a_finding_writes_the_annotation_the_runner_places(
    annotation : str,
    finding    : Finding
):
    """
    Asserts the annotation names the level, then the file and the line where
    the finding has them, then the message.
    """
    assert finding.annotation == annotation
