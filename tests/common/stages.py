"""
Defines a small set of analysis steps the pipeline's tests run in place of
the real ones. The set covers the kinds of step the gauge module does not
carry yet, meaning a step standing for a fetch with its caching turned off,
a step supplying the path a table is saved to, and a step returning a table
that is checked against a pandera schema, kept as a Parquet file, and saved
to that path.
"""

import pandas         as pd
import pandera.pandas as pa

from hamilton.function_modifiers import cache, check_output, save_to, source

from tidemark.pipeline.config import PipelineConfig
from tidemark.storage.cache   import Source, Store

schema = pa.DataFrameSchema(
    {
        "height_m" : pa.Column(float, pa.Check.in_range(-10.0, 10.0)),
        "station"  : pa.Column(str)
    }
)


@cache(behavior="disable")
def granules(config: PipelineConfig) -> list[str]:
    """
    Returns one granule name per pass, standing in for a fetch whose files
    sit under `data/`.
    """
    return [f"{config.collection_short_name}_{index:03d}" for index in range(2)]


def collected(config: PipelineConfig, granules: list[str]) -> list[str]:
    """
    Returns each granule under its collection, standing in for a step that
    reads a setting beside an earlier step's result.
    """
    return [f"{config.collection_short_name}/{granule}" for granule in granules]


def samples_path(config: PipelineConfig) -> str:
    """
    Returns the path the samples table is saved to, creating its
    collection's directory under `data/` if that directory does not exist
    yet.
    """
    directory = Store().directory(Source.SWOT) / config.collection_short_name
    directory.mkdir(exist_ok=True, parents=True)

    return str(directory / "samples.parquet")


@cache(format="parquet", target_="samples")
@save_to.parquet(path=source("samples_path"), output_name_="saved_samples")
@check_output(importance="fail", schema=schema)
def samples(granules: list[str]) -> pd.DataFrame:
    """
    Returns one row per granule, standing in for the table of SWOT samples
    inside the search box that each later analysis step filters.
    """
    return pd.DataFrame(
        {
            "height_m" : [float(index) for index in range(len(granules))],
            "station"  : granules
        }
    )
