"""
Declares `GeoidGrid`, the GEOID18 model the National Geodetic Survey
publishes, as the PROJ project serves it in the GeoTIFF form PROJ reads.
`tidemark fetch geoid`, which the `data:fetch:geoid` task runs, downloads it
into `data/geoid/`.
"""

from functools import cached_property
from hashlib   import sha256
from pathlib   import Path

from tidemark.gauges.schemas     import Fetched
from tidemark.geodesy.exceptions import Unverified
from tidemark.storage.store      import Request, Source, Store


class GeoidGrid(Request):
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

    address: str = "https://cdn.proj.org/us_noaa_g2018u0.tif"
    """
    Where PROJ's CDN serves the grid.
    """

    digest: str = "fa9a407ac7ee3f5a3694008e4bcd09ce9cc250452f0c3b11700a4960340abce2"
    """
    The SHA-256 digest PROJ's catalog records for the grid's bytes.
    """

    @cached_property
    def directory(self) -> Path:
        """
        Places the grid under `data/geoid/`.

        Returns:
            That directory, whether or not a fetch has created it yet.
        """
        return Store().directory(Source.GEOID)

    @property
    def path(self) -> Path:
        """
        Names the grid's file after the last part of its address.

        Returns:
            The file under `data/geoid/`, whether or not a fetch has written
            it yet.
        """
        return self.directory / self.address.rsplit("/", 1)[-1]

    def fetch(self) -> str:
        """
        Downloads the grid into `data/geoid/` where that directory does not
        hold it yet under the same request.

        The download is checked against the digest in memory, then written
        beside the grid's file under a `.part` suffix and renamed over it.

        Returns:
            The line `tidemark fetch geoid` prints, naming the file and
            whether this fetch downloaded it.

        Raises:
            HTTPError  : When PROJ's CDN refuses the request, as
                         `Fetched.answered` sets out.
            Unverified : When the downloaded bytes differ from the digest,
                         before anything is written.
        """
        Store().prepare(self.directory, self)

        if self.path.is_file():
            return f"Kept GEOID18 in place at {self.path}"

        content = Fetched.answered(self.address).content

        if (found := sha256(content).hexdigest()) != self.digest:
            raise Unverified(
                f"{self.address} answered with bytes whose SHA-256 digest is "
                f"{found} rather than the {self.digest} PROJ's catalog records"
            )

        partial = self.path.with_suffix(".part")
        partial.write_bytes(content)
        partial.replace(self.path)

        return f"Fetched GEOID18 into {self.path}, {len(content):,} bytes"
