"""
Holds the typed records the figures read, meaning `Coastline`, the shore the
site draws its maps on, which the network map draws its land from.
"""

from pathlib  import Path
from pydantic import RootModel
from typing   import Self

from tidemark.storage.store import Store


class Coastline(RootModel[list[list[tuple[float, float]]]], frozen=True):
    """
    The land around the Gulf of Maine as the site draws it, one ring of
    longitude and latitude pairs for the mainland and one for each island,
    as the file `destination` names holds it for every map the site draws.
    """

    @classmethod
    def destination(cls) -> Path:
        """
        Locates the file under the repository root the site draws its maps
        from.
        """
        return Store.repository() / "docs/.vitepress/lib/data/coastline.json"

    @classmethod
    def shipped(cls) -> Self:
        """
        Reads the coastline the site draws its maps on.
        """
        return cls.model_validate_json(cls.destination().read_bytes())
