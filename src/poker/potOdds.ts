/**
 * Equity needed to call, optionally with a knockout bounty on the opponent.
 * All chip amounts are in big blinds.
 */

export interface CallInput {
  /** Everything in the middle before your call, including the opponent's bet. */
  pot: number;
  /** What you have to put in to call. */
  toCall: number;
  /** Extra you win when you win the pot (bounty converted to bb). 0 = no bounty. */
  bountyBb?: number;
}

export interface CallOdds {
  /** Equity you need to break even, 0..1. */
  requiredEquity: number;
  /** Pot odds as "x : 1" (what you win : what you risk). */
  oddsToOne: number;
  /** Total you win when you win (pot + bounty). */
  winAmount: number;
}

export function callOdds({ pot, toCall, bountyBb = 0 }: CallInput): CallOdds | null {
  if (!(pot > 0) || !(toCall > 0) || !(bountyBb >= 0)) return null;
  const winAmount = pot + bountyBb;
  return {
    requiredEquity: toCall / (winAmount + toCall),
    oddsToOne: winAmount / toCall,
    winAmount,
  };
}

/** EV of calling relative to folding (fold = 0), in bb. */
export function callEv({ pot, toCall, bountyBb = 0 }: CallInput, equity: number): number {
  return equity * (pot + bountyBb + toCall) - toCall;
}

export interface BountyInput {
  /** The opponent's bounty as shown at the table ($). */
  bounty: number;
  /** Part of the buy-in that goes to the prize pool ($), e.g. $5 of a $10 PKO. */
  prizePoolBuyIn: number;
  /** Starting stack in chips. */
  startingStack: number;
  /** Current big blind in chips. */
  bigBlind: number;
  /** Share of the bounty counted as won now: 0.5 for progressive KO (half cash, half onto your head), 1 for a regular KO. */
  share: number;
}

/**
 * Bounty value in bb: the cash you collect, priced at the tournament's starting chip value
 * (startingStack chips = prizePoolBuyIn $). Chip EV only: ignores ICM and the future value of
 * the half added to your own bounty.
 */
export function bountyToBb({ bounty, prizePoolBuyIn, startingStack, bigBlind, share }: BountyInput): number | null {
  if (!(bounty >= 0) || !(prizePoolBuyIn > 0) || !(startingStack > 0) || !(bigBlind > 0) || !(share >= 0)) return null;
  const chips = (bounty * share / prizePoolBuyIn) * startingStack;
  return chips / bigBlind;
}
