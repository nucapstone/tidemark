"""
Holds the exceptions the shipyard raises, where the machine it runs on
cannot serve yet and where GitHub already registers a runner's name.
"""


class Taken(Exception):
    """
    Raised where GitHub already registers a runner under the name a serve
    asks it to mint, as one a serve that was killed left.
    """


class Unready(Exception):
    """
    Raised where the shipyard refuses to serve or to turn its pre-push hook
    on, naming what the machine lacks and how to set it up, or where a serve
    runs from a checkout git no longer reads.
    """
