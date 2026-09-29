"""
Expense category registry.

A category answers "what kind of spending was this", while the description answers
"what exactly was it". They are separate fields on purpose: collapsing them would
either lose the specifics ("Food & Drink" tells you nothing about which restaurant)
or lose the grouping (free text cannot be aggregated).

The set is closed, and there is deliberately no free-text "other, please specify"
escape hatch. The whole value of a category is that it aggregates, and free text
does not: "Taxi", "taxi", "Cab" and "Uber" become four buckets in a report that is
supposed to have one. `OTHER` absorbs anything unusual, and the description is
already there to carry the detail.

Members are stored as stable UPPER_SNAKE codes rather than as their display text,
which is why this enum reads differently from `SPLIT_STRATEGY`. The code is
persisted on every expense row, so a label that lives in the data is a label that
cannot be reworded or translated without a data migration.

Wording and iconography are deliberately *not* here. The client needs a per-category
map to pick an icon, which no API can serialise, so it owns the presentation of a
category and the backend owns only its identity - the same division already in place
for `CURRENCY`.
"""
from enum import Enum


class CATEGORY(str, Enum):
    FOOD_AND_DRINK = "FOOD_AND_DRINK"
    GROCERIES = "GROCERIES"
    TRANSPORT = "TRANSPORT"
    ACCOMMODATION = "ACCOMMODATION"
    ENTERTAINMENT = "ENTERTAINMENT"
    SHOPPING = "SHOPPING"
    UTILITIES = "UTILITIES"
    RENT = "RENT"
    HEALTH = "HEALTH"
    OTHER = "OTHER"


# Uncategorised spending is the default rather than an error. Categories were added
# after expenses already existed, and requiring one would reject a request from any
# client that predates them - the same reasoning that defaults `currency`.
DEFAULT_CATEGORY = CATEGORY.OTHER


def coerce_category(value: "CATEGORY | str | None") -> CATEGORY:
    """Normalise a code to CATEGORY, raising ValueError on anything unsupported."""
    if value is None:
        return DEFAULT_CATEGORY
    if isinstance(value, CATEGORY):
        return value
    try:
        return CATEGORY(str(value).strip().upper())
    except ValueError as exc:
        raise ValueError(f"Unsupported category: {value!r}") from exc


def category_from_storage(value: "str | None") -> CATEGORY:
    """
    Read a category code off a stored row, falling back to OTHER.

    Lenient where `coerce_category` is strict, and deliberately so. Rejecting unknown
    input protects the data going in; rejecting data already in the table protects
    nothing, and would let one unrecognised row - a code retired in a later release,
    say - fail an entire expense list or spending report.
    """
    try:
        return coerce_category(value)
    except ValueError:
        return DEFAULT_CATEGORY
