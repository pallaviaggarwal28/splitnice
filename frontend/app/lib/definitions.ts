/**
 * A monetary amount, always as a string - "33.33", "34", "-12.50".
 *
 * The backend sends money as a JSON string on purpose. A JSON number is an IEEE
 * double in the browser, which cannot represent 0.1 exactly, so parsing money into
 * `number` would reintroduce on the client the rounding drift the backend was
 * rewritten to eliminate. The string is the exact value; format it with
 * `formatMoney` and do arithmetic with the minor-unit helpers in lib/money-utils.
 */
export type Money = string;

/**
 * Supported currencies, mirroring the backend's closed set.
 *
 * Deliberately not open ISO 4217: the code keys the balance sheet, so a value the
 * backend does not recognise would create a balance that can never be settled.
 */
export enum Currency {
  SEK = "SEK",
  EUR = "EUR",
  USD = "USD",
  GBP = "GBP",
  INR = "INR",
  AED = "AED",
  JPY = "JPY",
  NOK = "NOK",
  ISK = "ISK",
  DKK = "DKK",
  CAD = "CAD",
  AUD = "AUD",
}

export const DEFAULT_CURRENCY = Currency.SEK;

/** Order shown in the currency picker: the default first, then alphabetical. */
export const CURRENCY_OPTIONS: Currency[] = [
  DEFAULT_CURRENCY,
  ...Object.values(Currency)
    .filter((code) => code !== DEFAULT_CURRENCY)
    .sort(),
];

/**
 * What kind of spending an expense was, mirroring the backend's closed set.
 *
 * Purely for reporting: a category never affects the split, the balances or
 * settlement, so re-categorising an expense cannot move any money.
 *
 * Duplicated from the backend rather than fetched, for the same reason Currency is.
 * The wording and icon for each code are presentation and live in
 * app/ui/expenses/category-meta.ts, which no API could supply an icon for anyway.
 */
export enum ExpenseCategory {
  FOOD_AND_DRINK = "FOOD_AND_DRINK",
  GROCERIES = "GROCERIES",
  TRANSPORT = "TRANSPORT",
  ACCOMMODATION = "ACCOMMODATION",
  ENTERTAINMENT = "ENTERTAINMENT",
  SHOPPING = "SHOPPING",
  UTILITIES = "UTILITIES",
  RENT = "RENT",
  HEALTH = "HEALTH",
  OTHER = "OTHER",
}

/** Uncategorised, matching the backend's column default. */
export const DEFAULT_CATEGORY = ExpenseCategory.OTHER;

/**
 * Order shown in the category picker. Declaration order, with "Other" forced last:
 * it is the fallback, so it should not sit in the middle of real choices.
 */
export const CATEGORY_OPTIONS: ExpenseCategory[] = [
  ...Object.values(ExpenseCategory).filter((code) => code !== DEFAULT_CATEGORY),
  DEFAULT_CATEGORY,
];

export enum UserNotificationKind {
  EXPENSE_CREATED = 'EXPENSE_CREATED',
  EXPENSE_UPDATED = 'EXPENSE_UPDATED',
  EXPENSE_DELETED = 'EXPENSE_DELETED',
  SETTLED_UP = 'SETTLED_UP',
  GROUP_MEMBER_ADDED = 'GROUP_MEMBER_ADDED',
  GROUP_MEMBER_REMOVED = 'GROUP_MEMBER_REMOVED',
  GROUP_ARCHIVED = 'GROUP_ARCHIVED'
}

export type UserNotificationData = {
  id: string;
  kind: UserNotificationKind;
  actor: ParticipantSummary;
  expenseId: string | null;
  groupId: string | null;
  subject: string | null;
  amount: Money | null;
  currency: Currency | null;
  isRead: boolean;
  createdDate: string;
}
export type UserNotificationList = {
  userNotifications: UserNotificationData[];
  unreadCount: number
}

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

export enum ActionNotificationCategory {
  PASSWORD_UPDATED = 'PASSWORD_UPDATED',
  ACCOUNT_REACTIVATED = 'ACCOUNT_REACTIVATED',
  SIGNUP_SUCCESS = 'SIGNUP_SUCCESS',
  ACCOUNT_DEACTIVATED = 'ACCOUNT_DEACTIVATED',
  SESSION_EXPIRED = 'SESSION_EXPIRED',
  BALANCE_SETTLED = 'BALANCE_SETTLED',
  EXPENSE_DELETED = 'EXPENSE_DELETED',
}

export const ACTION_NOTIFICATION_CONFIG = {
  [ActionNotificationCategory.PASSWORD_UPDATED]: {
    type: 'success' as const,
    message: 'Your password has been updated successfully.',
  },
  [ActionNotificationCategory.ACCOUNT_REACTIVATED]: {
    type: 'success' as const,
    message: 'Your account has been reactivated. Please log in with your new password.',
  },
  [ActionNotificationCategory.SIGNUP_SUCCESS]: {
    type: 'success' as const,
    message: 'Your account has been created. Please log in to continue.',
  },
  [ActionNotificationCategory.ACCOUNT_DEACTIVATED]: {
    type: 'info' as const,
    message: 'Your account has been deactivated.',
  },
  [ActionNotificationCategory.SESSION_EXPIRED]: {
    type: 'warning' as const,
    message: 'Your session has expired or could not be found. Please log in again.',
  },
  [ActionNotificationCategory.BALANCE_SETTLED]: {
    type: 'success' as const,
    message: 'Settlement recorded. Your balances have been updated.',
  },
  [ActionNotificationCategory.EXPENSE_DELETED]: {
    type: 'success' as const,
    message: 'Expense deleted.',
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
  balanceAmountPerUser: BalancePerUser;
  participants: ParticipantSummary[];
}

/**
 * Balances keyed by counterparty, then by currency.
 *
 * Currencies never net against one another: owing someone 100 SEK while they owe you
 * 10 EUR is two open debts, not one converted balance, and each is settled in its own
 * right. A positive amount means that user owes the viewer.
 */
export type BalancePerUser = {
  [userId: string]: { [currency: string]: Money }
}

/**
 * One counterparty's balance in one currency - the unit that is actually settled.
 *
 * A flattened slice of BalancePerUser, which nests currency under user. Shared rather
 * than local because the balance list and the settle-up flow must agree on exactly
 * what a single settleable debt is.
 */
export type CurrencyBalance = {
  currency: Currency;
  amountOwed: Money;
}

/** The three dashboard totals, for a single currency. */
export type CurrencyBalanceSummary = {
  currency: Currency;
  totalBalanceAmount: Money;
  amountOwedToMe: Money;
  amountIOwe: Money;
}

/** One entry per currency the user currently has a live balance in. */
export type FinalBalance = {
  balances: CurrencyBalanceSummary[];
}

export type ExpenseDetails = {
  id: string;
  amount: Money;
  currency: Currency;
  category: ExpenseCategory;
  description: string;
  paidById: string;
  strategy: string;
  amountOwnedPerParticipant: ExpenseOwnedPerParticipant;
  createdDate: string;
  createdById: string;
  updatedDate: string;
  updatedById: string;
  participants: ParticipantSummary[];
  groupId?: string | null;
  groupName?: string | null;
  /**
   * The group has been archived, which freezes its ledger: the backend refuses to
   * create, change or delete any expense filed under it. Archiving is only allowed
   * once every member is mutually settled, and editing or deleting an expense would
   * reverse its balance deltas while the settlements that cleared them remain.
   */
  groupArchived?: boolean;
}

/** Keyed by user id. */
export type ExpenseOwnedPerParticipant = {
  [userId: string]: Money
}

/**
 * The body sent to create or update an expense, mirroring the backend's
 * CreateExpenseRequest / UpdateExpenseRequest.
 *
 * Spelled out rather than typed as `{}` so that omitting `currency` is a compile
 * error. An expense is denominated in one currency and never converted, so a missing
 * one would silently fall back to the backend's default and misfile the whole expense.
 *
 * `amountOwnedPerParticipant` is empty for an equal split, which the backend allocates
 * itself from the total.
 */
export type SaveExpenseRequest = {
  description: string;
  amount: Money;
  currency: Currency;
  paidById: string;
  strategy: SplitStrategy;
  participants: string[];
  amountOwnedPerParticipant: ExpenseOwnedPerParticipant;
  groupId?: string | null;
}

export enum SplitStrategy {
  EQUAL = "Equal",
  EXACT = "Exact",
  PERCENT = "Percent",
}

export type ExpenseFormState = {
  description?: string[];
  amount?: string[];
  currency?: string[];
  category?: string[];
  participants?: string[];
  strategy?: string[];
  paidById?: string[];
  groupId?: string[];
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
  settledAmount: Money;
  currency: Currency;
  success: boolean;
};

/**
 * What the signed-in user spent in one category, in one currency.
 *
 * `total` is the user's own share of the expenses, not what they paid out: paying for
 * a table of six is cash flow rather than consumption, and crediting the whole bill to
 * whoever held the card would describe the wrong person's spending.
 */
export type CategorySpend = {
  category: ExpenseCategory;
  currency: Currency;
  total: Money;
  expenseCount: number;
};

/**
 * A spending breakdown over a range of days.
 *
 * Split by currency as well as by category, and never summed across currencies:
 * adding 500 SEK to 300 EUR needs an exchange rate, and the app applies none anywhere
 * else - a debt is settled in the currency it arose in.
 *
 * Dates are plain calendar days (YYYY-MM-DD) rather than instants, because the range
 * is a question about a calendar and the stored timestamps carry no zone.
 */
export type SpendByCategory = {
  fromDate: string;
  toDate: string;
  totalsPerCurrency: Partial<Record<Currency, Money>>;
  breakdown: CategorySpend[];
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
  totalTransactionAmount: Money;
  amountOwedChange: Money;
  totalBalanceToBeSettled: Money;
  paidBy?: ParticipantSummary | null;
  settledBy?: ParticipantSummary | null;
}

/**
 * The running account between two users in one currency.
 *
 * Statements are kept per currency rather than interleaved: a running balance is
 * only meaningful within a single currency, so mixing them would produce a column
 * that does not add up.
 */
export type CurrencyStatement = {
  currency: Currency;
  balanceToSettle: Money;
  totalShareToPay: Money;
  totalSettledAmount: Money;
  entries: StatementEntry[];
}

export type SettlementHistory = {
  otherUser: ParticipantSummary;
  statements: CurrencyStatement[];
}

/**
 * A warning that an expense about to be changed or deleted has already been settled.
 *
 * `balanceAfterRemoval` is signed from the viewer's perspective - positive means the
 * other person would owe them - so the UI can state the consequence rather than just
 * flagging that there is one.
 */
export type SettlementImpactEntry = {
  user: ParticipantSummary;
  settledAmount: Money;
  currentBalance: Money;
  balanceAfterRemoval: Money;
}

export type SettlementImpact = {
  currency: Currency;
  entries: SettlementImpactEntry[];
}

/**
 * Groups.
 *
 * A group scopes which expenses are *shown* together; it does not scope balances.
 * What one person owes another is a single number across every group and one-off
 * expense between them, so settling up clears the debt rather than one group's share
 * of it. The UI must never present a per-group balance.
 */
export enum GroupRole {
  ADMIN = "admin",
  MEMBER = "member",
}

export type GroupMemberSummary = {
  user: ParticipantSummary;
  role: GroupRole;
  joinedAt: string;
}

export type GroupDetails = {
  id: string;
  name: string;
  description: string | null;
  createdById: string;
  createdDate: string;
  // Set once the group is wound up. An archived group is read-only, and only an admin
  // may archive it - and only once everyone in it is mutually settled.
  archivedAt: string | null;
  members: GroupMemberSummary[];
  /** Whether the current user may manage membership. */
  isAdmin: boolean;
}

/** Lightweight shape for the group list, without the full member records. */
export type GroupSummary = {
  id: string;
  name: string;
  description: string | null;
  memberCount: number;
  archivedAt: string | null;
  createdDate: string;
}

export type CreateGroupRequest = {
  name: string;
  description?: string | null;
  // At least one other person: the creator is added implicitly as an admin, so a
  // group needs one more to be a shared context rather than a private list.
  memberIds: string[];
}

/**
 * Deliberately name and description only.
 *
 * Membership is not a value that can be overwritten: removing someone requires admin
 * rights, leaving requires being settled with every current member, an admin must
 * archive before leaving, and removal is soft so past expenses keep rendering.
 * Replacing a member array would bypass all of that, so joining and leaving have their
 * own endpoints instead.
 */
export type UpdateGroupRequest = {
  name: string;
  description?: string | null;
}

export type AddGroupMembersRequest = {
  memberIds: string[];
}

export type GroupFormState = {
  name?: string[];
  description?: string[];
  memberIds?: string[];
  error?: string;
  // Same meaning as ExpenseFormState's: 'validation' - fields are wrong; 'rejected' -
  // the backend refused a well-formed request, e.g. the group is not yet settled;
  // 'fatal' - the request could not be completed at all.
  errorType?: 'validation' | 'rejected' | 'fatal';
};
