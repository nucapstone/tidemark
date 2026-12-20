"""
Publish complete directories with a single namespace operation on macOS
and Linux.
"""

from collections.abc import Callable, Iterator
from contextlib      import ExitStack, contextmanager
from contextvars     import ContextVar
from ctypes          import CDLL, get_errno
from fcntl           import LOCK_EX, flock
from os              import O_DIRECTORY, O_NOFOLLOW, O_RDONLY, close, fsencode, open as os_open, stat_result, strerror
from pathlib         import Path
from shutil          import copytree
from sys             import platform
from tempfile        import TemporaryDirectory
from threading       import local

type Stage = Callable[[Path], Path]


HELD = local()


@contextmanager
def locked(directory: Path) -> Iterator[None]:
    """
    Hold the directory inode, including while files inside it are replaced.
    """
    directories = getattr(HELD, "directories", set())
    if directory in directories:
        yield
        return
    descriptor = os_open(directory, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
    try:
        flock(descriptor, LOCK_EX)
        HELD.directories = directories | {directory}
        yield
    finally:
        HELD.directories = directories
        close(descriptor)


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


def version(info: stat_result | None) -> tuple[int, ...] | None:
    """
    Identify a file revision without counting reads against it.
    """
    if info is None:
        return None
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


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
    with TemporaryDirectory(
        dir    = directory.parent,
        prefix = f".{directory.name}."
    ) as staging:
        staged = Path(staging, directory.name)
        if directory.is_symlink():
            raise ValueError(f"Refusing to refresh linked directory {directory}")
        before = directory.stat() if directory.exists() else None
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
            after = (
                directory.lstat() if directory.exists(follow_symlinks=False) else None
            )
            if version(before) != version(after):
                raise RuntimeError(f"{directory} changed during refresh")
            publish(directory, staged)


PENDING = ContextVar[Stage | None]("publication", default=None)


@contextmanager
def publication() -> Iterator[Stage]:
    """
    Stage all tables and provenance before installing any. Restore prior
    files on a failed commit.
    """
    if current := PENDING.get():
        yield current
        return

    files: dict[Path, Path] = {}
    with ExitStack() as stack:
        def stage(path: Path) -> Path:
            """
            Place a private candidate on the same filesystem as its
            destination.
            """
            path.parent.mkdir(exist_ok=True, parents=True)
            folder = stack.enter_context(
                TemporaryDirectory(dir=path.parent, prefix=f".{path.name}.")
            )
            files[path] = Path(folder, path.name)
            return files[path]

        with PENDING.set(stage):
            yield stage

        for directory in sorted({path.parent for path in files}):
            stack.enter_context(locked(directory))

        with ExitStack() as rollback:
            for path, candidate in files.items():
                if candidate.is_dir(follow_symlinks=False):
                    publish(path, candidate)
                    if candidate.exists(follow_symlinks=False):
                        rollback.callback(publish, path, candidate)
                    else:
                        rollback.callback(path.replace, candidate)
                    continue
                if path.exists(follow_symlinks=False):
                    if not path.is_file(follow_symlinks=False):
                        raise ValueError(f"Refusing to replace {path}")
                    backup = candidate.with_name("previous")
                    backup.hardlink_to(path)
                    rollback.callback(backup.replace, path)
                else:
                    rollback.callback(path.unlink, missing_ok=True)
                candidate.replace(path)
            rollback.pop_all()
