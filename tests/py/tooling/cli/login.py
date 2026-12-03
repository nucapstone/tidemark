"""
Pins `tidemark login earthdata`, `tidemark login aviso`, and `tidemark login
usgs`, covering the calls each makes into its service's client, the line
each prints, the failures each reports with the task and the page that fix
them, the tokens the Earthdata login refuses, the source `--check` names,
and how much of a token's life each line reports.
"""

from collections.abc    import Iterator
from common.cli         import invoke
from common.clock       import NOON
from common.credentials import Machine, account, rejection, stored, unavailable, upcoming
from common.services    import Answered
from datetime           import timedelta
from earthaccess        import Auth
from earthaccess.auth   import netrc_path
from jwt                import encode
from logging            import getLogger
from netrc              import netrc
from pathlib            import Path
from pytest             import CaptureFixture, FixtureRequest, MonkeyPatch, fixture, mark, param
from requests           import ConnectionError as Unreachable, PreparedRequest
from unittest.mock      import MagicMock, call, patch

from tidemark.sources.credentials         import logins
from tidemark.sources.credentials.logins  import AvisoLogin, EarthdataLogin, Login, UsgsLogin
from tidemark.sources.credentials.schemas import EarthdataAuth

pytestmark = mark.reads("src/tidemark")


def issued(days: int) -> str:
    """
    Encodes an unsigned JWT whose `exp` claim sits `days` past `NOON`, which
    is the shape a token in `EARTHDATA_TOKEN` carries.
    """
    return unsigned(claims={"exp": int((NOON + timedelta(days=days)).timestamp())})


def unsigned(claims: dict[str, object]) -> str:
    """
    Encodes `claims` as a JWT with no signature, which `tidemark login
    earthdata` decodes without verifying.
    """
    return encode(claims, algorithm="none", key="")


@mark.parametrize(
    "days, line, skipped, token",
    [
        (
            45,
            "A login to NASA Earthdata comes from EARTHDATA_TOKEN and expires on "
            "{day}, in 45 days",
            0,
            True
        ),
        (
            3,
            "A login to NASA Earthdata comes from EARTHDATA_TOKEN and expires on "
            "{day}, in 3 days, so generate a new one at "
            "https://urs.earthdata.nasa.gov and set EARTHDATA_TOKEN to it",
            0,
            True
        ),
        (
            60,
            "A login to NASA Earthdata as jybbs comes from the EARTHDATA_USERNAME and "
            "EARTHDATA_PASSWORD pair and expires on {day}, in 60 days",
            0,
            False
        ),
        (
            60,
            "A login to NASA Earthdata as jybbs comes from the urs.earthdata.nasa.gov "
            "entry in ~/.netrc and expires on {day}, in 60 days",
            1,
            False
        )
    ],
    ids = ["token", "expiring", "pair", "netrc"]
)
@mark.usefixtures("dated")
def test_login_check_names_the_source_of_an_available_login(
    authenticate : MagicMock,
    days         : int,
    line         : str,
    skipped      : int,
    token        : bool
):
    """
    Asserts that `tidemark login earthdata --check` exits zero and names
    `EARTHDATA_TOKEN`, the `EARTHDATA_USERNAME` and `EARTHDATA_PASSWORD`
    pair, or the `urs.earthdata.nasa.gov` entry in `~/.netrc` as the source
    the login comes from, with a token's expiry date beside it.

    Builds the token and the expected date here rather than in the case
    table, so the two are read from one clock rather than from collection
    and from this call.
    """
    supplied = (
        account(token=issued(days)) if token
        else account(expires=upcoming(days), username="jybbs")
    )

    authenticate.side_effect = [unavailable()] * skipped + [supplied]
    result = invoke("login", "earthdata", "--check")

    assert result.code == 0
    assert result.unwrapped == line.format(day=f"{upcoming(days):%Y-%m-%d}")


@mark.parametrize(
    "found, line",
    [
        (
            [rejection()],
            "NASA Earthdata rejected the login the EARTHDATA_USERNAME and "
            "EARTHDATA_PASSWORD pair supplies (rejected), so correct or unset both "
            "variables."
        ),
        (
            [unavailable(), rejection()],
            "NASA Earthdata rejected the login the urs.earthdata.nasa.gov entry in "
            "~/.netrc supplies (rejected)."
        )
    ],
    ids = ["pair", "netrc"]
)
def test_login_check_reports_a_rejected_login(
    found        : list[Exception],
    line         : str,
    authenticate : MagicMock
):
    """
    Asserts that `tidemark login earthdata --check` exits 1 naming the
    source whose login Earthdata rejected, rather than prompting for
    another.
    """
    authenticate.side_effect = found
    result = invoke("login", "earthdata", "--check")

    assert result.code == 1
    assert result.refused.startswith(line)


@mark.usefixtures("prompted")
def test_a_login_leaves_another_machine_alone(machine: Machine):
    """
    Asserts that writing the `urs.earthdata.nasa.gov` entry keeps the login
    and password another machine holds in the same file, since `~/.netrc` is
    a file a reader shares with every other service they log in to.
    """
    assert invoke("login", "earthdata").code == 0

    assert machine() == ("someone", "", "elsewhere")
    assert netrc_path().stat().st_mode & 0o777 == 0o600


@mark.parametrize(
    "days, line, token",
    [
        (
            60,
            "Logged in to NASA Earthdata as jybbs, with a token that expires on "
            "{day}, in 60 days",
            False
        ),
        (
            45,
            "Logged in to NASA Earthdata with EARTHDATA_TOKEN, which expires on "
            "{day}, in 45 days",
            True
        )
    ],
    ids = ["account", "token"]
)
@mark.usefixtures("dated")
def test_login_names_the_account_or_the_token_expiry(
    authenticate : MagicMock,
    days         : int,
    line         : str,
    token        : bool
):
    """
    Asserts that `tidemark login earthdata` prints the account it logged
    in as or the source its token came from, each beside the day that token
    expires and how much of its life is left.

    Builds the token and the expected date here rather than in the case
    table, so both come from one reading of the clock.
    """
    authenticate.return_value = (
        account(token=issued(days)) if token
        else account(expires=upcoming(days), username="jybbs")
    )
    result = invoke("login", "earthdata")

    assert result.code == 0
    assert result.unwrapped == line.format(day=f"{upcoming(days):%Y-%m-%d}")


@mark.parametrize("flags", [(), ("--check",)], ids=["login", "check"])
@mark.parametrize(
    "token",
    [
        issued(-1),
        unsigned({}),
        "not-a-token"
    ],
    ids = ["expired", "no-expiry", "malformed"]
)
def test_login_refuses_an_unusable_token(
    flags        : tuple[str, ...],
    authenticate : MagicMock,
    token        : str
):
    """
    Asserts that `tidemark login earthdata`, with or without `--check`,
    exits 1 with a message naming `EARTHDATA_TOKEN` when the token has
    expired, carries no expiry, or does not decode.
    """
    authenticate.return_value = account(token=token)
    result = invoke("login", "earthdata", *flags)

    assert result.code == 1
    assert result.refused.startswith("The token in EARTHDATA_TOKEN is unusable")


@mark.parametrize("command", ["aviso", "earthdata", "usgs"])
@mark.usefixtures("thredds", "transport")
def test_a_malformed_netrc_ends_the_login_before_the_prompt(
    authenticate : MagicMock,
    command      : str,
    typed        : MagicMock
):
    """
    Asserts that a `~/.netrc` the standard library cannot read ends either
    login naming the file and the line it broke on, rather than asking for a
    password the command could not save afterwards.
    """
    netrc_path().write_text("machine\n", encoding="utf-8")

    authenticate.side_effect = unavailable()
    result = invoke("login", command)

    assert result.code == 1
    typed.assert_not_called()
    assert "does not parse at line 2, so correct or remove that file." in (
        result.reported
    )


def test_aviso_check_passes_a_clone_with_no_entry(thredds: MagicMock, typed: MagicMock):
    """
    Asserts that `tidemark login aviso --check` exits zero naming the entry
    where none is saved, since the login is optional, as only `tidemark
    fetch swot l3` reads it, asking the server for nothing, prompting for
    nothing, and leaving no `~/.netrc` behind.
    """
    result = invoke("login", "aviso", "--check")

    assert result.code == 0
    assert result.unwrapped == (
        "No AVISO+ login is saved in the tds-odatis.aviso.altimetry.fr entry in "
        "~/.netrc, which only a comparison with the SWOT Level 3 products needs"
    )
    thredds.assert_not_called()
    typed.assert_not_called()
    assert not netrc_path().exists()


def test_login_check_never_prompts_or_writes_netrc(authenticate: MagicMock):
    """
    Asserts that `tidemark login earthdata --check` reads the environment
    and the `~/.netrc` strategies alone, never the interactive one that
    prompts, and passes no `persist`, so it leaves the `~/.netrc` entry as
    it found it.
    """
    authenticate.side_effect = unavailable()
    invoke("login", "earthdata", "--check")

    assert authenticate.call_args_list == [
        call(strategy="environment"),
        call(strategy="netrc")
    ]
    assert not netrc_path().exists()


def test_login_check_reports_no_available_login(authenticate: MagicMock):
    """
    Asserts that `tidemark login earthdata --check` exits 1 naming every
    source it read and the task that saves a login when none of them is set.
    """
    authenticate.side_effect = unavailable()
    result = invoke("login", "earthdata", "--check")

    assert result.code == 1
    assert result.refused.startswith(
        "No NASA Earthdata login is set in EARTHDATA_TOKEN, in the "
        "EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair, or in the "
        "urs.earthdata.nasa.gov entry in ~/.netrc."
    )


def test_login_ends_on_a_rejected_variable_pair(
    authenticate : MagicMock,
    typed        : MagicMock
):
    """
    Asserts that `tidemark login earthdata` exits 1 naming the variable
    pair Earthdata rejected and never reaches the prompt, since
    `earthaccess.login` reads those variables first and raises on them in
    every later fetch, whatever the command might write to `~/.netrc`.
    """
    authenticate.side_effect = rejection()
    result = invoke("login", "earthdata")

    assert result.code == 1
    typed.assert_not_called()
    assert result.refused.startswith(
        "NASA Earthdata rejected the login the EARTHDATA_USERNAME and "
        "EARTHDATA_PASSWORD pair supplies (rejected), and every fetch reads both "
        "variables before ~/.netrc, so correct or unset both variables."
    )


@mark.usefixtures("prompted")
def test_login_leaves_a_dodsrc_it_did_not_write_alone():
    """
    Asserts that a `~/.dodsrc` already on the machine keeps what it holds,
    since a reader may point it at paths of their own, and that the login
    writes that file only where none is there to read.
    """
    settings = Path.home() / ".dodsrc"

    settings.write_text("HTTP.VERBOSE=1\n", encoding="utf-8")

    assert invoke("login", "earthdata").code == 0
    assert settings.read_text(encoding="utf-8") == "HTTP.VERBOSE=1\n"


def test_login_keeps_a_bracketed_answer_in_the_line_it_reports(authenticate: MagicMock):
    """
    Asserts that a bracketed word inside what Earthdata answered reaches the
    reported line whole, rather than being read as a style tag and dropped
    before the reader sees it.
    """
    authenticate.side_effect = rejection("[bold] 401 Unauthorized")
    result = invoke("login", "earthdata", "--check")

    assert result.code == 1
    assert "([bold] 401 Unauthorized)" in result.reported


def test_login_keeps_the_library_log_off_standard_error(
    capsys      : CaptureFixture[str],
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a log line `earthaccess` writes while the command runs
    reaches the handler `tidemark.sources.credentials.logins` attached to
    the library's logger rather than Python's handler of last resort, which
    writes the line to standard error along with a bare `NoneType: None`
    line.

    Empties the root logger's handlers first, because pytest keeps its own
    there and `Logger.callHandlers` reaches the handler of last resort only
    when it finds none.
    """
    monkeypatch.setattr(getLogger(), "handlers", [])
    monkeypatch.setenv("EARTHDATA_USERNAME", "someone")
    monkeypatch.setenv("EARTHDATA_PASSWORD", "wrong")

    monkeypatch.setattr(
        Auth,
        "_find_or_create_token",
        lambda self: Answered(status_code=401, text="401 Unauthorized")
    )

    assert invoke("login", "earthdata", "--check").code == 1

    assert capsys.readouterr().err == ""


def test_login_names_the_kind_of_failure_it_could_not_reach_earthdata_with(
    authenticate: MagicMock
):
    """
    Asserts that an unreachable Earthdata reports the kind of failure rather
    than what `requests` raised, whose text runs to a few hundred characters
    of the library's own internals.
    """
    authenticate.side_effect = Unreachable(
        "HTTPSConnectionPool(host='urs.earthdata.nasa.gov', port=443): Max retries "
        "exceeded with url: /api/users/find_or_create_token"
    )
    result = invoke("login", "earthdata", "--check")

    assert result.code == 1
    assert result.refused.startswith(
        "NASA Earthdata could not be reached (ConnectionError), so check"
    )
    assert "HTTPSConnectionPool" not in result.reported


@mark.parametrize("typed", [EOFError("EOF")], ids=["end-of-file"], indirect=True)
@mark.usefixtures("typed")
def test_login_refuses_when_nothing_answers_the_prompt(authenticate: MagicMock):
    """
    Asserts that `tidemark login earthdata` exits 1 naming the two variables
    that carry a login when nothing answers the prompt, which is what
    happens where the command runs with no terminal behind it.

    Raises from the prompt rather than from `earthaccess`, since this
    command reads the credential itself.
    """
    authenticate.side_effect = [unavailable(), unavailable()]

    result = invoke("login", "earthdata")

    assert result.code == 1
    assert result.refused.startswith(
        "Nothing answered the prompt for a NASA Earthdata login, so set "
        "EARTHDATA_TOKEN or the EARTHDATA_USERNAME and EARTHDATA_PASSWORD pair to "
        "log in where no terminal can answer."
    )


@mark.parametrize("typed", [["jybbs", "two words"]], ids=["two-words"], indirect=True)
@mark.usefixtures("typed")
def test_login_reports_a_password_the_entry_cannot_carry(authenticate: MagicMock):
    """
    Asserts that `tidemark login earthdata` exits 1 naming what a reader
    can do when the password typed at the prompt cannot be written as a
    `~/.netrc` line, rather than ending on a traceback.

    Leaves `Auth` alone so the real library reads the entry back and reports
    what it found there.
    """
    authenticate.side_effect = [
        unavailable(),
        unavailable(),
        account(expires=upcoming(60), username="jybbs")
    ]

    result = invoke("login", "earthdata")

    assert result.code == 1
    assert result.refused.startswith(
        "The login typed at the prompt did not read back from the ~/.netrc entry "
        "written for it"
    )
    assert "so set EARTHDATA_TOKEN to a token instead" in result.reported


@mark.usefixtures("typed")
def test_login_reports_a_typed_credential_earthdata_rejects(authenticate: MagicMock):
    """
    Asserts that a mistyped password is reported as the typed login
    Earthdata rejected, since the check runs before anything is written and
    the file is never the reason.
    """
    authenticate.side_effect = [
        unavailable(),
        unavailable(),
        rejection()
    ]
    result = invoke("login", "earthdata")

    assert result.code == 1
    assert not netrc_path().exists()
    assert result.refused.startswith(
        "NASA Earthdata rejected the login typed at the prompt (rejected), so "
        "nothing was written."
    )


@mark.parametrize(
    "exp, reason",
    [
        (4102444800000, "the exp claim carries no time a date can be read from"),
        (10**18, "the exp claim carries no time a date can be read from"),
        (2**63, "the exp claim carries no time a date can be read from"),
        ("4102444800", "the exp claim carries no time a date can be read from"),
        (float("inf"), "Expiration Time claim (exp) must be an integer."),
        ([1], "Expiration Time claim (exp) must be an integer.")
    ],
    ids = [
        "milliseconds", "unreadable", "overflowing", "string", "infinite", "wrong-type"
    ]
)
def test_login_says_why_a_token_expiry_cannot_be_read(
    authenticate : MagicMock,
    exp          : object,
    reason       : str
):
    """
    Asserts that a token whose `exp` claim no date can be read from reports
    the reason, PyJWT's own where it refuses a claim `int()` cannot read,
    and the command's where the claim passes PyJWT as a number outside the
    range a date covers or as a string of digits.
    """
    authenticate.return_value = account(token=unsigned({"exp": exp}))

    assert f"is unusable ({reason})" in invoke("login", "earthdata").reported


@mark.usefixtures("dated")
def test_login_names_what_a_token_running_short_needs(authenticate: MagicMock):
    """
    Asserts that `tidemark login earthdata` exits zero and closes on what
    a reader of an account login can do once a week or less remains of the
    sixty days an Earthdata Login token lasts.
    """
    authenticate.return_value = account(expires=upcoming(7), username="jybbs")
    result = invoke("login", "earthdata")

    assert result.code == 0
    assert result.unwrapped.endswith(
        "in 7 days, and every later login asks Earthdata for a token again"
    )


def test_login_prompts_after_a_rejected_netrc_entry(
    prompted : MagicMock,
    typed    : MagicMock
):
    """
    Asserts that `tidemark login earthdata` reports a rejected
    `urs.earthdata.nasa.gov` entry and goes on to the prompt, since a
    changed Earthdata password is what usually rejects it and the typed
    login is what replaces it.
    """
    prompted.side_effect = [
        unavailable(),
        rejection(),
        account(expires=upcoming(60), username="jybbs")
    ]
    result = invoke("login", "earthdata")

    assert result.code == 0
    assert typed.call_count == 2
    assert "so the login typed below replaces it" in result.reported


def test_login_saves_a_prompted_login(prompted: MagicMock, reads: MagicMock):
    """
    Asserts that `tidemark login earthdata` checks a typed credential
    through the environment strategy before anything reaches disk, writes
    the `urs.earthdata.nasa.gov` entry itself at the path `earthaccess`
    reads, leaves that file readable by its owner alone, creates the two
    files a netCDF reader needs, and reads the entry back through the
    library.
    """
    assert invoke("login", "earthdata").code == 0
    assert prompted.call_args_list[-1] == call(strategy="environment")
    assert reads.return_value.login.call_args == call(strategy="netrc")

    assert netrc(netrc_path()).hosts[EarthdataLogin.host] == ("jybbs", "", "secret")
    assert netrc_path().stat().st_mode & 0o777 == 0o600
    assert (Path.home() / ".dodsrc").is_file()
    assert (Path.home() / ".urs_cookies").is_file()


@mark.parametrize(
    "flags, found",
    [
        ((),           [account(token=unsigned({}))]),
        ((),           [rejection()]),
        (("--check",), [rejection()]),
        (("--check",), [unavailable(), unavailable()]),
        (("--check",), [Unreachable()])
    ],
    ids = ["token", "pair", "source", "unset", "unreachable"]
)
def test_every_login_failure_names_the_task_and_the_account_page(
    authenticate : MagicMock,
    flags        : tuple[str, ...],
    found        : list[EarthdataAuth | Exception]
):
    """
    Asserts that each failure `tidemark login earthdata` reports exits 1 and
    closes on the sentence naming the task that saves a login and the page a
    free NASA Earthdata account is registered on.
    """
    authenticate.side_effect = found
    result = invoke("login", "earthdata", *flags)

    assert result.code == 1
    assert result.reported.endswith(
        "· Run `mise run data:login:earthdata` to save a new login, or register a "
        "free account at https://urs.earthdata.nasa.gov."
    )


@mark.usefixtures("prompted")
def test_the_prompt_keeps_the_password_off_the_screen(typed: MagicMock):
    """
    Asserts that the prompt reads the username with no password flag and
    the password with `password=True`, and that a first login offers rich's
    no-default sentinel rather than a username it does not have.
    """
    assert invoke("login", "earthdata").code == 0

    username, password = typed.call_args_list

    assert username.args               == ("Username",)
    assert username.kwargs["default"]  is ...
    assert "password" not in username.kwargs
    assert password.args               == ("Password",)
    assert password.kwargs["password"] is True


@fixture
def thredds(request: FixtureRequest) -> Iterator[MagicMock]:
    """
    Replaces the `head` request `tidemark.sources.credentials.logins` sends
    AVISO's THREDDS server with a mock answering 200, or the response or the
    error a case names through an indirect parameter, and yields it, so a
    test reads the login each request carried.
    """
    with patch.object(
        logins,
        "head",
        side_effect = [getattr(request, "param", Answered())]
    ) as mock:
        yield mock


@mark.usefixtures("typed")
def test_aviso_saves_a_login_the_server_accepts(thredds: MagicMock):
    """
    Asserts that `tidemark login aviso` asks AVISO's THREDDS server for the
    head of the probe file with the typed credential before anything reaches
    disk, then writes the `tds-odatis.aviso.altimetry.fr` entry readable by
    its owner alone, and names the account it logged in as.
    """
    result = invoke("login", "aviso")

    assert result.code == 0
    assert result.unwrapped.endswith("Logged in to AVISO+ as jybbs")
    assert thredds.call_args == call(
        AvisoLogin.probe,
        allow_redirects = True,
        auth            = ("jybbs", "secret"),
        timeout         = 30
    )

    assert netrc(netrc_path()).hosts[AvisoLogin.host] == ("jybbs", "", "secret")
    assert netrc_path().stat().st_mode & 0o777 == 0o600


@mark.parametrize(
    "command, kept, written",
    [
        param(("aviso",), EarthdataLogin.host, AvisoLogin.host, id="aviso"),
        param(("earthdata",), AvisoLogin.host, EarthdataLogin.host, id="earthdata")
    ]
)
@mark.usefixtures("prompted", "thredds")
def test_each_login_leaves_the_other_service_entry_alone(
    command : tuple[str, ...],
    kept    : str,
    written : str
):
    """
    Asserts that saving either service's login keeps the entry the other
    service's login wrote into the same `~/.netrc`, so a reader logs in to
    both without one login undoing the other.
    """
    stored(kept, "someone", "elsewhere")

    assert invoke("login", *command).code == 0

    held = netrc(netrc_path()).hosts

    assert held[kept]        == ("someone", "", "elsewhere")
    assert held[written] == ("jybbs", "", "secret")


@mark.parametrize(
    "thredds, line",
    [
        param(
            Answered(reason="Unauthorized", status_code=401),
            "AVISO+ rejected the login typed at the prompt (401 Unauthorized), so "
            "nothing was written.",
            id = "rejected"
        ),
        param(
            Answered(reason="Forbidden", status_code=403),
            "AVISO answered the request for a Level 3 file with 403 Forbidden, so "
            "check that the account lists the SWOT Level 3 products under My "
            "products on MY AVISO+.",
            id = "forbidden"
        ),
        param(
            Answered(reason="Service Unavailable", status_code=503),
            "AVISO+ could not be reached (HTTPError), so check "
            "https://www.aviso.altimetry.fr before trying again.",
            id = "maintenance"
        ),
        param(
            Answered(reason="Unknown Error", status_code=520),
            "AVISO+ could not be reached (HTTPError), so check "
            "https://www.aviso.altimetry.fr before trying again.",
            id = "nonstandard"
        ),
        param(
            Unreachable(),
            "AVISO+ could not be reached (ConnectionError), so check "
            "https://www.aviso.altimetry.fr before trying again.",
            id = "unreachable"
        )
    ],
    indirect = ["thredds"]
)
@mark.usefixtures("thredds", "typed")
def test_aviso_writes_nothing_for_a_login_the_server_turns_down(line: str):
    """
    Asserts that `tidemark login aviso` exits 1 naming what the server
    answered, or that it could not be reached, and leaves no `~/.netrc`
    behind, since the check runs before the entry is written.
    """
    result = invoke("login", "aviso")

    assert result.code == 1
    assert result.refused.startswith(line)
    assert not netrc_path().exists()


@mark.parametrize(
    "typed",
    [["mira", "two words"], ["mira", "back\\slash"]],
    ids      = ["two-words", "backslash"],
    indirect = True
)
@mark.usefixtures("thredds", "typed")
def test_aviso_restores_the_file_when_the_entry_does_not_read_back(machine: Machine):
    """
    Asserts that a password no `~/.netrc` line can carry exits 1 naming
    what a reader can do and leaves the file holding what it held, read back
    through the lookup `requests` itself runs.
    """
    result = invoke("login", "aviso")

    assert result.code == 1
    assert result.refused.startswith(
        "The login typed at the prompt did not read back from the ~/.netrc entry "
        "written for it"
    )
    assert machine() == ("someone", "", "elsewhere")
    assert AvisoLogin.host not in netrc(netrc_path()).hosts


@mark.parametrize(
    "thredds, code, stream, line",
    [
        param(
            Answered(),
            0,
            "unwrapped",
            "A login to AVISO+ as mira comes from the tds-odatis.aviso.altimetry.fr "
            "entry in ~/.netrc and opens a Level 3 file",
            id = "opens"
        ),
        param(
            Answered(reason="Unauthorized", status_code=401),
            1,
            "refused",
            "AVISO+ rejected the login the tds-odatis.aviso.altimetry.fr entry in "
            "~/.netrc supplies (401 Unauthorized).",
            id = "rejected"
        )
    ],
    indirect = ["thredds"]
)
def test_aviso_check_asks_for_the_file_with_the_saved_entry(
    code    : int,
    line    : str,
    stream  : str,
    thredds : MagicMock,
    typed   : MagicMock
):
    """
    Asserts that `tidemark login aviso --check` asks for the probe file
    with the saved entry, names the account where the server opens it and
    the entry where the server rejects it, and never prompts or rewrites
    the entry.
    """
    stored(AvisoLogin.host)
    result = invoke("login", "aviso", "--check")

    assert result.code == code
    assert getattr(result, stream).startswith(line)
    assert thredds.call_args.kwargs["auth"] == ("mira", "secret")
    typed.assert_not_called()

    assert netrc(netrc_path()).hosts[AvisoLogin.host] == ("mira", "", "secret")


@mark.parametrize(
    "thredds, typed, flags",
    [
        param(
            Answered(reason="Unauthorized", status_code=401),
            ["mira", "secret"],
            (),
            id = "rejected"
        ),
        param(Answered(), EOFError("EOF"), (), id="end-of-file")
    ],
    indirect = ["thredds", "typed"]
)
@mark.usefixtures("thredds", "typed")
def test_every_aviso_failure_names_the_task_and_the_account_page(
    flags: tuple[str, ...]
):
    """
    Asserts that each failure `tidemark login aviso` reports exits 1 and
    closes on the sentence naming the task that saves an AVISO+ login and
    the page a free account is registered on, which runs past the line an
    80-column console leaves it and folds onto the next, so the comparison
    reads the failure with every space and line break taken out.
    """
    result = invoke("login", "aviso", *flags)

    assert result.code == 1
    assert "".join(result.reported.split()).endswith(
        "".join(
            (
                "· Run `mise run data:login:aviso` to save a new login, or register a "
                f"free account at {AvisoLogin.registration}."
            ).split()
        )
    )


@mark.parametrize(
    "command, credential",
    [("aviso", AvisoLogin), ("earthdata", EarthdataLogin)],
    ids = ["aviso", "earthdata"]
)
@mark.usefixtures("prompted", "thredds")
def test_the_prompt_offers_the_remembered_username_and_where_to_register(
    command    : str,
    credential : type[Login],
    typed      : MagicMock
):
    """
    Asserts that an entry already naming an account reaches the prompt as
    its default, so someone whose password alone has changed fills in one
    field rather than two, and that the prompt opens on the page a free
    account for that service is registered on.
    """
    stored(credential.host, "jybbs", "stale")
    result = invoke("login", command)

    assert result.code == 0
    assert typed.call_args_list[0].kwargs["default"] == "jybbs"
    assert f"registering a free account at {credential.registration}" in (
        result.unwrapped
    )


@mark.parametrize(
    "thredds, malformed, line",
    [
        param(Answered(), True, "does not parse at line 2", id="malformed"),
        param(
            Unreachable(),
            False,
            "AVISO+ could not be reached (ConnectionError)",
            id = "unreachable"
        )
    ],
    indirect = ["thredds"]
)
@mark.usefixtures("thredds")
def test_aviso_check_reports_a_file_or_a_server_it_cannot_read(
    line      : str,
    malformed : bool
):
    """
    Asserts that `tidemark login aviso --check` exits 1 with one line where
    `~/.netrc` does not parse or AVISO cannot be reached, the two failures
    the doctor check meets beside a missing or rejected entry.
    """
    if malformed:
        netrc_path().write_text("machine\n", encoding="utf-8")
    else:
        stored(AvisoLogin.host)

    result = invoke("login", "aviso", "--check")

    assert result.code == 1
    assert line in result.reported


@mark.parametrize("typed", [["s3cret"]], ids=["key"], indirect=True)
def test_usgs_saves_a_key_the_api_accepts(
    machine   : Machine,
    transport : list[PreparedRequest],
    typed     : MagicMock
):
    """
    Asserts that `tidemark login usgs` asks for the key alone without
    showing it, checks it in the `X-Api-Key` header of one request,
    and writes it as the `api.waterdata.usgs.gov` entry under the login
    `api_key`, leaving every other entry alone and printing no key.
    """
    result = invoke("login", "usgs")

    assert result.code == 0
    assert result.unwrapped.endswith(
        "Logged in to USGS with the key from the api.waterdata.usgs.gov entry in "
        "~/.netrc"
    )
    assert typed.call_args.args == ("API key",)
    assert typed.call_args.kwargs["password"] is True
    assert [sent.headers[UsgsLogin.header] for sent in transport] == ["s3cret"]
    assert netrc(netrc_path()).hosts[UsgsLogin.host] == ("api_key", "", "s3cret")
    assert machine() == ("someone", "", "elsewhere")
    assert "s3cret" not in result.unwrapped + result.reported


@mark.parametrize(
    "variable, flags, code, stream, line",
    [
        param(
            "s3cret",
            (),
            0,
            "unwrapped",
            "Logged in to USGS with the key from API_USGS_PAT",
            id = "variable"
        ),
        param(
            None,
            (),
            0,
            "unwrapped",
            "Logged in to USGS with the key from the api.waterdata.usgs.gov entry in "
            "~/.netrc",
            id = "entry"
        ),
        param(
            "s3cret",
            ("--check",),
            0,
            "unwrapped",
            "A login to USGS comes from API_USGS_PAT and opens the Water Data API",
            id = "check"
        ),
        param(
            "",
            ("--check",),
            0,
            "unwrapped",
            "No USGS login is set in API_USGS_PAT or in the api.waterdata.usgs.gov "
            "entry in ~/.netrc, so every request to the Water Data API goes without "
            "one, under the lower hourly limit",
            id = "neither"
        )
    ]
)
def test_usgs_names_the_source_that_already_supplies_a_key(
    code        : int,
    flags       : tuple[str, ...],
    line        : str,
    monkeypatch : MonkeyPatch,
    stream      : str,
    transport   : list[PreparedRequest],
    typed       : MagicMock,
    variable    : str | None
):
    """
    Asserts that `tidemark login usgs` reads `API_USGS_PAT` and then the
    saved entry before it prompts, naming the source whose key the API
    accepted, and that `--check` passes a clone holding no key without
    sending a request.
    """
    if variable is None:
        stored(UsgsLogin.host, UsgsLogin.account, "s3cret")
    else:
        monkeypatch.setenv(UsgsLogin.variables, variable)

    result = invoke("login", "usgs", *flags)

    assert result.code == code
    assert getattr(result, stream).startswith(line)
    assert len(transport) == (1 if variable != "" else 0)
    typed.assert_not_called()


@mark.parametrize(
    "variable, flags, line",
    [
        param(
            "s3cret",
            (),
            "USGS rejected the login API_USGS_PAT supplies (403 Forbidden), and every "
            "fetch reads it before ~/.netrc, so correct or unset it.",
            id = "variable"
        ),
        param(
            "s3cret",
            ("--check",),
            "USGS rejected the login API_USGS_PAT supplies (403 Forbidden), so correct "
            "or unset it.",
            id = "variable-check"
        ),
        param(
            None,
            ("--check",),
            "USGS rejected the login the api.waterdata.usgs.gov entry in ~/.netrc "
            "supplies (403 Forbidden).",
            id = "entry-check"
        ),
        param(
            "",
            (),
            "USGS rejected the login typed at the prompt (403 Forbidden), so nothing "
            "was written.",
            id = "typed"
        )
    ]
)
@mark.parametrize("transport", [[(403,)]], ids=["forbidden"], indirect=True)
@mark.parametrize("typed", [["typed"]], ids=["key"], indirect=True)
def test_usgs_refuses_a_key_the_api_rejects(
    flags       : tuple[str, ...],
    line        : str,
    monkeypatch : MonkeyPatch,
    transport   : list[PreparedRequest],
    typed       : MagicMock,
    variable    : str | None
):
    """
    Asserts that each key the API rejects exits 1 naming where it came from
    and closing on the task and the page a free key is registered on, and
    that a rejected key typed at the prompt leaves no entry behind.
    """
    if variable is None:
        stored(UsgsLogin.host, UsgsLogin.account, "s3cret")
    else:
        monkeypatch.setenv(UsgsLogin.variables, variable)

    result = invoke("login", "usgs", *flags)

    assert result.code == 1
    assert result.refused.startswith(line)
    assert result.reported.endswith(
        "· Run `mise run data:login:usgs` to save a new login, or register a free "
        "API key at https://api.waterdata.usgs.gov/signup/."
    )
    assert (variable is None) == netrc_path().exists()


@mark.parametrize("transport", [[(403,), (200,)]], ids=["replaced"], indirect=True)
@mark.parametrize("typed", [["typed"]], ids=["key"], indirect=True)
def test_usgs_replaces_a_saved_key_the_api_rejects(
    transport : list[PreparedRequest],
    typed     : MagicMock
):
    """
    Asserts that a saved key the API rejects is named on the error console
    before the prompt, whose typed key the API accepts and the entry then
    holds in its place.
    """
    stored(UsgsLogin.host, UsgsLogin.account, "s3cret")
    result = invoke("login", "usgs")

    assert result.code == 0
    assert result.reported.startswith(
        "USGS rejected the login the api.waterdata.usgs.gov entry in ~/.netrc "
        "supplies (403 Forbidden), so the login typed below replaces it."
    )
    assert [sent.headers[UsgsLogin.header] for sent in transport] == ["s3cret", "typed"]
    assert netrc(netrc_path()).hosts[UsgsLogin.host] == ("api_key", "", "typed")


@mark.parametrize("typed", [["two words"]], ids=["two-words"], indirect=True)
@mark.usefixtures("transport", "typed")
def test_usgs_restores_the_file_when_the_key_does_not_read_back(machine: Machine):
    """
    Asserts that a key no `~/.netrc` line can carry exits 1 saying to set
    `API_USGS_PAT` instead and leaves the file holding what it held.
    """
    result = invoke("login", "usgs")

    assert result.code == 1
    assert "so set API_USGS_PAT to the key instead." in result.refused
    assert machine() == ("someone", "", "elsewhere")
    assert UsgsLogin.host not in netrc(netrc_path()).hosts
