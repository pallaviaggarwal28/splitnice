from datetime import datetime
from enum import Enum
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from uuid import UUID
from app.model.user import UserDetails

class SPLIT_STRATEGY(str, Enum):
    EQUAL = "Equal"
    EXACT = "Exact"
    PERCENT = "Percent"

class ExpenseBase(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    description: str = Field(min_length=1)
    amount: float = Field(gt=0)
    paid_by: str
    strategy: SPLIT_STRATEGY
    participants: list[str] = []
    amount_owned_per_participant: dict[str, float] = {}   # typed, not bare `dict`    

class CreateExpenseRequest(ExpenseBase):
    pass 

class UpdateExpenseRequest(ExpenseBase):
    """id comes from the URL path, not the body. created_by/created_date are server-owned."""
    pass

class ExpenseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    id: UUID
    description: str
    paid_by: str
    amount: float
    strategy: str
    created_date: datetime
    updated_date: datetime
    created_by: str
    updated_by: str
    amount_owned_per_participant: dict[str, float]

class SettleUpExpense(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    from_user: str = Field(..., description="Email of user who owes money")
    to_user: str = Field(..., description="Email of user who is owed money")
    amount: float = Field(gt=0, description="Amount to settle (must be positive)")

class SettleUpResponse(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
    message: str
    from_user: str
    to_user: str
    settled_amount: float
    success: bool

class BalanceDetailsResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True, alias_generator=to_camel, populate_by_name=True)
    balance_amount_per_user: dict    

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
