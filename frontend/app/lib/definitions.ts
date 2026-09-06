export type BasicUserDetails = {
  name: string;
  email: string
}

export enum ProfileStatus {
  ACTIVE = "active",
  DEACTIVATED_RECOVERABLE = "deactivated_recoverable",
  DEACTIVATED_EXPIRED = "deactivated_expired",
}

export enum UpdatePasswordMode {
  RESET = "reset",
  FORGOT = "forgot",
  REACTIVATE = "reactivate",
}

export type ProfileDetails = {
  name: string;
  email: string;
  createdDate: string;
  isActive: boolean;
  deletedAt?: string | null;
  status: ProfileStatus;
  daysRemaining?: number | null;
}

export type BalanceAmountDetails = {
  balanceAmountPerUser: ExpenseOwnedPerParticipant;
}

export type FinalBalance = {
  totalBalanceAmount: number;
  amountOwedToMe: number;
  amountIOwe: number;
}

export type ExpenseDetails = {
  id: string;
  amount: number;
  description: string;
  paidBy: string;
  strategy: string;
  amountOwnedPerParticipant: ExpenseOwnedPerParticipant;
  createdDate: string;
  createdBy: string;
  updatedDate: string;
  updatedBy: string;
}

export type ExpenseOwnedPerParticipant = {
  [key: string]: number
}

export enum SplitStrategy {
  EQUAL = "Equal",
  EXACT = "Exact",
  PERCENT = "Percent",
}

export type ExpenseFormState = {
  description?: string[];
  amount?: string[];
  participants?: string[];
  strategy?: string[];
  paidBy?: string[];
  amountOwnedPerParticipant?: string[];
  success?: boolean;
  error?: string;
  errorType?: 'validation' | 'error';
};

export type PaginatedExpenseResponse = {
  expenses: ExpenseDetails[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
};

export type SettleUpResponse = {
  message: string;
  fromUser: string;
  toUser: string;
  settledAmount: number;
  success: boolean;
};
