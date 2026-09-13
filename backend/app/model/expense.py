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
    balances and settled pairs are pruned from it, so a client-side lookup table
    would have no entry for someone who has settled up and left - while the expense
    history still references them forever.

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
