export type BasicUserDetails = {
  id: string;
  name: string;
  email: string;
}

/**
 * Display information for a user referenced by an expense or balance sheet.
 *
 * The backend denormalises this into every payload that references a user, because
 * the participants list is derived from *current* balances and settled pairs are
 * pruned from it - so a counterparty who has settled up and left would be missing
 * from a client-side lookup, while the expense history still references them.
 *
 * `email` is null for a retired account: the address has been released and may now
 * belong to a different person.
 */
export type ParticipantSummary = {
  id: string;
  name: string;
  email: string | null;
  isRetired: boolean;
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

export enum NotificationCategory {
  PASSWORD_UPDATED = 'PASSWORD_UPDATED',
  ACCOUNT_REACTIVATED = 'ACCOUNT_REACTIVATED',
  SIGNUP_SUCCESS = 'SIGNUP_SUCCESS',
  ACCOUNT_DEACTIVATED = 'ACCOUNT_DEACTIVATED',
  SESSION_EXPIRED = 'SESSION_EXPIRED',
  BALANCE_SETTLED = 'BALANCE_SETTLED',
}

export const NOTIFICATION_CONFIG = {
  [NotificationCategory.PASSWORD_UPDATED]: {
    type: 'success' as const,
    message: 'Your password has been updated successfully.',
  },
  [NotificationCategory.ACCOUNT_REACTIVATED]: {
    type: 'success' as const,
    message: 'Your account has been reactivated. Please log in with your new password.',
  },
  [NotificationCategory.SIGNUP_SUCCESS]: {
    type: 'success' as const,
    message: 'Your account has been created. Please log in to continue.',
  },
  [NotificationCategory.ACCOUNT_DEACTIVATED]: {
    type: 'info' as const,
    message: 'Your account has been deactivated.',
  },
  [NotificationCategory.SESSION_EXPIRED]: {
    type: 'warning' as const,
    message: 'Your session has expired or could not be found. Please log in again.',
  },
  [NotificationCategory.BALANCE_SETTLED]: {
    type: 'success' as const,
    message: 'Settlement recorded. Your balances have been updated.',
  },
} as const;

export type ProfileDetails = {
  id: string;
  name: string;
  email: string;
  createdDate: string;
  isActive: boolean;
  deletedAt?: string | null;
  status: ProfileStatus;
  daysRemaining?: number | null;
  gracePeriodDays: number;
}

export type BalanceAmountDetails = {
  balanceAmountPerUser: ExpenseOwnedPerParticipant;
  participants: ParticipantSummary[];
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
  paidById: string;
  strategy: string;
  amountOwnedPerParticipant: ExpenseOwnedPerParticipant;
  createdDate: string;
  createdById: string;
  updatedDate: string;
  updatedById: string;
  participants: ParticipantSummary[];
}

/** Keyed by user id. */
export type ExpenseOwnedPerParticipant = {
  [userId: string]: number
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
  paidById?: string[];
  amountOwnedPerParticipant?: string[];
  success?: boolean;
  error?: string;
  // 'validation' - fields are wrong; 'rejected' - the backend refused a well-formed
  // request, e.g. a business rule; 'fatal' - the request could not be completed at
  // all. Only 'fatal' discards what the user typed, because only then is retyping it
  // the fastest way forward.
  errorType?: 'validation' | 'rejected' | 'fatal';
};

export type PaginatedExpenseResponse = {
  expenses: ExpenseDetails[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
};

export type SettleUpResponse = {
  message: string;
  fromUser: ParticipantSummary;
  toUser: ParticipantSummary;
  settledAmount: number;
  success: boolean;
};

export type AuditAction =
  | 'signup'
  | 'login'
  | 'password_reset'
  | 'forgot_password'
  | 'deactivate_profile'
  | 'reactivate_profile'
  | 'permanent_delete'
  | 'retired'
  | 'update_name';

export type AuditLogEntry = {
  id: string;
  userId: string;
  action: AuditAction;
  details?: Record<string, unknown> | null;
  // ISO-8601 string: the backend's datetime is serialised to text over JSON.
  timestamp: string;
};

export type RecentActionHistory = {
  userId: string;
  lastLogin?: string | null;
  lastPasswordReset?: string | null;
  lastDeactivate?: string | null;
  lastReactivate?: string | null;
  recentActions: AuditLogEntry[];
};

export enum StatementEntryType {
  EXPENSE = "Expense",
  SETTLEMENT = "Settlement",
}

/**
 * One line of the running account between two users.
 *
 * `amountOwedChange` is signed from the viewing user's perspective: positive means the
 * other user came to owe them more. `totalBalanceToBeSettled` is the pairwise balance
 * after this line.
 */
export type StatementEntry = {
  entryType: StatementEntryType;
  id: string;
  description: string;
  date: string;
  /** Full expense amount, or the payment amount for a settlement. */
  totalTransactionAmount: number;
  amountOwedChange: number;
  totalBalanceToBeSettled: number;
  paidBy?: ParticipantSummary | null;
  settledBy?: ParticipantSummary | null;
}

export type SettlementHistory = {
  otherUser: ParticipantSummary;
  balanceToSettle: number;
  totalShareToPay: number;
  totalSettledAmount: number;
  entries: StatementEntry[];
}
