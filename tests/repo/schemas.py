"""
Pins the annotation a `Finding` writes, which the runner reads to place
the finding on the file and the line it names, and the label names the
`Registry` declares and admits.
"""

from pathlib import Path
from pytest  import mark, param, raises

from tidemark.repo.schemas import Finding, Registry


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


def test_the_registry_admits_a_label_it_declares_and_refuses_another():
    """
    Pins that a label the registry names passes through as written, read the
    way `gh` names it, and that one it does not name raises.
    """
    assert Registry.admits("⛵ tooling") == "⛵ tooling"

    with raises(ValueError, match="labels.toml"):
        Registry.admits("⛵ tools")


def test_the_registry_names_every_label_it_declares():
    """
    Pins that the names read from `.github/labels.toml` are the names each
    row carries.
    """
    registry = Registry.read()

    assert registry.names == {label.name for label in registry.labels}
