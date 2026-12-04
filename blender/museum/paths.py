"""Safe file paths: every file the build reads or writes stays in the repository."""

import os
import re

REPO_ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))

# Same pattern as the ids of the museum data (src/data/schema.ts).
ID_PATTERN = re.compile(r'^[a-z0-9]+(?:-[a-z0-9]+)*$')


def contained(path, base=REPO_ROOT):
    """Absolute, resolved `path`, refused if it leaves `base`."""
    base = os.path.realpath(base)
    resolved = os.path.realpath(os.path.abspath(path))
    if os.path.commonpath([resolved, base]) != base:
        raise ValueError(f'path outside {base}: {path}')
    return resolved


def data_file(base, file_id, ext='.json'):
    """File named after a data id, inside `base`."""
    if not isinstance(file_id, str) or not ID_PATTERN.match(file_id):
        raise ValueError(f'invalid id: {file_id!r}')
    return contained(os.path.join(base, file_id + ext), base)
