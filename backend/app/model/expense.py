from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from uuid import UUID

from app.model.category import CATEGORY, DEFAULT_CATEGORY
from app.model.currency import CURRENCY, DEFAULT_CURRENCY

"""
Expense API models.

Money is typed `Decimal` throughout and is serialised to JSON as a *string*, which
is Pydantic's default for Decimal. That is deliberate rather than incidental: a
JSON number is an IEEE double on the client, so emitting 0.1 as a number hands the
browser a value it cannot represent exactly. The string carries every digit, and the
client parses it once for display.
"""


class SPLIT_STRATEGY(str, Enum):
    EQUAL = "Equal"
    EXACT = "Exact"
    PERCENT = "Percent"

class ParticipantSummary(BaseModel):
    """
    Display information for a user referenced by an expense or balance sheet.

    Names are denormalised into every payload that references a user, rather than
    left for the client to look up. The participants list is derived from *current*
    balances and settled pairs are retained in it at zero, so a client-side lookup
    table would have no entry for someone who was pruned before zero retention -
    while the expense history still references them forever.

    `email` is None for a retired account: the address has been released and may now
    belong to someone else entirely.
    """
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    id: UUID
    name: str
    email: str | None = None
    is_retired: bool = False

class ExpenseBase(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    description: str = Field(min_length=1)
    amount: Decimal = Field(gt=0)
    # Defaulted rather than required, so a client that predates multi-currency keeps
    # working and its expenses land in the default currency.
    currency: CURRENCY = DEFAULT_CURRENCY
    # Reporting only - the category never affects the split, the balances or
    # settlement. Defaulted for the same reason as currency: categories arrived after
    # expenses did, and an older client that omits one should still succeed.
    category: CATEGORY = DEFAULT_CATEGORY
    paid_by_id: UUID
    strategy: SPLIT_STRATEGY
    participants: list[UUID] = []
    amount_owned_per_participant: dict[UUID, Decimal] = {}
    # Optional: an expense may be a one-off between two people rather than part of a
    # group. Membership of the group is validated server-side.
    group_id: UUID | None = None

class CreateExpenseRequest(ExpenseBase):
    pass

class UpdateExpenseRequest(ExpenseBase):
    """id comes from the URL path, not the body. created_by/created_date are server-owned."""
    pass

class ExpenseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    id: UUID
    description: str
    amount: Decimal
    currency: CURRENCY
    category: CATEGORY = DEFAULT_CATEGORY
    strategy: str
    created_date: datetime
    updated_date: datetime
    paid_by_id: UUID
    created_by_id: UUID
    updated_by_id: UUID
    amount_owned_per_participant: dict[UUID, Decimal]
    group_id: UUID | None = None
    # Denormalised so a client can label the expense without fetching the group.
    group_name: str | None = None
    # An archived group's ledger is frozen, so the client must stop offering edit and
    # delete for this expense. Sent here because the expense list is not otherwise
    # given the group's state.
    group_archived: bool = False
    # Everyone referenced by this expense: the payer, the split keys, and whoever
    # created or last updated it. Lets the client render names with no extra call.
    participants: list[ParticipantSummary] = []

class SettleUpExpense(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    from_user_id: UUID = Field(..., description="Id of user who owes money")
    to_user_id: UUID = Field(..., description="Id of user who is owed money")
    amount: Decimal = Field(gt=0, description="Amount to settle (must be positive)")
    # A payment settles a debt in the currency that debt is held in. Currencies are
    # never converted, so the settlement has to name which balance it clears.
    currency: CURRENCY = DEFAULT_CURRENCY

class SettleUpResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    message: str
    from_user: ParticipantSummary
    to_user: ParticipantSummary
    settled_amount: Decimal
    currency: CURRENCY
    success: bool

class BalanceDetailsResponse(BaseModel):
    """
    Pairwise balances, nested by currency.

    `{other_user_id: {currency: amount}}`. Positive means that user owes the caller.
    Currencies are listed separately and never netted against each other.
    """
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    balance_amount_per_user: dict[UUID, dict[str, Decimal]] = {}
    participants: list[ParticipantSummary] = []

class PaginatedExpenseResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    expenses: list[ExpenseResponse]
    total_count: int
    total_pages: int
    current_page: int

class CurrencyBalanceSummary(BaseModel):
    """Headline totals for one currency."""
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    currency: CURRENCY
    total_balance_amount: Decimal
    amount_owed_to_me: Decimal
    amount_i_owe: Decimal

class FinalBalanceResponse(BaseModel):
    """
    One summary per currency the user has a live balance in.

    A list rather than a single total: there is no meaningful sum across currencies
    without applying an exchange rate, and applying one would make a stored debt
    appear to change value as the market moves.
    """
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    balances: list[CurrencyBalanceSummary] = []

class STATEMENT_ENTRY_TYPE(str, Enum):
    EXPENSE = "Expense"
    SETTLEMENT = "Settlement"

class StatementEntry(BaseModel):
    """
    One line of the running account between two users, within a single currency.

    `amount_owed_change` is signed from the requesting user's perspective: positive
    means the other user came to owe them more. `total_balance_to_be_settled` is the
    pairwise balance after this line, so the last entry matches the stored balance.
    """
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    entry_type: STATEMENT_ENTRY_TYPE
    id: UUID
    description: str
    date: datetime
    # Full expense amount, or the payment amount for a settlement.
    total_transaction_amount: Decimal
    amount_owed_change: Decimal
    total_balance_to_be_settled: Decimal
    # Present only for expenses.
    paid_by: ParticipantSummary | None = None
    # Present only for settlements: who recorded the payment.
    settled_by: ParticipantSummary | None = None

class CurrencyStatement(BaseModel):
    """
    The running account between two users in one currency.

    `total_share_to_pay` is netted from the requesting user's viewpoint - positive
    means the other user came to owe them. `total_settled_amount` is money that
    changed hands, which reads the same to both parties and is never negative.
    """
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    currency: CURRENCY
    balance_to_settle: Decimal
    total_share_to_pay: Decimal
    total_settled_amount: Decimal
    entries: list[StatementEntry] = []

class SettlementHistoryResponse(BaseModel):
    """
    One statement per currency the two users have transacted in.

    Kept separate rather than interleaved: a running balance is only meaningful within
    a single currency, so mixing them would produce a column that does not add up.
    """
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    other_user: ParticipantSummary
    statements: list[CurrencyStatement] = []

class SettlementImpactEntry(BaseModel):
    """
    One counterparty who has settled with the viewer since this expense was recorded.

    `balance_after_removal` is what the pair's balance becomes if the expense's
    contribution is taken away - the number the warning quotes, so the user is told
    the consequence rather than just that there is one. Signed from the viewer's
    perspective: positive means the other person would owe them.
    """
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    user: ParticipantSummary
    settled_amount: Decimal
    current_balance: Decimal
    balance_after_removal: Decimal

class SettlementImpactResponse(BaseModel):
    """
    What removing an expense's contribution would do to balances that have since been
    settled.

    An expense and the payment that cleared it are not linked - a settlement moves the
    balance rather than paying off a specific row - so this cannot say "this expense
    was paid by that settlement". It reports only that money has changed hands over
    this pair since, which is enough to warn on and honest about what is known.
    """
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    currency: CURRENCY
    entries: list[SettlementImpactEntry] = []

class CategorySpend(BaseModel):
    """
    What one user spent in one category, in one currency.

    `total` is the user's own *share* of the expenses, not what they paid out. Paying
    for a table of six measures cash flow, not consumption, and would make whoever
    happens to hold the card look like the big spender.
    """
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    # The code only. Wording and iconography are presentation, and the client needs a
    # per-category map for icons regardless - sending a label as well would give UI
    # copy a second home and a way to disagree with itself.
    category: CATEGORY
    currency: CURRENCY
    total: Decimal
    expense_count: int

class SpendByCategoryResponse(BaseModel):
    """
    A spending breakdown for the signed-in user over a date range.

    Lives here rather than in user.py for the same reason BalanceDetailsResponse does:
    it is a report about expenses that happens to be scoped to a user, and the caller
    is always the bearer token, so it carries no user id.

    Split by currency as well as by category, and never summed across currencies.
    Adding 500 SEK to 300 EUR requires an exchange rate, and this application applies
    none anywhere else - a debt is settled in the currency it arose in - so inventing
    one here to make a prettier chart would be the only place that rule is broken.
    """
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    # Calendar dates, not instants: the range covers whole days in the database's own
    # clock, and labelling it with a time would imply a zone the data does not record.
    from_date: date
    to_date: date
    # Totals of `breakdown` per currency, so a client can render a percentage without
    # re-adding the rows and risking a different rounding than the server's.
    totals_per_currency: dict[CURRENCY, Decimal] = {}
    breakdown: list[CategorySpend] = []
