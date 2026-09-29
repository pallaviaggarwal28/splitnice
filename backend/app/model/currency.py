"""
Currency registry and money quantization.

Every monetary value in this application is a `Decimal`, never a float. Binary
floats cannot represent 0.1 exactly, so errors accumulate across splits and
settlements and a balance that should be zero never quite reaches it. The ledger
depends on exact zero, so the arithmetic has to be exact.

Currencies do not all have two decimal places. JPY and ISK are *zero exponent*:
one yen is the minor unit, and "1.50 yen" is not a representable amount. Rounding
those to two places would invent precision that cannot be paid, so every
quantization goes through `quantize_money`, which consults the registry rather
than assuming cents.
"""
from decimal import Decimal, ROUND_HALF_UP
from enum import Enum


class CURRENCY(str, Enum):
    """
    Supported currencies, as ISO 4217 codes.

    A closed set rather than open ISO 4217: the code is stored on every expense and
    settlement and keys the balance sheet, so an unrecognised value would create a
    balance bucket that can never be settled against.
    """
    SEK = "SEK"
    EUR = "EUR"
    USD = "USD"
    GBP = "GBP"
    INR = "INR"
    AED = "AED"
    JPY = "JPY"
    NOK = "NOK"
    ISK = "ISK"
    DKK = "DKK"
    CAD = "CAD"
    AUD = "AUD"


# Number of decimal places each currency is actually payable in, per ISO 4217.
# Anything absent from this map would be a currency we cannot round correctly, so
# lookups fail loudly instead of defaulting to 2.
CURRENCY_EXPONENT: dict[CURRENCY, int] = {
    CURRENCY.SEK: 2,
    CURRENCY.EUR: 2,
    CURRENCY.USD: 2,
    CURRENCY.GBP: 2,
    CURRENCY.INR: 2,
    CURRENCY.AED: 2,
    CURRENCY.JPY: 0,
    CURRENCY.NOK: 2,
    CURRENCY.ISK: 0,
    CURRENCY.DKK: 2,
    CURRENCY.CAD: 2,
    CURRENCY.AUD: 2,
}

DEFAULT_CURRENCY = CURRENCY.SEK

# Widest precision the database columns hold. Numeric(12, 2) covers every supported
# currency, including the zero-exponent ones, which simply store a .00 fraction.
MONEY_SCALE = 2


def coerce_currency(value: "CURRENCY | str") -> CURRENCY:
    """Normalise a code to CURRENCY, raising ValueError on anything unsupported."""
    if isinstance(value, CURRENCY):
        return value
    try:
        return CURRENCY(str(value).upper())
    except ValueError as exc:
        raise ValueError(f"Unsupported currency: {value!r}") from exc


def exponent_for(currency: "CURRENCY | str") -> int:
    """Decimal places this currency is payable in."""
    return CURRENCY_EXPONENT[coerce_currency(currency)]


def quantize_money(amount: Decimal, currency: "CURRENCY | str") -> Decimal:
    """
    Round an amount to the smallest unit its currency can actually be paid in.

    ROUND_HALF_UP rather than Python's default banker's rounding, because users
    expect 0.125 to become 0.13 and a ledger that rounds half to even is very hard
    to explain to the person who is a penny short.
    """
    places = exponent_for(currency)
    return Decimal(amount).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def zero(currency: "CURRENCY | str") -> Decimal:
    """The canonical zero for a currency, quantized to its exponent."""
    return quantize_money(Decimal(0), currency)


def minor_unit(currency: "CURRENCY | str") -> Decimal:
    """The smallest payable amount in this currency: 0.01 for SEK, 1 for JPY."""
    return Decimal(1).scaleb(-exponent_for(currency))


def allocate(total: Decimal, weights: list[Decimal], currency: "CURRENCY | str") -> list[Decimal]:
    """
    Split `total` across `weights` so the parts sum to exactly `total`.

    Largest-remainder apportionment. Every part is first truncated down to a payable
    amount, which leaves a remainder of some whole number of minor units; those are
    handed out one each, to the parts with the largest fractional loss first. Ties
    break on position, so the result is deterministic for a given input order and a
    re-run of the same expense produces the same split.

    An even division is the ordinary case and falls out of this unchanged. The point
    of the algorithm is the awkward one: 100 across three people must be 33.34,
    33.33, 33.33 - never three times 33.33, which loses a penny the payer is still
    owed and leaves the balance unable to reach zero.
    """
    if not weights:
        return []

    currency = coerce_currency(currency)
    unit = minor_unit(currency)
    total_weight = sum(weights)

    if total_weight == 0:
        raise ValueError("Cannot allocate across zero total weight")

    exact_parts = [total * weight / total_weight for weight in weights]
    # Truncate toward zero so the residual always has the same sign as the total and
    # is distributed outward, rather than clawed back from someone.
    floored = [part.quantize(unit, rounding="ROUND_DOWN") for part in exact_parts]

    residual = total - sum(floored)
    # Number of whole minor units still to hand out. Always < len(weights).
    units_left = int((residual / unit).to_integral_value(rounding=ROUND_HALF_UP))

    # Largest fractional loss first; position breaks ties for determinism.
    order = sorted(
        range(len(weights)),
        key=lambda i: (-(exact_parts[i] - floored[i]), i),
    )

    step = unit if units_left >= 0 else -unit
    for position in range(abs(units_left)):
        floored[order[position % len(order)]] += step

    return floored


# --- JSONB money encoding ----------------------------------------------------
#
# Money inside JSONB is stored as a *string*. json cannot represent an
# arbitrary-precision decimal as a number, so the only alternatives are a float,
# which reintroduces the imprecision this module exists to remove, or a string,
# which round-trips every digit exactly. Nothing queries these values numerically
# in SQL, so the string form costs nothing.
#
# The balance sheet document is two levels deep: {other_user_id: {currency: amount}}.


def money_to_json(amount: Decimal) -> str:
    """Encode a Decimal for storage inside a JSONB document."""
    return str(amount)


def money_from_json(input: "str | int | float | Decimal", currency: "CURRENCY | str") -> Decimal:
    """
    Decode a money value read out of JSONB.

    Tolerates the float form written before the Decimal migration, so a balance
    sheet that has not yet been rewritten still loads. Anything numeric is routed
    through `str` first: Decimal(0.1) inherits the float's error, while
    Decimal('0.1') does not.
    """
    return quantize_money(Decimal(str(input)), currency)


def balances_to_json(balances: dict[str, dict[str, Decimal]]) -> dict[str, dict[str, str]]:
    """Encode a nested {user: {currency: amount}} balance map for JSONB storage."""
    return {
        user_id: {currency: money_to_json(amount) for currency, amount in per_currency.items()}
        for user_id, per_currency in balances.items()
    }


def balances_from_json(input: dict | None) -> dict[str, dict[str, Decimal]]:
    """
    Decode a stored balance document into Decimals.

    Also upgrades the pre-migration shape, where a user mapped directly to a single
    number in the implicit default currency, into the nested per-currency form. That
    keeps a sheet written by the old code readable if it is encountered before the
    data migration has rewritten it.
    """
    if not input:
        return {}

    decoded: dict[str, dict[str, Decimal]] = {}
    for user_id, value in input.items():
        if isinstance(value, dict):
            decoded[user_id] = {
                currency: money_from_json(amount, currency)
                for currency, amount in value.items()
            }
        else:
            decoded[user_id] = {
                DEFAULT_CURRENCY.value: money_from_json(value, DEFAULT_CURRENCY)
            }
    return decoded


def shares_to_json(shares: dict, currency: "CURRENCY | str") -> dict[str, str]:
    """
    Encode an expense's per-participant shares for JSONB storage.

    Keys are stringified because JSONB object keys must be strings, and amounts are
    quantized to the currency so a share can never be stored at a precision the
    currency cannot actually pay.
    """
    code = coerce_currency(currency).value
    return {
        str(user_id): money_to_json(quantize_money(Decimal(amount), code))
        for user_id, amount in shares.items()
    }


def shares_from_json(input: dict | None, currency: "CURRENCY | str") -> dict[str, Decimal]:
    """Decode an expense's per-participant shares, tolerating the pre-migration floats."""
    if not input:
        return {}
    return {user_id: money_from_json(amount, currency) for user_id, amount in input.items()}
