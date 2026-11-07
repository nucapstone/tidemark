"""
Holds the exception a geoid fetch raises for a download whose bytes differ
from the ones PROJ's catalog records.
"""


class Unverified(Exception):
    """
    Raised where the SHA-256 digest of a downloaded grid differs from the
    one PROJ's catalog of grids records for it, before the download replaces
    any file under `data/geoid/`.
    """
