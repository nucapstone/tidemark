"""
Publish complete directories with a single namespace operation on macOS
and Linux.
"""

from collections.abc import Callable, Iterator
from contextlib      import ExitStack, contextmanager
from contextvars     import ContextVar
from ctypes          import CDLL, get_errno
from fcntl           import LOCK_EX, flock
from json            import dumps, loads
from os              import O_DIRECTORY, O_NOFOLLOW, O_RDONLY, close, fsencode, fstat, fsync, open as os_open
from os              import stat_result, strerror
from os.path         import samestat
from pathlib         import Path
from shutil          import copytree, rmtree
from sys             import platform
from tempfile        import NamedTemporaryFile, TemporaryDirectory, mkdtemp
from threading       import local

from tidemark.sources.storage.shipped import Worktrees
from tidemark.sources.storage.store   import Store

type Stage = Callable[[Path], Path]


HELD = local()


@contextmanager
def locked(directory: Path) -> Iterator[None]:
    """
    Hold the directory inode, including while files inside it are replaced.
    """
    target      = lock_target(directory)
    directories = getattr(HELD, "directories", set())
    if target in directories:
        yield
        return
    flags = O_RDONLY | O_DIRECTORY | O_NOFOLLOW
    if target == directory:
        descriptor = os_open(directory, flags)
    else:
        parent = os_open(target.parent, flags)
        try:
            descriptor = os_open(target.name, flags, dir_fd=parent)
        finally:
            close(parent)
    try:
        flock(descriptor, LOCK_EX)
        if target != directory and not samestat(directory.stat(), fstat(descriptor)):
            raise PermissionError(f"Data root changed while locking {directory}")
        HELD.directories = directories | {target}
        yield
    finally:
        HELD.directories = directories
        close(descriptor)


def exchange(live: Path, staged: Path):
    """
    Swap two existing names without discarding the displaced entry.
    """
    libc = CDLL(None, use_errno=True)
    if platform == "darwin":
        # RENAME_SWAP
        status = libc.renamex_np(fsencode(staged), fsencode(live), 2)
    else:
        # AT_FDCWD, RENAME_EXCHANGE
        status = libc.renameat2(-100, fsencode(staged), -100, fsencode(live), 2)
    if status:
        error = get_errno()
        raise OSError(error, strerror(error), live)


def inventory(directory: Path) -> dict[Path, tuple[int, ...]]:
    """
    Capture revisions below a directory, including nested replacements.
    """
    if not directory.exists(follow_symlinks=False):
        return {}
    return {path: version(path.lstat()) for path in (directory, *directory.rglob("*"))}


def lock_target(directory: Path) -> Path:
    """
    Only the installed worktree's data link may name the clone's shared
    directory. Keep the expected path literal so a redirected store fails.
    """
    if directory.name != "data" or not directory.is_symlink():
        return directory

    checkout = Store.repository()
    trees    = Worktrees.read(checkout)
    shared   = trees.root / ".store" / "data"
    if (
        directory       != checkout / "data"
        or checkout not in trees.paths
        or directory.resolve(strict=True) != shared
    ):
        raise PermissionError(f"Refusing linked data root {directory}")
    return shared


def publish(live: Path, staged: Path):
    """
    Exchange existing trees atomically, leaving the old one at the staging
    path.
    """
    if not live.exists(follow_symlinks=False):
        staged.replace(live)
        return
    if not live.is_dir(follow_symlinks=False):
        raise ValueError(f"Refusing to replace {live}")
    exchange(live, staged)


def recover(journal: Path):
    """
    Roll back only installed candidates. A second interruption can resume
    from the same journal because each restored inode differs from its
    candidate. After commit, only backup cleanup remains.
    """
    committed = journal.with_name("committed.json")
    if committed.is_file():
        journal = committed
    elif not journal.is_file():
        return
    entries = loads(journal.read_bytes())
    for name, folder, device, inode, existed in reversed(entries):
        path      = Path(name)
        candidate = Path(folder, path.name)
        backup    = candidate.parent
        if (
            backup.parent != path.parent
            or not backup.name.startswith(f".{path.name}.")
            or backup.is_symlink()
        ):
            raise ValueError(f"Invalid publication backup for {path}")
        if journal == committed or not path.exists(follow_symlinks=False):
            continue
        info = path.lstat()
        if (info.st_dev, info.st_ino) != (device, inode):
            continue
        if not existed:
            path.rename(candidate)
        elif path.is_dir(follow_symlinks=False):
            exchange(path, candidate)
        else:
            candidate.with_name("previous").rename(path)
    for _, folder, *_ in entries:
        if Path(folder).exists(follow_symlinks=False):
            rmtree(folder)
    journal.unlink()


@contextmanager
def mutation(directory: Path) -> Iterator[None]:
    """
    Satellite seeds, samples, and whole-tree refreshes share the stable
    parent of the satellite tree, even when a level is exchanged.
    """
    for root in (directory, *directory.parents):
        if root.name == "swot" and root.parent.name == "data":
            with locked(root.parent):
                yield
            return
    yield


@contextmanager
def refreshing(
    directory : Path,
    *,
    keep      : bool | Callable[[], bool] = True
) -> Iterator[Path]:
    """
    Build a private sibling. Reject a concurrent replacement before
    committing.
    """
    directory.parent.mkdir(exist_ok=True, parents=True)
    with mutation(directory), TemporaryDirectory(
        dir    = directory.parent,
        prefix = f".{directory.name}."
    ) as staging:
        staged = Path(staging, directory.name)
        if directory.is_symlink():
            raise ValueError(f"Refusing to refresh linked directory {directory}")
        before = inventory(directory)
        if before and (keep() if callable(keep) else keep):
            copytree(directory, staged, symlinks=True)
            for path in staged.rglob("*"):
                if path.is_symlink() and (
                    path.readlink().is_absolute()
                    or not path.resolve().is_relative_to(staged.resolve())
                ):
                    raise ValueError(f"Refusing external link {path}")
        else:
            staged.mkdir()
        yield staged
        with locked(directory.parent):
            if before != inventory(directory):
                raise RuntimeError(f"{directory} changed during refresh")
            publish(directory, staged)


PENDING = ContextVar[Stage | None]("publication", default=None)


def version(info: stat_result | None) -> tuple[int, ...] | None:
    """
    Identify a file revision without counting reads against it.
    """
    if info is None:
        return None
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


@contextmanager
def published() -> Iterator[Path]:
    """
    Serialize readers with commits across the checkout's tables, manifests,
    and recordings. Repair an interrupted commit before exposing any file.
    """
    journal = Store.cache("publications") / "pending.json"
    with locked(Store.repository()):
        recover(journal)
        yield journal


@contextmanager
def publication() -> Iterator[Stage]:
    """
    Record all undo information before the first install. Rename the journal
    to commit the complete set before discarding backups.
    """
    if current := PENDING.get():
        yield current
        return

    files: dict[Path, Path] = {}

    def stage(path: Path) -> Path:
        path = path.absolute()
        if path not in files:
            path.parent.mkdir(exist_ok=True, parents=True)
            folder      = mkdtemp(dir=path.parent, prefix=f".{path.name}.")
            files[path] = Path(folder, path.name)
        return files[path]

    pending = False
    try:
        with PENDING.set(stage):
            yield stage
        if not files:
            return

        with published() as journal, ExitStack() as stack:
            for directory in sorted({path.parent for path in files}):
                stack.enter_context(locked(directory))

            entries = []
            backups = {}
            for path, candidate in files.items():
                info   = candidate.lstat()
                exists = path.exists(follow_symlinks=False)
                if exists and not candidate.is_dir(follow_symlinks=False):
                    if not path.is_file(follow_symlinks=False):
                        raise ValueError(f"Refusing to replace {path}")
                    backups[path] = candidate.with_name("previous")
                entries.append(
                    (
                        str(path),
                        str(candidate.parent),
                        info.st_dev, info.st_ino, exists
                    )
                )

            journal.parent.mkdir(exist_ok=True, parents=True)
            committed = journal.with_name("committed.json")
            pending   = True
            try:
                with NamedTemporaryFile(delete=False, dir=journal.parent) as stream:
                    stream.write(dumps(entries).encode())
                    stream.flush()
                    fsync(stream.fileno())
                    Path(stream.name).replace(journal)
                for path, backup in backups.items():
                    backup.hardlink_to(path)
                for path, candidate in files.items():
                    if candidate.is_dir(follow_symlinks=False):
                        publish(path, candidate)
                    else:
                        candidate.replace(path)
                journal.rename(committed)
            finally:
                recover(journal)
                pending = journal.exists() or committed.exists()
    finally:
        if not pending:
            for candidate in files.values():
                if candidate.parent.exists(follow_symlinks=False):
                    rmtree(candidate.parent)
