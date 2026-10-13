"""
Holds the stand-ins for the records PyGithub reads the project's `data`
release through, `Shelf` for the repository and its release beside `Shelved`
for one asset on it, so a test poses a repository a token can or cannot
read, a missing release, and any snapshot, offline. Each read of the
repository a token passes, the creation of the release, and each upload,
download, and delete land in the shelf's `sent` log in the order made.
"""

from dataclasses import dataclass, field
from github      import Auth, BadCredentialsException, UnknownObjectException
from pathlib     import Path
from shutil      import copyfile

from tidemark.gauges.snapshot import Snapshot


@dataclass
class Shelved:
    """
    One asset on the release, read from the file `source` names, with the
    digest GitHub lists for it, which is the file's own unless a case names
    another.
    """

    name   : str
    shelf  : Shelf
    source : Path
    digest : str = ""

    def __post_init__(self):
        """
        Lists the file's own SHA-256 digest where the case named none.
        """
        if not self.digest:
            self.digest = Snapshot(path=self.source).digest

    def delete_asset(self) -> bool:
        """
        Removes the asset from the release, recording the delete.
        """
        self.shelf.sent.append(("delete", self.name))
        self.shelf.assets.remove(self)

        return True

    def download_asset(self, path: str, *, chunk_size: int):
        """
        Writes the asset's bytes to `path`, recording the download.
        """
        self.shelf.sent.append(("download", self.name))
        copyfile(self.source, path)


@dataclass
class Shelf:
    """
    The repository a token reads and the `data` release on it, holding
    `assets` where `released` is set, which every token in `refused` is
    refused with the status it maps to and every other token reads.
    """

    assets   : list[Shelved]  = field(default_factory=list)
    refused  : dict[str, int] = field(default_factory=dict)
    released : bool           = True
    sent     : list[tuple]    = field(default_factory=list)
    token    : str            = ""

    @property
    def actions(self) -> list[str]:
        """
        Lists the kind of each call `sent` records, in the order made.
        """
        return [entry[0] for entry in self.sent]

    def create_git_release(self, tag: str, **settings: object) -> Shelf:
        """
        Creates the release, recording the tag and the settings sent.
        """
        self.sent.append(("create", tag, settings))
        self.released = True

        return self

    def get_release(self, tag: str) -> Shelf:
        """
        Reads the release tagged `tag`.

        Raises:
            UnknownObjectException: Where the repository has no release yet.
        """
        if not self.released:
            raise UnknownObjectException(404, {"message": "Not Found"}, {})

        return self

    def get_repo(self, name: str) -> Shelf:
        """
        Reads the repository `name` names with the token `opened` was given,
        refusing a token in `refused` with a 404 where it maps to 404 and a
        401 otherwise.

        Raises:
            BadCredentialsException : Where GitHub refuses the token.
            UnknownObjectException  : Where the token cannot see the
                                      repository.
        """
        if (status := self.refused.get(self.token)) == 404:
            raise UnknownObjectException(404, {"message": "Not Found"}, {})
        if status is not None:
            raise BadCredentialsException(401, {"message": "Bad credentials"}, {})

        self.sent.append(("repository", name, self.token))

        return self

    def opened(self, *, auth: Auth.Token) -> Shelf:
        """
        Opens the client on `auth`, as `Github` does, holding its token for
        the next read of the repository.
        """
        self.token = auth.token

        return self

    def shelve(
        self,
        source : Path,
        *,
        digest : str        = "",
        name   : str | None = None
    ) -> Shelved:
        """
        Puts the file `source` names on the release under `name`, or its own
        name, with the digest a case names, or the file's own.
        """
        asset = Shelved(
            digest = digest,
            name   = name or source.name,
            shelf  = self,
            source = source
        )
        self.assets.append(asset)

        return asset

    def upload_asset(self, path: str, *, content_type: str):
        """
        Puts the file at `path` on the release under its own name, as
        PyGithub names an upload, recording the upload.
        """
        self.sent.append(("upload", Path(path).name, content_type))
        self.shelve(Path(path))
