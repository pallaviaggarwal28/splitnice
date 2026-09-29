/**
 * Money formatting and arithmetic.
 *
 * Money arrives from the backend as a *string* - "33.33", "34" - never a number.
 * A JSON number is an IEEE double, which cannot represent 0.1 exactly, so parsing
 * money into `number` would reintroduce on the client exactly the rounding drift
 * the backend was rewritten to eliminate. These helpers keep the string form and do
 * every comparison and sum in integer minor units, where the values are exact.
 *
 * Currencies also differ in how many decimal places they are payable in: JPY and ISK
 * have none, so a flat two-decimal round would invent precision nobody can pay.
 */
import { Money } from './definitions';

/**
 * Decimal places a currency is actually payable in.
 *
 * Read from Intl rather than hardcoded, so the zero-decimal currencies are handled
 * without a second registry that could drift from the backend's. Falls back to 2 for
 * a code Intl does not recognise.
 */
export const currencyFractionDigits = (currency: string): number => {
  try {
    return (
      Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .minimumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
};

/**
 * The amount alone, rounded to the places the currency is payable in.
 *
 * Unparseable input is passed through untouched rather than rendered as NaN, so a
 * display bug never presents itself to the user as a corrupt balance.
 */
export const formatAmount = (
  amount: Money,
  currency: string,
  locale: string = 'sv-SE',
): string => {
  const value = Number(amount);
  if (!Number.isFinite(value)) return String(amount);

  const digits = currencyFractionDigits(currency);
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
};

/**
 * Render an amount with its currency, as "SEK 1 234,56" or "JPY 34".
 *
 * The ISO code leads, and is placed by hand rather than by Intl's `currencyDisplay`,
 * because Intl puts it before or after depending on locale - so the same balance
 * would read differently to two users. Only the number itself is localised.
 */
export const formatMoney = (
  amount: Money,
  currency: string,
  locale: string = 'sv-SE',
): string => `${currency} ${formatAmount(amount, currency, locale)}`;

/**
 * An amount as an integer number of minor units - 33.33 SEK becomes 3333.
 *
 * Every comparison and sum here goes through this, because integers are exact where
 * decimal fractions are not. Returns NaN for anything unparseable.
 */
export const toMinorUnits = (amount: Money | number, currency: string): number => {
  const value = Number(amount);
  if (!Number.isFinite(value)) return NaN;
  return Math.round(value * 10 ** currencyFractionDigits(currency));
};

/** Back from minor units to the canonical string form. */
export const fromMinorUnits = (minorUnits: number, currency: string): Money => {
  const digits = currencyFractionDigits(currency);
  return (minorUnits / 10 ** digits).toFixed(digits);
};

/** Plain "33.33" for a form input: no grouping separators, always a dot. */
export const toAmountInputValue = (amount: Money, currency: string): string => {
  const minorUnits = toMinorUnits(amount, currency);
  return Number.isNaN(minorUnits) ? '' : fromMinorUnits(minorUnits, currency);
};

/**
 * Whether an amount is exactly zero, meaning settled.
 *
 * With exact arithmetic on both sides there is no tolerance to apply: a balance is
 * either zero or it is an open debt.
 */
export const isZeroMoney = (amount: Money, currency: string): boolean =>
  toMinorUnits(amount, currency) === 0;

export const isNegativeMoney = (amount: Money, currency: string): boolean =>
  toMinorUnits(amount, currency) < 0;

/** Magnitude without the sign, for rows that show direction with words or colour. */
export const absMoney = (amount: Money, currency: string): Money =>
  fromMinorUnits(Math.abs(toMinorUnits(amount, currency)), currency);

export const negateMoney = (amount: Money, currency: string): Money =>
  fromMinorUnits(-toMinorUnits(amount, currency), currency);

/** Exact sum of amounts that are all in the same currency. */
export const sumMoney = (amounts: Money[], currency: string): Money =>
  fromMinorUnits(
    amounts.reduce((total, amount) => total + toMinorUnits(amount, currency), 0),
    currency,
  );

export const subtractMoney = (a: Money, b: Money, currency: string): Money =>
  fromMinorUnits(toMinorUnits(a, currency) - toMinorUnits(b, currency), currency);

/** -1, 0 or 1, for sorting and for comparing an input against a balance. */
export const compareMoney = (a: Money, b: Money, currency: string): number =>
  Math.sign(toMinorUnits(a, currency) - toMinorUnits(b, currency));
