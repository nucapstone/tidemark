"""
Holds the exceptions a login to a service raises, `Refused` for each failure
a reader sees, `Rejected` for a login the service turns down, and `Unsaved`
for an entry that does not read back.
"""


class Refused(Exception):
    """
    Raised for each failure a login meets, carrying the line a reader sees
    beside the task that saves a new login to that service, the page a free
    account or key is registered on, and what that page registers.
    """

    def __init__(
        self,
        line         : str,
        *,
        kind         : str,
        registration : str,
        task         : str
    ):
        """
        Holds `line` as the message, beside the `registration` page, the
        `kind` of login it registers, and the `task` a reader turns to next.
        """
        super().__init__(line)

        self.kind         = kind
        self.registration = registration
        self.task         = task

    @property
    def remedy(self) -> str:
        """
        Names the task that saves a new login to the service and the page a
        free account or key is registered on, the sentence a refusal closes
        on.
        """
        return (
            f"Run `mise run {self.task}` to save a new login, or register a free "
            f"{self.kind} at {self.registration}."
        )


class Rejected(Exception):
    """
    Raised where a service turns down a login, carrying what the service
    answered, such as `401 Unauthorized`, as the message.
    """


class Unsaved(Exception):
    """
    Raised where a service accepted a credential and its client could not
    read back the entry written for it, which leaves `~/.netrc` holding what
    it held before that write.
    """
