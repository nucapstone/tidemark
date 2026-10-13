"""
Holds the exception a SWOT fetch raises for a pass PO.DAAC's OPeNDAP service
does not serve.
"""


class Unserved(Exception):
    """
    Raised where PO.DAAC's OPeNDAP service answers a request for a pass with
    a 404, or serves none of the passes on a track, which sends the passes
    it does not serve to the whole download.
    """
