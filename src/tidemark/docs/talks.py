"""
Holds `Talk`, one talk of the package under `docs/classroom/presentations/`,
which `tidemark present` builds with the site's own toolchain where its
build is out of date and then serves on this machine.
"""

from hashlib    import sha256
from json       import loads
from pathlib    import Path
from pydantic   import BaseModel, Field
from subprocess import CompletedProcess, run
from typing     import ClassVar, Self

from tidemark.identity.terminal import Item, Sheet
from tidemark.storage.store     import Store


class Talk(BaseModel, extra="forbid", frozen=True):
    """
    One talk of the package by the name of its folder, built under
    `.cache/presentations/` into a folder of the same name, which holds
    `read.json`, every file the build read or can inline by its path from
    the repository's root, as the package's Vite configuration lists them,
    and `read.sha256`, the digest of those files once the build finished.
    """

    name: str
    """
    The talk's folder under the package, such as `1.0`.
    """

    root: Path = Field(default_factory=lambda: Store.repository())
    """
    The repository the talk is built in.
    """

    package: ClassVar[Path] = Path("docs/classroom/presentations")
    """
    The package's folder from the repository's root.
    """

    @property
    def built(self) -> Path:
        """
        Locates the folder the talk is built into.
        """
        return self.root / ".cache" / "presentations" / self.name

    @property
    def configuration(self) -> Path:
        """
        Locates the Vite configuration the package builds every talk with.
        """
        return self.root / self.package / "config" / "vite.config.ts"

    @property
    def digest(self) -> str | None:
        """
        Hashes every file the last build read, each by its path and its
        bytes, in the order `read.json` lists them, a file gone since
        counting as empty.

        Returns:
            The SHA-256 digest in hexadecimal, or `None` where no build has
            listed what it read.
        """
        if not self.listing.is_file():
            return None

        hashed = sha256()

        for name in loads(self.listing.read_text(encoding="utf-8")):
            path = self.root / name
            hashed.update(name.encode())
            hashed.update(path.read_bytes() if path.is_file() else b"")

        return hashed.hexdigest()

    @property
    def folder(self) -> Path:
        """
        Locates the talk's own folder, which holds its page.
        """
        return self.root / self.package / self.name

    @property
    def ledger(self) -> Sheet:
        """
        Sets one row naming the talk beside how many files its build read.
        """
        return Sheet.counts(
            [
                Item(
                    count = len(loads(self.listing.read_text(encoding="utf-8"))),
                    label = self.name,
                    link  = self.listing,
                    rest  = (
                        "file read",
                        "its own, the site's it imports, and each sheet it can inline"
                    )
                )
            ]
        )

    @property
    def listing(self) -> Path:
        """
        Locates the list of every file the last build read.
        """
        return self.built / "read.json"

    @property
    def stale(self) -> bool:
        """
        Tells whether the talk needs building, where no whole build stands
        or a file the last build read has changed since.
        """
        return (
            not (self.built / "index.html").is_file()
            or not self.stamp.is_file()
            or self.stamp.read_text(encoding="utf-8") != self.digest
        )

    @property
    def stamp(self) -> Path:
        """
        Locates the digest the last build recorded of every file it read.
        """
        return self.built / "read.sha256"

    @property
    def vite(self) -> Path:
        """
        Locates the Vite command `mise run site:install` installs for the
        site.
        """
        return self.root / "docs" / "node_modules" / ".bin" / "vite"

    def build(self) -> CompletedProcess[str]:
        """
        Builds the talk with Vite under the package's configuration, from
        `docs/`, where the site's packages are installed, and records the
        digest of every file the build read once it succeeds.

        Returns:
            The finished build, its output held for a failure to print.
        """
        built = self.invoked("build")

        if not built.returncode:
            self.stamp.write_text(self.digest or "", encoding="utf-8")

        return built

    def invoked(
        self,
        command : str,
        *flags  : str,
        capture : bool = True
    ) -> CompletedProcess[str]:
        """
        Runs Vite's `command` over the talk's folder under the package's
        configuration, into or out of the talk's build, from `docs/`,
        holding its output where `capture` is set.
        """
        return run(
            [
                self.vite, command, self.folder, "--config",
                self.configuration, "--outDir", self.built,
                *flags
            ],
            capture_output = capture,
            check          = False,
            cwd            = self.root / "docs",
            text           = True
        )

    @classmethod
    def named(cls, root: Path | None = None) -> list[Self]:
        """
        Finds every talk in the package, a folder holding a page.

        Returns:
            The talks, ordered by name.
        """
        root = root or Store.repository()

        return [
            cls(name=page.parent.name, root=root)
            for page in sorted((root / cls.package).glob("*/index.html"))
        ]

    def serve(self) -> int:
        """
        Serves the build on 127.0.0.1 and opens it in the browser, until the
        server is stopped.

        Returns:
            The status Vite exits with.
        """
        return self.invoked("preview", "--open", capture=False).returncode
