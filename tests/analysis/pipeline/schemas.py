"""
Pins the records the graph reports about its steps, meaning the file a
cached result resolves to, and what the site's drawing shows for a step,
covering what it returns, the steps it reads, and its one-line summary.
"""

from common.steps          import MODULE
from hamilton.htypes       import Parallelizable
from pandera.typing.polars import DataFrame as Checked
from pathlib               import Path
from polars                import DataFrame
from pytest                import mark, param
from types                 import SimpleNamespace

from tidemark.analysis.pipeline.graph   import Graph
from tidemark.analysis.pipeline.schemas import CachedStep, DeclaredStep
from tidemark.sources.gauges.frames     import StationSchema


@mark.parametrize(
    "alongside, expected",
    [
        param([], "version", id="the-plain-file-alone"),
        param(["version.parquet"], "version.parquet", id="beside-a-saved-file")
    ]
)
def test_a_kept_result_prefers_the_file_a_saver_wrote(
    alongside : list[str],
    expected  : str,
    tmp_path  : Path
):
    """
    Asserts that a fingerprint carrying a file under a saver's suffix, which
    is what Hamilton writes for a step with a cache `format`, resolves to
    that file, since it holds the value while the plain file holds only
    its loader.

    Asserts as well that a fingerprint carrying the plain file alone
    resolves to it, which is where a step with no cache `format` keeps its
    pickled value.
    """
    for name in ["version", *alongside]:
        (tmp_path / name).touch()

    assert CachedStep(
        data_version = "version",
        directory    = tmp_path,
        node_name    = "samples",
        recomputed   = False
    ).path.name == expected


@mark.parametrize(
    ("docstring", "expected"),
    [
        param(
            "Returns a frame per pass, i.e. one per granule.",
            "Returns a frame per pass, i.e. one per granule",
            id = "an abbreviation inside the summary"
        ),
        param(
            "Returns the rows.\n\nAnd a second paragraph nobody asked for.",
            "Returns the rows",
            id = "a second paragraph"
        ),
        param(
            "Returns one thing.\nWrapped onto a second line.",
            "Returns one thing. Wrapped onto a second line",
            id = "a summary the formatter wrapped"
        ),
        param(None, "", id="a step no author wrote a docstring for")
    ]
)
def test_a_summary_is_cut_at_the_paragraph_rather_than_the_full_stop(
    docstring : str | None,
    expected  : str
):
    """
    Asserts the summary is cut at the blank line the formatter leaves rather
    than at the first full stop, which an abbreviation inside the sentence
    would otherwise cut it at.

    Args:
        docstring : The docstring Hamilton holds for the step.
        expected  : The line the drawing shows for it.
    """
    assert DeclaredStep.summarized(docstring) == expected


@mark.usefixtures("data")
def test_a_step_is_named_by_what_it_returns():
    """
    Asserts a step annotated as a frame is a table and a step returning
    anything else is an object, each read from the annotation alone.

    Whether a step reads any other step is left to `reads`, so a step
    computing a path from the settings is not named for where it sits.
    """
    named = {step.name: step.kind for step in Graph.over(None, MODULE).shape}

    assert named["samples"] == "table"
    assert named["granules"] == "object"
    assert named["samples_path"] == "object"


@mark.usefixtures("data")
def test_a_step_reading_a_setting_beside_a_result_names_only_the_result():
    """
    Asserts that a step whose parameters name the settings and an earlier
    step reads only that step, since the settings arrive as an input rather
    than as a step a reader can ask for.
    """
    named = {step.name: step.reads for step in Graph.over(None, MODULE).shape}

    assert named["collected"] == ("granules",)


@mark.parametrize(
    "annotation, kind",
    [
        param(DataFrame, "table", id="a-frame"),
        param(Checked[StationSchema], "table", id="a-frame-annotated-with-its-schema"),
        param(Parallelizable[DataFrame], "table", id="a-frame-per-item"),
        param(
            Parallelizable[Checked[StationSchema]],
            "table",
            id = "a-checked-frame-per-item"
        ),
        param(DataFrame | None, "object", id="optional-frame"),
        param(list[str], "object", id="a-list"),
        param(str, "object", id="a-path-as-text")
    ]
)
def test_a_step_is_read_as_a_table_through_every_wrapper_a_frame_takes(
    annotation : object,
    kind       : str
):
    """
    Asserts that `returned` reads a step as returning a table wherever its
    annotation holds a frame, including a frame a pandera schema annotates
    and one computed once per item, and as returning an object for anything
    else, including a frame that may be `None`.
    """
    assert DeclaredStep.returned(SimpleNamespace(type=annotation)) == kind
