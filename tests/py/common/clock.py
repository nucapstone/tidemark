"""
Holds `NOON`, the instant a case reading the wall clock holds it at through
the `dated` fixture, at noon UTC so the day it falls on is the same in every
time zone a run sits in.
"""

from datetime import UTC, datetime

NOON = datetime(2026, 7, 2, 12, tzinfo=UTC)
