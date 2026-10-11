"""
Holds the exceptions a login to a service raises, `Refused` for each failure
a reader sees and `Unsaved` for an entry that does not read back.
"""


class Refused(Exception):
    """
    Raised for each failure a login meets, carrying the line a reader sees
    beside the task that saves a new login to that service and the page a
    free account is registered on.
    """

    def __init__(self, line: str, *, registration: str, task: str):
        """
        Holds `line` as the message, beside the `registration` page and the
        `task` a reader turns to next.
        """
        super().__init__(line)

        self.registration = registration
        self.task         = task

    @property
    def remedy(self) -> str:
        """
        Names the task that saves a new login to the service and the page a
        free account is registered on, the sentence a refusal closes on.
        """
        return (
            f"Run `mise run {self.task}` to save a new login, or register a free "
            f"account at {self.registration}."
        )


class Unsaved(Exception):
    """
    Raised where a service accepted a credential and its client could not
    read back the entry written for it, which leaves `~/.netrc` holding what
    it held before that write.
    """
