"""
Packs every NOAA station's series into the snapshot the project publishes
on its `data` release, a plain tar of each station's directory under
`data/gauges/`, and seeds a first fetch from the newest one. `tidemark
publish gauges`, which the `data:publish:gauges` task runs, packs and
publishes it, and `tidemark fetch gauges` seeds from it.
"""

from collections.abc        import Iterable, Iterator, Sequence
from dataclasses            import dataclass
from datetime               import UTC, datetime, timedelta
from functools              import cached_property
from github                 import Auth, BadCredentialsException, Github, GithubException, UnknownObjectException
from github.GitRelease      import GitRelease
from github.GitReleaseAsset import GitReleaseAsset
from github.Repository      import Repository
from hashlib                import file_digest
from math          import ceil
from os            import environ
from pathlib       import Path, PurePosixPath
from pydantic      import BaseModel, SecretStr
from pydantic_core import from_json
from requests      import RequestException
from rich.prompt   import Confirm
from shutil        import rmtree
from subprocess    import CalledProcessError, check_output, run
from tarfile       import TarInfo, open as opened
from tempfile      import TemporaryDirectory
from typing        import ClassVar, Self
from urllib.parse  import urlparse

from tidemark.gauges.schemas import CoopsPaced, Fetched
from tidemark.gauges.series  import CoopsRequest, CoopsSeries, Range
from tidemark.storage.store  import Source, Store


class GithubLogin(BaseModel, extra="forbid", frozen=True):
    """
    One token that may read the project's private repository, beside where
    it was found.
    """

    source: str
    """
    Where the token was found, the variable holding it or the `gh` account
    it belongs to.
    """

    token: SecretStr
    """
    The token itself, which no record prints.
    """

    @classmethod
    def candidates(cls) -> Iterator[Self]:
        """
        Finds every token in the order a fetch tries them, `GH_TOKEN` and
        then `GITHUB_TOKEN` where either is set, then the token of each
        account `gh auth status` lists for github.com.
        """
        for variable in ("GH_TOKEN", "GITHUB_TOKEN"):
            if token := environ.get(variable):
                yield cls(source=variable, token=token)

        yield from cls.signed_in()

    @classmethod
    def signed_in(cls) -> Iterator[Self]:
        """
        Reads the token of each account `gh auth status` lists for
        github.com through `gh auth token --user`, one account at a time as
        a caller reaches it, leaving out an account whose token `gh` cannot
        read.

        Returns:
            Those tokens, or none where `gh` is not installed.
        """
        try:
            hosts = from_json(check_output(["gh", "auth", "status", "--json", "hosts"]))
        except (CalledProcessError, FileNotFoundError):
            return

        for account in hosts["hosts"].get("github.com", []):
            try:
                token = check_output(
                    ["gh", "auth", "token", "--user", account["login"]],
                    text = True
                ).strip()
            except CalledProcessError:
                continue
            yield cls(source=f"the gh account {account['login']}", token=token)


class Unseeded(Exception):
    """
    Raised where a fetch seeds no station from a snapshot, since none can be
    read or the one read holds none of the empty stations, carrying the line
    saying why.
    """

    def fallback(self, months: int) -> str:
        """
        Writes the line `tidemark fetch gauges` prints before fetching
        `months` months from NOAA instead, naming why no snapshot seeded
        a station and about how long those months take at the pace CO-OPS
        accepts.
        """
        minutes = ceil(CoopsPaced.lasting(months) / timedelta(minutes=1))

        return (
            f"Fetching every month from NOAA's CO-OPS Data API, since {self}, which "
            f"takes about {minutes} {'minute' if minutes == 1 else 'minutes'} for "
            f"{months:,} {'month' if months == 1 else 'months'}"
        )


class Unpublished(Exception):
    """
    Raised where a snapshot fails a check its publish runs, carrying one
    line for each failure.
    """


@dataclass(frozen=True)
class DataRelease:
    """
    The project's repository as one login reads it, and the rolling
    prerelease tagged `data` on it, whose dated `gauges-YYYY-MM-DD.tar`
    assets each hold a snapshot.
    """

    tag: ClassVar[str] = "data"

    repository: Repository

    @property
    def newest(self) -> GitReleaseAsset:
        """
        Finds the newest snapshot the release holds.

        Raises:
            Unseeded: When the repository has no `data` release yet, or the
                      release holds no snapshot.
        """
        if self.release is None:
            raise Unseeded(f"{self.named()} has no {self.tag} release yet")
        if not (snapshots := self.snapshots):
            raise Unseeded(f"the {self.tag} release holds no snapshot yet")

        return snapshots[-1]

    @cached_property
    def release(self) -> GitRelease | None:
        """
        Reads the release tagged `data`, or `None` where the repository has
        none yet.
        """
        try:
            return self.repository.get_release(self.tag)
        except UnknownObjectException:
            return None

    @property
    def snapshots(self) -> list[GitReleaseAsset]:
        """
        Lists the release's snapshots, the oldest first, as the date in each
        name orders them, and none where the repository has no release.
        """
        return [] if self.release is None else Snapshot.listed(
            self.release.get_assets()
        )

    def download(self, asset: GitReleaseAsset, directory: Path) -> Snapshot:
        """
        Downloads `asset` into `directory` and checks its SHA-256 digest
        against the one GitHub lists for it.

        Returns:
            The snapshot downloaded.

        Raises:
            Unseeded: When the file's digest differs from the listed one.
        """
        downloaded = Snapshot(path=directory / asset.name)
        directory.mkdir(exist_ok=True, parents=True)
        asset.download_asset(str(downloaded.path), chunk_size=1 << 20)

        if downloaded.digest != asset.digest:
            raise Unseeded(
                f"{asset.name} reads as {downloaded.digest}, where the {self.tag} "
                f"release lists {asset.digest}"
            )

        return downloaded

    @staticmethod
    def named() -> str:
        """
        Reads the repository's owner and name off the `Repository` address
        `[project.urls]` names, such as `nucapstone/tidemark`.
        """
        return urlparse(Fetched.addresses()["Repository"]).path.strip("/")

    def publish(self, snapshot: Snapshot) -> list[str]:
        """
        Uploads `snapshot` to the `data` release, creating the release as
        a prerelease never marked latest where the repository has none, and
        then deletes every older snapshot the release holds, so an upload
        that fails leaves the older ones in place.

        Returns:
            The names of the snapshots deleted.

        Raises:
            Unpublished: When the release already holds a snapshot of the
                         same name.
        """
        release = self.release or self.repository.create_git_release(
            self.tag,
            make_latest = "false",
            message     = (
                "Snapshots of every NOAA station's water level series, which "
                "`tidemark fetch gauges` seeds a first fetch from."
            ),
            name       = "Data",
            prerelease = True
        )
        older = Snapshot.listed(release.get_assets())

        if snapshot.path.name in {asset.name for asset in older}:
            raise Unpublished(
                f"The {self.tag} release already holds {snapshot.path.name}"
            )

        release.upload_asset(
            str(snapshot.path),
            content_type = "application/x-tar",
            name         = snapshot.path.name
        )

        for asset in older:
            asset.delete_asset()

        return [asset.name for asset in older]

    @classmethod
    def reached(cls, *, offered: bool) -> Self:
        """
        Reads the project's repository with the first login that can, and
        offers once, where `offered` allows it and no login can, to sign in
        through `gh auth login --web` before trying the accounts `gh` lists
        again.

        Raises:
            Unseeded: When no login reads the repository.
        """
        if (reached := cls.reading(GithubLogin.candidates())) is not None:
            return reached
        if offered and Confirm.ask(
            f"No GitHub login reads {cls.named()}. Sign in through gh auth login --web?"
        ):
            run(
                ["gh", "auth", "login", "--hostname", "github.com", "--web"],
                check = False
            )

            if (reached := cls.reading(GithubLogin.signed_in())) is not None:
                return reached

        raise Unseeded(f"no GitHub login reads {cls.named()}")

    @classmethod
    def reading(cls, logins: Iterable[GithubLogin]) -> Self | None:
        """
        Tries each of `logins` on the project's repository in turn, where a
        404 means the login cannot see the private repository and a 401 that
        GitHub refused the token.

        Returns:
            The repository as the first login reading it reads it, or `None`
            where none does.
        """
        for login in logins:
            try:
                return cls(
                    Github(auth=Auth.Token(login.token.get_secret_value())).get_repo(
                        cls.named()
                    )
                )
            except (BadCredentialsException, UnknownObjectException):
                continue

        return None


class Snapshot(BaseModel, extra="forbid", frozen=True):
    """
    One snapshot, a plain tar of the directory each NOAA station keeps under
    `data/gauges/`, its manifest, its recorded monthly means, and every
    month it holds, named `gauges-YYYY-MM-DD.tar` for the day it was packed.
    """

    # The date a snapshot's name carries.
    stamp: ClassVar[str] = "gauges-%Y-%m-%d.tar"

    path: Path

    @cached_property
    def digest(self) -> str:
        """
        Reads the SHA-256 digest of the snapshot's bytes, written as GitHub
        lists an asset's, such as `sha256:4f2a...`.
        """
        with self.path.open("rb") as packed:
            return f"sha256:{file_digest(packed, 'sha256').hexdigest()}"

    @cached_property
    def months(self) -> set[tuple[str, datetime]]:
        """
        Lists every month the snapshot holds, as the NOAA station id its
        manifest names beside the first instant of the month.
        """
        with opened(self.path) as tar:
            names = tar.getnames()

        return {
            (self.requests[PurePosixPath(name).parent.name].station, covered.start)
            for name in names
            if (covered := Range.from_path(Path(name))) is not None
        }

    @cached_property
    def requests(self) -> dict[str, CoopsRequest]:
        """
        Reads the request each station's manifest records, keyed by the name
        of the station's directory.
        """
        with opened(self.path) as tar:
            return {
                packed.parent.name: CoopsRequest.model_validate_json(
                    tar.extractfile(member).read()
                )
                for member in tar.getmembers()
                if (packed := PurePosixPath(member.name)).name == "manifest.json"
            }

    @classmethod
    def dated(cls, name: str) -> datetime | None:
        """
        Reads the day a snapshot's name carries.

        Returns:
            That day's first instant in UTC, or `None` where `name` is not a
            snapshot's.
        """
        try:
            return datetime.strptime(name, cls.stamp).replace(tzinfo=UTC)
        except ValueError:
            return None

    @staticmethod
    def listed(assets: Iterable[GitReleaseAsset]) -> list[GitReleaseAsset]:
        """
        Picks the snapshots out of a release's `assets`, the oldest first,
        as the date in each name orders them.
        """
        return sorted(
            (asset for asset in assets if Snapshot.dated(asset.name) is not None),
            key = lambda asset: asset.name
        )

    def lost(self, previous: Self) -> list[str]:
        """
        Compares the snapshot with `previous`, the newest the release holds.

        Returns:
            One line for each station whose request differs from the one
            `previous` records, and one for each month `previous` holds that
            this snapshot does not.
        """
        mine   = {request.station: request for request in self.requests.values()}
        theirs = {request.station: request for request in previous.requests.values()}

        return [
            *(
                f"Station {station} is fetched with another request than "
                f"{previous.path.name} records"
                for station, request in theirs.items()
                if station in mine and mine[station] != request
            ),
            *(
                f"Station {station} no longer holds {month:%Y-%m}, which "
                f"{previous.path.name} holds"
                for station, month in sorted(previous.months - self.months)
            )
        ]

    @staticmethod
    def normalized(entry: TarInfo) -> TarInfo:
        """
        Clears the time, the owner, and the group of one entry, and gives it
        the permissions a file nobody but its owner writes takes.
        """
        # A deep copy also copies the open tar the entry points back to, which raises.
        return entry.replace(
            deep  = False,
            gid   = 0,
            gname = "",
            mode  = 0o644,
            mtime = 0,
            uid   = 0,
            uname = ""
        )

    @classmethod
    def packed(cls, directory: Path, stations: Iterable[CoopsSeries]) -> Self:
        """
        Packs every file each of `stations` keeps into a tar in `directory`
        named for today, in the order of their names, each entry with no
        time, owner, or group of its own, so the same files always pack into
        the same bytes.

        Returns:
            The snapshot packed.
        """
        path = directory / f"{Range.now():{cls.stamp}}"
        directory.mkdir(exist_ok=True, parents=True)

        with opened(path, "w") as tar:
            for series in sorted(stations, key=lambda series: series.station):
                for file in sorted(series.kept):
                    tar.add(
                        file,
                        arcname = f"{series.station}/{file.name}",
                        filter  = cls.normalized
                    )

        return cls(path=path)

    def seed(self, stations: Sequence[CoopsSeries]) -> list[CoopsSeries]:
        """
        Unpacks the snapshot into a staging directory under `data/gauges/`
        and moves each station directory it holds into place with one
        rename, where one of `stations` is fetched with the same request
        as that directory's manifest records, which matches the two by NOAA
        station id, and holds no month yet.

        Returns:
            Each of `stations` the snapshot seeded.
        """
        gauges = Store().directory(Source.GAUGES)
        seeded: list[CoopsSeries] = []
        gauges.mkdir(exist_ok=True, parents=True)

        with TemporaryDirectory(dir=gauges, prefix=".seed-") as staging:
            with opened(self.path) as tar:
                tar.extractall(staging, filter="data")

            for unpacked in sorted(Path(staging).iterdir()):
                recorded = CoopsRequest.recorded(unpacked)
                matched  = next(
                    (series for series in stations if series.request == recorded),
                    None
                )

                if matched is None or matched.ranges.held:
                    continue
                if matched.directory.exists():
                    rmtree(matched.directory)

                unpacked.replace(matched.directory)
                seeded.append(matched)

        return seeded

    @classmethod
    def seeding(cls, stations: Sequence[CoopsSeries], *, offered: bool) -> str:
        """
        Downloads the newest snapshot on the `data` release into
        `data/snapshots/` and seeds each of `stations` from it, as `seed`
        sets out, offering to sign in where `offered` allows it, as
        `DataRelease.reached` sets out.

        Returns:
            The line `tidemark fetch gauges` prints, naming each station
            seeded and the snapshot.

        Raises:
            Unseeded: When no login reads the repository, it has no `data`
                      release or the release holds no snapshot, the file
                      downloaded differs from its digest, GitHub answers a
                      request with an error, or the snapshot holds none of
                      `stations` with the request each is asked with now.
        """
        try:
            release  = DataRelease.reached(offered=offered)
            snapshot = release.download(release.newest, Store().snapshots)
        except (GithubException, RequestException) as error:
            raise Unseeded(f"GitHub answered {error}") from error

        if not (seeded := [series.station for series in snapshot.seed(stations)]):
            raise Unseeded(
                f"{snapshot.path.name} holds none of the empty stations with the "
                "request each is asked with now"
            )

        return (
            f"Seeded {', '.join(seeded)} from {snapshot.path.name} on the "
            f"{DataRelease.tag} release"
        )
