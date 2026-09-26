"""
Holds the records a SWOT fetch reads and sends, covering one granule as
the NASA Earthdata listing describes it, the listing a search returns,
and the request a fetch records in the directory it fills. `tidemark fetch
swot`, which the `data:swot` task runs, lists the passes through `Listing`,
downloads the ones not yet present through `Subset`, and writes the table of
their samples beside them.
"""

from collections.abc import Callable, Iterator, Sequence
from datetime        import datetime
from earthaccess     import search_data
from harmony         import BBox, Client, Collection, Request as HarmonyRequest
from itertools       import batched, chain
from os              import environ
from pathlib         import Path
from polars          import DataFrame, String, col, concat, lit
from pydantic        import AliasPath, BaseModel, BeforeValidator, Field, RootModel
from tempfile        import TemporaryDirectory
from typing          import Annotated, Self
from unittest.mock   import patch
from xarray          import open_dataset

from tidemark.pipeline.config import Box, Days, Identifier, Names, PipelineConfig, Quality, Span
from tidemark.storage.cache   import Request, Source, Store
from tidemark.swot.frames     import Held, SampleFrame, SampleSchema


def identified(kind: str) -> Callable[[list[dict[str, str]]], str]:
    """
    Builds the reader that picks the identifier of `kind` out of the
    `Identifiers` list a granule's UMM record carries, where the CRID and
    the name of the file NASA archives each sit under a type of their own,
    and that reads `None` where the list carries no identifier of `kind`,
    which the field it fills then refuses.
    """
    return lambda entries: next(
        (entry["Identifier"] for entry in entries if entry["IdentifierType"] == kind),
        None
    )


class Granule(BaseModel, extra="ignore", frozen=True, use_attribute_docstrings=True):
    """
    One pass as the listing NASA Earthdata returns describes it, read from
    the UMM record `earthaccess.search_data` hands back for each granule.
    """

    crid: Annotated[str, BeforeValidator(identified("CRID"))] = Field(
        validation_alias = AliasPath("umm", "DataGranule", "Identifiers")
    )
    """
    The composite release identifier naming the processing software and
    inputs that produced the pass.
    """

    cycle_number: int = Field(
        validation_alias = AliasPath(
            "umm",
            "SpatialExtent",
            "HorizontalSpatialDomain",
            "Track",
            "Cycle"
        )
    )
    """
    The repeat cycle the pass belongs to.
    """

    end: datetime = Field(
        validation_alias = AliasPath(
            "umm",
            "TemporalExtent",
            "RangeDateTime",
            "EndingDateTime"
        )
    )
    """
    The last instant the pass covers, in UTC.
    """

    file: Annotated[str, BeforeValidator(identified("ProducerGranuleId"))] = Field(
        validation_alias = AliasPath("umm", "DataGranule", "Identifiers")
    )
    """
    The name NASA archives the pass's file under, which the downloaded subset
    of that file takes as well.
    """

    identifier: str = Field(validation_alias=AliasPath("meta", "concept-id"))
    """
    The id Earthdata files the granule under, which a Harmony request names
    the granule by.
    """

    pass_number: int = Field(
        validation_alias = AliasPath(
            "umm",
            "SpatialExtent",
            "HorizontalSpatialDomain",
            "Track",
            "Passes",
            0,
            "Pass"
        )
    )
    """
    The pass within its repeat cycle.
    """

    start: datetime = Field(
        validation_alias = AliasPath(
            "umm",
            "TemporalExtent",
            "RangeDateTime",
            "BeginningDateTime"
        )
    )
    """
    The first instant the pass covers, in UTC.
    """

    @property
    def stem(self) -> str:
        """
        Drops the extension from `file`, leaving the part of the name that
        Harmony keeps in the name of the subset it returns.
        """
        return Path(self.file).stem


class Listing(RootModel[list[Granule]]):
    """
    Every pass a search lists over the box and the span of a `Subset`, in
    the order Earthdata returns them.
    """

    def __iter__(self) -> Iterator[Granule]:
        """
        Yields each listed pass in the order Earthdata returned them.
        """
        return iter(self.root)

    def __len__(self) -> int:
        """
        Counts the listed passes.
        """
        return len(self.root)

    @classmethod
    def searched(cls, subset: Subset) -> Self:
        """
        Lists every granule of the collection `subset` names whose footprint
        overlaps its box on any day of its span.

        Returns:
            The listing, one `Granule` per pass.
        """
        return cls.model_validate(search_data(**subset.search))


class Subset(Request):
    """
    The request a SWOT fetch sends, recorded as the `manifest.json` of the
    directory it fills, which holds one subset per pass beside the table of
    their samples.

    Each subset is the part of one granule inside the box, cut by the
    L2 Cloud Subsetter that Harmony runs at PO.DAAC and holding only the
    variables the samples table reads, where the subsetter keeps a granule's
    coordinates whatever the variables named.
    """

    bounding_box: Box
    """
    The box every pass has to overlap and every subset is cut to.
    """

    short_name: Identifier
    """
    The Earthdata name of the collection every pass is taken from.
    """

    span: Days
    """
    The first and the last day a pass may cover.
    """

    variables: Names
    """
    The product variables each subset keeps, which are the ones the samples
    table reads.
    """

    version: Identifier
    """
    The version of the collection Earthdata publishes.
    """

    @property
    def directory(self) -> Path:
        """
        Places the fetch under the SWOT directory in `data/`, beneath the
        collection's own directory and named for the span.

        Returns:
            That directory, whether or not a fetch has created it yet.
        """
        return Store().directory(Source.SWOT) / self.short_name / self.span.name

    @property
    def passes(self) -> list[Path]:
        """
        Lists every subset the directory holds.

        Returns:
            The subsets in the order of their names, which runs by cycle and
            then by pass.
        """
        return sorted(self.directory.glob("*.nc"))

    @property
    def search(self) -> dict[str, object]:
        """
        Gathers the arguments a search sends.

        Returns:
            Each argument under the keyword `earthaccess.search_data` reads
            it by.
        """
        return {
            "bounding_box" : self.bounding_box,
            "short_name"   : self.short_name,
            "temporal"     : self.span,
            "version"      : self.version
        }

    @property
    def table(self) -> Path:
        """
        Locates the samples table beside the subsets it is read from.

        Returns:
            `samples.parquet` in the fetch's directory.
        """
        return self.directory / "samples.parquet"

    def absent(self, listing: Listing) -> list[Granule]:
        """
        Separates out the passes of `listing` the fetch's directory does not
        hold yet.

        Returns:
            Each listed pass whose file is missing, which is what a fetch
            still has to download.
        """
        return [
            granule
            for granule in listing
            if not (self.directory / granule.file).is_file()
        ]

    def download(self, client: Client, granules: Sequence[Granule]):
        """
        Downloads the subset of each of `granules` into the fetch's
        directory, under the name NASA archives that granule's file by.

        Each subset is written to a temporary directory first and moved
        into place once it is whole, because `harmony-py` writes a download
        straight to its final name, so a download stopped partway would
        otherwise leave a truncated file a later fetch takes as present.

        Args:
            client   : The Harmony client, holding a NASA Earthdata token.
            granules : The passes to download, none of them present yet.
        """
        named = {granule.stem: granule.file for granule in granules}

        # A request names its granules in its query string, so each one names
        # no more than 100, which keeps the address well inside what a server
        # accepts.
        jobs = client.submit_batch(
            [self.requested(group) for group in batched(granules, 100)]
        )

        # `harmony-py` prints each path it writes unless `VERBOSE` is off.
        with (
            TemporaryDirectory(dir=self.directory) as partial,
            patch.dict(environ, VERBOSE="FALSE")
        ):
            for future in chain.from_iterable(
                client.download_batch(jobs, directory=partial).values()
            ):
                path = Path(future.result())
                stem = next(stem for stem in named if stem in path.name)
                path.move(self.directory / named[stem])

    @classmethod
    def over(cls, config: PipelineConfig, span: Span) -> Self:
        """
        Builds the request for `span` from the collection and the box
        `config` names, keeping every variable `SampleSchema` reads.

        Returns:
            The request, which checks that `span` ends on or after the day it
            starts.
        """
        return cls(
            **config.search,
            span      = span,
            variables = SampleSchema.held(Held.VARIABLE)
        )

    def prepare(self):
        """
        Readies the fetch's directory for this request, emptying it first
        where its `manifest.json` records another.
        """
        Store().prepare(self.directory, self)

    def read(self, path: Path) -> DataFrame:
        """
        Reads the samples inside the box out of one subset, one row per
        sample, with each column named as the product names what it holds.

        The subsetter keeps every line of the swath that reaches into the
        box, so the samples on those lines beyond it are left out here,
        as are the positions the product filled with nothing. The product
        writes longitude from 0 to 360 degrees, which is read as -180 to 180
        so it compares against the box.

        Args:
            path: A subset `download` wrote.

        Returns:
            The samples in the columns `SampleSchema` declares, beside the
            pass's cycle, pass, and CRID and the ellipsoid its heights are
            measured above, each read from the file's own global attributes.
        """
        with open_dataset(path, engine="h5netcdf") as granule:
            stacked = granule[self.variables].stack(
                create_index = False,
                sample       = ("num_lines", "num_pixels")
            )
            samples = DataFrame(
                {
                    name: stacked[name].values
                    for name in [*SampleSchema.held(Held.COORDINATE), *self.variables]
                },
                nan_to_null = True
            )
            flags = {
                name: granule[name].attrs
                for name in self.variables
                if "flag_values" in granule[name].attrs
            }
            attributes = [
                lit(granule.attrs[name]).alias(name)
                for name in SampleSchema.held(Held.ATTRIBUTE)
            ]

        return samples.with_columns(
            *attributes,
            *(
                Quality.banded(flag).alias(band)
                for band, flag in SampleSchema.bands().items()
            ),
            *(
                col(name).replace_strict(
                    attrs["flag_values"],
                    attrs["flag_meanings"].split(),
                    return_dtype = String
                )
                for name, attrs in flags.items()
            ),
            longitude = (col("longitude") + 180) % 360 - 180,
            time      = col("time").dt.replace_time_zone("UTC")
        ).filter(self.bounding_box.inside).select(SampleSchema.columns())

    def requested(self, granules: Sequence[Granule]) -> HarmonyRequest:
        """
        Builds the Harmony request that cuts each of `granules` to the box
        and to the variables.

        Returns:
            The request, naming each granule by its Earthdata id.
        """
        return HarmonyRequest(
            collection = Collection(id=self.short_name),
            granule_id = [granule.identifier for granule in granules],
            spatial    = BBox(*self.bounding_box),
            variables  = self.variables
        )

    def write(self) -> SampleFrame:
        """
        Reads every subset the directory holds into one table and writes it
        to `table`.

        Returns:
            One row per sample inside the box across every pass, checked
            against `SampleSchema`.
        """
        samples = SampleSchema.validate(concat(map(self.read, self.passes)))
        samples.write_parquet(self.table)

        return samples
