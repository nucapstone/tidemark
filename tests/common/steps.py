"""
Defines a small set of analysis steps the pipeline's tests run in place of
the real ones. The set covers the kinds of step the gauge module does not
carry yet, meaning a step standing for a fetch with its caching turned off,
a step supplying the path a table is saved to, a step returning a table that
is checked against a pandera schema, kept as a Parquet file, and saved to
that path, and a step returning a record checked against a Pydantic model.
"""

from hamilton.function_modifiers import cache, save_to, source
from hamilton.plugins            import h_pydantic
from pandera.polars              import DataFrameModel, Field, dataframe_check
from pandera.typing.polars       import DataFrame
from polars   import DataFrame as Frame, len as len_
from pydantic import BaseModel, NonNegativeInt

from tidemark.pipeline.config import PipelineConfig
from tidemark.pipeline.graph  import checked
from tidemark.storage.store   import Source, Store

# The height a sample may carry in meters, wide enough to hold every tide the
# Gulf of Maine runs and narrow enough that a datum error falls outside it.
HEIGHT = (-10.0, 10.0)
# The module name a test passes to `Graph.over` to import these steps from.
MODULE = __name__


class Coverage(BaseModel, extra="forbid", use_attribute_docstrings=True):
    """
    What one run covered, standing in for the record a real step returns
    beside the table it wrote.
    """

    collection: str
    """
    The Earthdata collection every granule was taken from.
    """

    granules: NonNegativeInt
    """
    How many granules the run read, which no run can end below zero.
    """


class StepSchema(DataFrameModel):
    """
    The columns every frame these steps derive carries, which the per-step
    schemas below subclass so a column shared by two steps is declared once.
    """

    station: str = Field(
        description = "The gauge the row belongs to, by the key every step reads"
    )

    class Config:
        """
        Sets the options each schema applies to the frame as a whole,
        refusing a column no schema declared and a column whose type differs
        from the one its field declares.
        """

        strict = True


class HeightSchema(StepSchema):
    """
    The samples table, one row per SWOT sample within reach of a gauge,
    which stands in for the table each later analysis step filters.
    """

    height_m: float = Field(
        description = (
            "The water surface height in meters above the WGS 84 ellipsoid, which "
            "is the surface the SWOT product reports its own heights against"
        ),
        in_range = HEIGHT
    )

    @dataframe_check
    def the_table_holds_at_least_one_sample(cls, samples: DataFrame) -> bool:
        """
        Checks that the table holds a row, since a search matching nothing
        produces an empty frame that every later step would carry as
        silently as a full one.
        """
        return samples.lazyframe.select(len_() > 0)


HeightFrame = DataFrame[HeightSchema]


@cache(behavior="disable")
def granules(config: PipelineConfig) -> list[str]:
    """
    Lists one granule name per pass, standing in for a fetch whose files sit
    under `data/`.
    """
    return [f"{config.collection_short_name}_{index:03d}" for index in range(2)]


def collected(config: PipelineConfig, granules: list[str]) -> list[str]:
    """
    Prefixes each granule with its collection, standing in for a step that
    reads a setting beside an earlier step's result.
    """
    return [f"{config.collection_short_name}/{granule}" for granule in granules]


# The installed decorator takes an `importance` and a `target` alone, whatever
# its docstring says about a model argument, so the model is the return annotation.
@h_pydantic.check_output(importance="fail")
def coverage(collected: list[str], config: PipelineConfig) -> Coverage:
    """
    Captures what the run covered, standing in for a step whose result is a
    record rather than a table.
    """
    return Coverage(collection=config.collection_short_name, granules=len(collected))


def samples_path(config: PipelineConfig) -> str:
    """
    Supplies the path the samples table is saved to, creating its
    collection's directory under `data/` if that directory does not exist
    yet.
    """
    directory = Store().directory(Source.SWOT) / config.collection_short_name
    directory.mkdir(exist_ok=True, parents=True)

    return str(directory / "samples.parquet")


@cache(format="parquet", target_="samples")
@save_to.parquet(file=source("samples_path"), output_name_="saved_samples")
# `h_pandera.check_output` reads the schema off the return annotation, as the
# record check above reads its model, but it tests against
# `pandera.DataFrameModel`, which resolves to the deprecated class rather than
# the `pandera.polars` one this schema is built on, so `checked` reads it here.
@checked
def samples(granules: list[str]) -> HeightFrame:
    """
    Builds one row per granule, standing in for the table of SWOT samples
    within reach of a gauge that each later analysis step filters.
    """
    return Frame(
        {
            "height_m" : [float(index) for index in range(len(granules))],
            "station"  : granules
        }
    )
