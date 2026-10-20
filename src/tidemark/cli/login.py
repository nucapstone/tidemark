"""
Logs in to NASA Earthdata or to AVISO+ through `tidemark.credentials`,
writing each login as its own entry in `~/.netrc`, or names the source that
already supplies one. The `data:login:earthdata` and `data:login:aviso`
tasks run the two commands, and `logging_in` prints each failure either one
or `tidemark fetch swot` meets as a failure line.
"""

from collections.abc import Iterator
from contextlib      import contextmanager

from tidemark.cli.screen             import screen
from tidemark.credentials.exceptions import Refused
from tidemark.credentials.logins     import AvisoLogin, EarthdataLogin, Login
from tidemark.identity.terminal      import Failure, Screen


def aviso(*, check: bool = False) -> str:
    """
    Logs in to AVISO+, or confirms that the saved login opens a SWOT Level
    3 file.

    Prompts for an AVISO+ username and password, offering the username
    the `tds-odatis.aviso.altimetry.fr` entry in `~/.netrc` already holds,
    and asks AVISO's THREDDS server for one Level 3 file with them before
    writing that entry, leaving every other entry in the file as it was.

    Prints the account it logged in as, and exits 1 when:

    - AVISO rejects the login
    - AVISO answers the request for the file with another client error,
      as an account missing the SWOT products under My products may meet
    - The password typed holds a space or a backslash, which the entry,
      written unquoted, cannot carry, so the command puts `~/.netrc` back
      as it was and says to change the password
    - `~/.netrc` holds a line the standard library cannot read
    - Nothing answers the prompt
    - AVISO cannot be reached at all, or answers with a server error, which
      usually means maintenance rather than an account problem, so the
      command points at AVISO's site

    Args:
        check: Reads the `TIDEMARK_AVISO_USERNAME` and
               `TIDEMARK_AVISO_PASSWORD` pair where both are set and
               otherwise the `tds-odatis.aviso.altimetry.fr` entry, without
               prompting and without writing `~/.netrc`, asks for the same
               file with it, and exits 1 when AVISO rejects it or answers
               with another error, or when AVISO cannot be reached at all
               or answers with a server error. A clone holding neither
               passes, since the login is optional, as only a Level 3 pass
               the newest release lacks needs it. The `aviso` check in `mise
               doctor project` runs this mode.

    Examples:
        Save an AVISO+ username and password to `~/.netrc` once, so every
        later request for a Level 3 file authenticates without a prompt:

        ```bash
        mise run data:login:aviso
        ```

        Confirm that the saved login opens a Level 3 file, without
        prompting and without writing anything:

        ```bash
        tidemark login aviso --check
        ```
    """
    with logging_in(AvisoLogin, screen()) as login:
        return login.reported() if check else login.logged_in()


def earthdata(*, check: bool = False) -> str:
    """
    Logs in to NASA Earthdata, or names the source that already supplies
    a login.

    Reads these sources in order:

    - The `EARTHDATA_TOKEN` variable
    - The `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD` pair
    - The `urs.earthdata.nasa.gov` entry in `~/.netrc`

    Prompts for a username and password when none of those is set, and
    when Earthdata rejects the `~/.netrc` entry, which the typed login then
    replaces. Checks what is typed against Earthdata before writing that
    entry itself, leaving every other entry in the file as it was.

    Prints the account it logged in as beside the day its token expires and
    how many days remain, and exits 1 when:

    - Earthdata rejects the variable pair, since every fetch reads those
      variables first and would never reach a login the prompt saved to
      `~/.netrc`
    - Earthdata rejects the login typed at the prompt
    - The password typed holds a space or a backslash, which the entry,
      written unquoted, cannot carry, so the command puts `~/.netrc` back
      as it was and says to set `EARTHDATA_TOKEN` or to change the password
    - `~/.netrc` holds a line the standard library cannot read
    - The token has expired, does not decode, or carries no readable expiry
    - Nothing answers the prompt
    - Earthdata cannot be reached at all, so the command points at its
      status page

    Args:
        check: Reads the same sources without prompting and without writing
               `~/.netrc`, names the one that supplies the login, and exits
               1 when none of them does, when Earthdata rejects the one it
               found, when the token from `EARTHDATA_TOKEN` has expired,
               does not decode, or carries no readable expiry, or when
               Earthdata cannot be reached at all. The `earthdata` check in
               `mise doctor project` runs this mode.

    Examples:
        Save a NASA Earthdata username and password to `~/.netrc` once, so
        every later fetch authenticates without a prompt:

        ```bash
        mise run data:login:earthdata
        ```

        Ask which source already supplies the login, without prompting and
        without writing anything:

        ```bash
        tidemark login earthdata --check
        ```
    """
    with logging_in(EarthdataLogin, screen()) as login:
        return login.reported() if check else login.logged_in()


@contextmanager
def logging_in[L: Login](kind: type[L], shown: Screen) -> Iterator[L]:
    """
    Builds the login `kind` on the two consoles `shown` prints through, and
    prints each failure that login raises inside the block as a failure line
    there, closing on the task that saves a new login and the page a free
    account is registered on, which the line links to, before exiting 1.
    """
    try:
        yield kind(console=shown.console, error_console=shown.errors)
    except Refused as refusal:
        shown.errors.print(
            Failure(
                link    = refusal.registration,
                problem = str(refusal),
                remedy  = refusal.remedy
            )
        )

        raise SystemExit(1) from refusal
