/** The mock card processor's answer for a `card_number`. */
export type CardOutcome = "approved" | "declined" | "invalid";

const APPROVED_CARD = "4242424242424242";
const DECLINED_CARD = "4000000000000002";

/**
 * Charges a mock card. Only the two spec cards are known: anything else, including a
 * missing or non-string value, is `invalid`. Never log or store `cardNumber`.
 */
export function chargeCard(cardNumber: unknown): CardOutcome {
  if (cardNumber === APPROVED_CARD) return "approved";
  if (cardNumber === DECLINED_CARD) return "declined";
  return "invalid";
}

/** The last four digits of an approved card, the only part ever stored. */
export const cardLast4 = (cardNumber: string) => cardNumber.slice(-4);
