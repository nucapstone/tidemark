"""
Holds the exception `shipyard:serve` raises where the machine it runs on
cannot take a job yet.
"""


class Unready(Exception):
    """
    Raised where the shipyard refuses to mint a runner, naming what the
    machine or the repository lacks and how to set it up.
    """
