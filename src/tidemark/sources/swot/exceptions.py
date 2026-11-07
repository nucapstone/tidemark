"""
Holds the exceptions a SWOT fetch raises, `Unserved` for a pass PO.DAAC's
OPeNDAP service does not serve and `Truncated` for an answer AVISO's DAP2
service cuts short.
"""


class Truncated(Exception):
    """
    Raised where AVISO's DAP2 service answers a `.dods` request with a body
    ending before the data its DDS names, which `AvisoPass.refused` reads as
    a refusal a later attempt may pass.
    """


class Unserved(Exception):
    """
    Raised where PO.DAAC's OPeNDAP service answers a request for a pass with
    a 404, or serves none of the passes on a track, which sends the passes
    it does not serve to the whole download.
    """
