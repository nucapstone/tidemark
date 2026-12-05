"""
Defines the work a test hands a worker process of `pool`, each function
importable there by its module's name, as a function a test module defines
is not.
"""

from loguru import logger


def worked():
    """
    Logs one warning through loguru's own logger, from a module that neither
    imports `tidemark.site.identity.logs` nor receives a logger.
    """
    logger.warning("a line a worker logged")
