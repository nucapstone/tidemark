"""
Holds the exception the release a fetch seeds from and the tars it carries
raise, `Unseeded` for a seed that reads nothing from the release.
"""


class Unseeded(Exception):
    """
    Raised where a fetch seeds nothing from the newest release, since `gh`
    could not read the release, the release carries no tar for the source,
    or the tar downloaded differs from the digest GitHub lists for it,
    carrying the reason.
    """
