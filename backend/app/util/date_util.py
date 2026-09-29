"""
Date helpers for report windows.

Timestamp columns here are `timestamp without time zone`, written by the database's
own clock, so a stored value carries no offset and cannot honestly be converted
between zones after the fact.

Report bounds are therefore plain calendar dates, widened to cover the whole of those
days. Accepting instants instead would imply a time zone the data does not record,
and "spending in September" is a question about a calendar, not about an instant.
"""
from datetime import date, datetime, time, timedelta

# A full year: long enough to show seasonal spending, and it bounds the scan rather
# than walking the user's entire history whenever no range is given.
DEFAULT_REPORT_WINDOW_DAYS = 365


def start_of_day(day: date) -> datetime:
    """The first instant of `day`, naive so it compares against the columns as stored."""
    return datetime.combine(day, time.min)


def end_of_day(day: date) -> datetime:
    """
    The last representable instant of `day`.

    An inclusive upper bound rather than midnight of the next day, so a range ending
    "today" takes in everything recorded today and nothing at all from tomorrow.
    """
    return datetime.combine(day, time.max)


def default_report_window(today: date | None = None) -> tuple[date, date]:
    """The trailing twelve months, ending today. `today` is injectable for tests."""
    end = today or date.today()
    return end - timedelta(days=DEFAULT_REPORT_WINDOW_DAYS), end
