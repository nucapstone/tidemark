"""
Holds the exception a request raises where a `Tape` replaying answers holds
none for it, `Unrecorded`.
"""


class Unrecorded(Exception):
    """
    Raised where a request asks a `Tape` replaying its answers for an
    address it recorded no answer for, naming that address.
    """
