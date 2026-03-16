"""Shared fixtures for python-calculations tests."""

import sys
from pathlib import Path
from unittest.mock import patch

import pytest

# Make the calculations package importable
_pkg_root = (
    Path(__file__).resolve().parent.parent.parent.parent
    / "albedo-automations-infra"
    / "packages"
    / "shared"
    / "python-calculations"
)
sys.path.insert(0, str(_pkg_root))

FIXTURES_DIR = Path(__file__).resolve().parent.parent.parent / "fixtures"


def load_fixture(name: str):
    import json
    return json.loads((FIXTURES_DIR / name).read_text())


@pytest.fixture(autouse=True)
def _no_supabase():
    """Prevent any real Supabase connections during unit tests."""
    with patch("calculations.quote_helpers._supabase_client", None):
        yield
