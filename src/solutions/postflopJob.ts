import { getPotType, rangeString, rangeWeights, type PotType } from "@/poker/postflop";
import type { Solution } from "@/poker/solution";

/**
 * Job for the postflop driver (tools/postflop). Pure: the caller passes the preflop solutions.
 * Bet sizes use postflop-solver syntax: "33%" = third pot, "3x" = raise to 3x the bet, "a" = all-in.
 */
export const POSTFLOP_SOLVER_COMMIT = "9d1509fe5077d019825f833eed04b16d342dfda1";

/** Chips per big blind inside the solver (it works in integers): 0.05bb resolution. */
export const CHIPS_PER_BB = 20;

export const POSTFLOP_TREE = {
  flopBets: "33%, 75%",
  turnBets: "50%, 100%",
  riverBets: "50%, 100%, a",
  raise: "3x",
  riverRaise: "a",
  addAllinThreshold: 1.5,
  forceAllinThreshold: 0.15,
  mergingThreshold: 0.1,
  /** One raise per street; facing a raise only fold / call / all-in remain. */
  maxRaisesPerStreet: 1,
};

export interface PostflopSolveOptions {
  maxIterations: number;
  /** Exploitability target, % of the starting pot. */
  targetPct: number;
  compress: boolean;
  turnSamples: number;
  riverSamples: number;
}

export const DEFAULT_SOLVE: PostflopSolveOptions = {
  maxIterations: 1000,
  targetPct: 0.3,
  compress: true,
  turnSamples: 5,
  riverSamples: 3,
};

/**
 * The preflop caller (BB) never leads the flop into the raiser (no donk bets); when the raiser
 * is out of position (SB vs BB) both may bet first. Turn and river: both may bet.
 */
export function flopSizes(pot: PotType) {
  const t = POSTFLOP_TREE;
  const oopIsCaller = pot.oop === pot.caller;
  return {
    oop: [oopIsCaller ? "" : t.flopBets, t.raise] as [string, string],
    ip: [t.flopBets, t.raise] as [string, string],
  };
}

export function buildPostflopJob(
  potTypeId: string,
  flops: string[],
  getSolution: (spotId: string) => Solution,
  opts: PostflopSolveOptions = DEFAULT_SOLVE,
) {
  const pot = getPotType(potTypeId);
  const t = POSTFLOP_TREE;
  const range = (r: { spotId: string; actionId: string }) => rangeString(rangeWeights(getSolution(r.spotId), r.actionId));
  const raiser = range(pot.raiserRange);
  const caller = range(pot.callerRange);
  const both = (bet: string, raise: string) => ({ oop: [bet, raise] as [string, string], ip: [bet, raise] as [string, string] });
  return {
    pot_type: pot.id,
    chips_per_bb: CHIPS_PER_BB,
    starting_pot: Math.round(pot.potBb * CHIPS_PER_BB),
    effective_stack: Math.round(pot.stackBb * CHIPS_PER_BB),
    oop_range: pot.oop === pot.raiser ? raiser : caller,
    ip_range: pot.ip === pot.raiser ? raiser : caller,
    flop: flopSizes(pot),
    turn: both(t.turnBets, t.raise),
    river: both(t.riverBets, t.riverRaise),
    add_allin_threshold: t.addAllinThreshold,
    force_allin_threshold: t.forceAllinThreshold,
    merging_threshold: t.mergingThreshold,
    max_raises_per_street: t.maxRaisesPerStreet,
    max_iterations: opts.maxIterations,
    target_pct: opts.targetPct,
    compress: opts.compress,
    turn_samples: opts.turnSamples,
    river_samples: opts.riverSamples,
    flops,
  };
}
