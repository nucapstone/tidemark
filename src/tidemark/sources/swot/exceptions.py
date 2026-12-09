"""
Holds the exceptions a SWOT fetch raises, `Unserved` for a pass PO.DAAC's
OPeNDAP service does not serve, `Truncated` for an answer a THREDDS server's
DAP2 service cuts short, and `Unattributed` for a part kept without a global
attribute the samples table reads.
"""


class Truncated(Exception):
    """
    Raised where a THREDDS server's DAP2 service answers a `.dods`
    request with a body ending before the data its DDS names, which
    `Thredds.refused` reads as a refusal a later attempt may pass.
    """


class Unattributed(Exception):
    """
    Raised where a part a fetch kept carries no global attribute the samples
    table reads from it, as a part kept before the fetch kept that attribute
    does, which `Parts.read` names beside the part's age and the fetch that
    keeps it again.
    """


class Unserved(Exception):
    """
    Raised where PO.DAAC's OPeNDAP service answers a request for a pass with
    a 404, or serves none of the passes on a track, which sends the passes
    it does not serve to the whole download.
    """
