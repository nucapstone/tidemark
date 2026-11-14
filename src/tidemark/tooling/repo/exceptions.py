"""
Holds `Stopped`, the exception a step of `Update` in
`tidemark.tooling.repo.updates` raises to stop the run, carrying the step
the report names.
"""

from tidemark.tooling.repo.updates import Stop


class Stopped(Exception):
    """
    Raised where a step of an update stops it, carrying the `Stop` its
    report names.
    """

    def __init__(self, stop: Stop):
        """
        Holds `stop` as the step the update stopped at.
        """
        super().__init__(stop.problem)

        self.stop = stop
