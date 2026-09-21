from datetime import datetime
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from uuid import UUID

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
    amount: float = Field(gt=0)
    paid_by_id: UUID
    strategy: SPLIT_STRATEGY
    participants: list[UUID] = []
    amount_owned_per_participant: dict[UUID, float] = {}

class CreateExpenseRequest(ExpenseBase):
    pass

class UpdateExpenseRequest(ExpenseBase):
    """id comes from the URL path, not the body. created_by/created_date are server-owned."""
    pass

class ExpenseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    id: UUID
    description: str
    amount: float
    strategy: str
    created_date: datetime
    updated_date: datetime
    paid_by_id: UUID
    created_by_id: UUID
    updated_by_id: UUID
    amount_owned_per_participant: dict[UUID, float]
    # Everyone referenced by this expense: the payer, the split keys, and whoever
    # created or last updated it. Lets the client render names with no extra call.
    participants: list[ParticipantSummary] = []

class SettleUpExpense(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    from_user_id: UUID = Field(..., description="Id of user who owes money")
    to_user_id: UUID = Field(..., description="Id of user who is owed money")
    amount: float = Field(gt=0, description="Amount to settle (must be positive)")

class SettleUpResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    message: str
    from_user: ParticipantSummary
    to_user: ParticipantSummary
    settled_amount: float
    success: bool

class BalanceDetailsResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    balance_amount_per_user: dict[UUID, float] = {}
    participants: list[ParticipantSummary] = []

class PaginatedExpenseResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    expenses: list[ExpenseResponse]
    total_count: int
    total_pages: int
    current_page: int

class FinalBalanceResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    total_balance_amount: float
    amount_owed_to_me: float
    amount_i_owe: float

class STATEMENT_ENTRY_TYPE(str, Enum):
    EXPENSE = "Expense"
    SETTLEMENT = "Settlement"

class StatementEntry(BaseModel):
    """
    One line of the running account between two users.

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
    total_transaction_amount: float
    amount_owed_change: float
    total_balance_to_be_settled: float
    # Present only for expenses.
    paid_by: ParticipantSummary | None = None
    # Present only for settlements: who recorded the payment.
    settled_by: ParticipantSummary | None = None

class SettlementHistoryResponse(BaseModel):
    """
    `total_share_to_pay` is netted from the requesting user's viewpoint - positive
    means the other user came to owe them. `total_settled_amount` is money that
    changed hands, which reads the same to both parties and is never negative.
    """
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    other_user: ParticipantSummary
    balance_to_settle: float
    total_share_to_pay: float
    total_settled_amount: float
    entries: list[StatementEntry] = []
