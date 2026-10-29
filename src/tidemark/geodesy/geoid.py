"""
Declares `GeoidGrid`, the GEOID18 model the National Geodetic Survey
publishes, as the PROJ project serves it in the GeoTIFF form PROJ reads.
`tidemark fetch geoid`, which the `data:fetch:geoid` task runs, seeds it
from the newest release carrying it or downloads it into `data/geoid/`, and
`GeoidGrid.to_navd88` reads it to turn a height on the NAD83(2011) ellipsoid
into one on NAVD 88.
"""

from functools import cached_property
from hashlib   import sha256
from numpy     import ndarray, zeros_like
from polars    import DataFrame, col
from pyproj    import Transformer
from typing    import ClassVar

from tidemark.geodesy.exceptions import Unverified
from tidemark.identity.terminal  import Item, Sheet
from tidemark.services.schemas   import Fetched
from tidemark.storage.releases   import Credit, Pack
from tidemark.storage.store      import Download, Source, Store


class GeoidGrid(Download):
    """
    The address of the GEOID18 grid for the conterminous United States and
    the SHA-256 digest of its bytes, which `Store.prepare` records as the
    `manifest.json` of `data/geoid/`.

    NGS publishes GEOID18 at https://geodesy.noaa.gov/GEOID/GEOID18/ as the
    geoid height above the NAD83(2011) ellipsoid that turns a height on that
    ellipsoid into one on NAVD 88. PROJ's catalog at https://cdn.proj.org/
    lists `us_noaa_g2018u0.tif` as that model converted to GeoTIFF, naming
    NOAA as its source, NAD83(2011) (EPSG:6319) as the frame it reads, NAVD
    88 height (EPSG:5703) as the height it reaches, and the digest below.
    """

    # NGS gives GEOID18 as intended for NAD 83(2011) epoch 2010.00.
    EPOCH: ClassVar[float] = 2010.0

    credit: ClassVar[Credit] = Credit(
        cited = ("ngs2019",),
        cut   = (
            "This tar holds the GEOID18 grid for the conterminous United States, "
            "`us_noaa_g2018u0.tif`, unmodified, as `tidemark fetch geoid` downloaded "
            "it from PROJ's CDN and checked it against the SHA-256 digest PROJ's "
            "catalog records."
        ),
        producer = (
            "GEOID18 is produced by NOAA's National Geodetic Survey (NGS), which "
            "publishes it at <https://geodesy.noaa.gov/GEOID/GEOID18/>, and the PROJ "
            "project serves it converted to GeoTIFF."
        ),
        quoted = ("License: Public Domain",),
        source = "GEOID18 at PROJ's CDN",
        terms  = "https://cdn.proj.org/us_noaa_README.txt"
    )
    """
    The license PROJ's README for the grids converted from NOAA's names for
    GEOID18, beside NGS as the producer.
    """

    holds                = "GEOID18"
    pack: ClassVar[Pack] = Pack.GEOID
    source               = Source.GEOID

    address: str = "https://cdn.proj.org/us_noaa_g2018u0.tif"
    """
    Where PROJ's CDN serves the grid.
    """

    digest: str = "fa9a407ac7ee3f5a3694008e4bcd09ce9cc250452f0c3b11700a4960340abce2"
    """
    The SHA-256 digest PROJ's catalog records for the grid's bytes.
    """

    @property
    def ledger(self) -> Sheet:
        """
        Lists the grid as the one row of the ledger `tidemark fetch geoid`
        closes on, naming its file beside the bytes it holds.
        """
        return Sheet.counts(
            [
                Item(
                    count = self.path.stat().st_size,
                    label = self.path.name,
                    link  = self.path,
                    rest = ("byte", "matches the SHA-256 digest PROJ's catalog records")
                )
            ]
        )

    @cached_property
    def lookup(self) -> Transformer:
        """
        Builds the PROJ pipeline reading the grid at a position, through
        PROJ's `vgridshift`, which adds the grid's value at each position to
        the height it is given.

        Returns:
            The transformer taking a longitude and a latitude in degrees and
            a height of zero to the geoid height there in meters.

        Raises:
            FileNotFoundError: When `data/geoid/` does not hold the grid,
                               naming the task that fetches it.
        """
        return Transformer.from_pipeline(
            f"+proj=pipeline "
            f"+step +proj=unitconvert +xy_in=deg +xy_out=rad "
            f"+step +proj=vgridshift +grids={self.held()} +multiplier=1"
        )

    def fetch(self, *, refresh: bool = False) -> bool:
        """
        Downloads the grid into `data/geoid/` where that directory does not
        hold it yet under the same request, as `kept` reads it, or under
        `refresh` in any case.

        The download is checked against the digest in memory, then written
        beside the grid's file under a `.part` suffix and renamed over it.

        Args:
            refresh: Whether to download the grid again, replacing the one
                     the directory holds.

        Returns:
            Whether this fetch downloaded the grid, rather than keeping the
            one the directory held.

        Raises:
            HTTPError  : When PROJ's CDN refuses the request, as
                         `Fetched.answered` sets out.
            Unverified : When the downloaded bytes differ from the digest,
                         before anything is written.
        """
        if not refresh and self.kept:
            return False

        content = Fetched.answered(self.address).content

        if (found := sha256(content).hexdigest()) != self.digest:
            raise Unverified(
                f"{self.address} answered with bytes whose SHA-256 digest is "
                f"{found} rather than the {self.digest} PROJ's catalog records"
            )

        Store().prepare(self.directory, self)
        self.write(content)

        return True

    def heights(self, latitude: ndarray, longitude: ndarray) -> ndarray:
        """
        Reads the geoid height at each position from the grid, interpolated
        between the grid's nodes as `vgridshift` does.

        Args:
            latitude  : Degrees north of each position.
            longitude : Degrees east of each position.

        Returns:
            The height of the geoid above the NAD83(2011) ellipsoid at each
            position in meters, negative along the Maine coast, where the
            geoid sits below the ellipsoid.

        Raises:
            ProjError: When a position falls outside the grid, which covers
                       the conterminous United States.
        """
        _, _, geoid = self.lookup.transform(
            longitude,
            latitude,
            zeros_like(longitude),
            errcheck = True
        )

        return geoid

    def to_navd88(self, frame: DataFrame) -> DataFrame:
        """
        Adds each row's geoid height and the height on NAVD 88 it gives,
        subtracting the geoid height from the height on the ellipsoid as NGS
        defines the orthometric height, `H = h - N`.

        A row is one SWOT sample, read before a pass's samples reduce
        to one height at a gauge, since the geoid height changes across
        a gauge's reach, between Portland, 8418150, and a point to its
        southeast, by 0.09 m at the 5,000 meters `radius_m` reads by default
        and by 0.31 m at the 50,000 meters of `reach_m`. The height is the
        one at the instant it was measured rather than at `EPOCH`, since
        `MidasTable.to_reference` moves each pass's height to that epoch
        afterward and every step adds, so the order of the two leaves the
        height on NAVD 88 the same.

        Args:
            frame: One row for each height, with the `longitude` and
                   `latitude` of the position it was measured at in degrees
                   and its `height_nad83` in meters above the NAD83(2011)
                   ellipsoid at that instant.

        Returns:
            The frame beside `geoid_height`, the geoid height at each
            position in meters, and `height_navd88`, the height in meters on
            NAVD 88 at the instant it was measured.
        """
        return frame.with_columns(
            geoid_height = self.heights(
                latitude  = frame["latitude"].to_numpy(),
                longitude = frame["longitude"].to_numpy()
            )
        ).with_columns(height_navd88=col("height_nad83") - col("geoid_height"))
