"""
Holds the exception the shipyard's tasks raise where the machine they run on
cannot serve yet.
"""


class Unready(Exception):
    """
    Raised where the shipyard refuses to serve or to install its login
    service, naming what the machine lacks and how to set it up.
    """
