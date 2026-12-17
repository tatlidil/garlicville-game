// Garlicville rules engine — shared types. Pure data: no DOM, no clock, no randomness. Rules: DESIGN.md.
// Players are referred to by seat index (0-based, seating order = setup.players order).

export type Role = 'vampire' | 'villager' | 'doctor' | 'seer' | 'hunter' | 'witch' | 'cupid' | 'jester';
export type OptionalRole = 'doctor' | 'seer' | 'hunter' | 'witch' | 'cupid' | 'jester';
export const OPTIONAL_ROLES: readonly OptionalRole[] = ['doctor', 'seer', 'hunter', 'witch', 'cupid', 'jester'];

export type NarratorMode = 'phone' | 'human';
export type VoteMode = 'open' | 'secret';
export type Team = 'village' | 'vampires' | 'none';
export type Winner = 'village' | 'vampires' | 'jester';
export type Cause = 'bite' | 'poison' | 'banish' | 'hunter' | 'heartbreak';

export interface Setup {
  /** Player names in seating order (the narrator is never in this list). */
  players: string[];
  vampires: number;
  /** Optional roles in the game, each at most once. */
  roles: OptionalRole[];
  narrator: NarratorMode;
  vote: VoteMode;
}

/** The result of dealing: stored with the game so replay never depends on the dealing code. */
export interface Deal {
  roles: Role[];
  /** Seat that starts the Night 1 lap (phone mode); later nights rotate (DESIGN §6.1). */
  start: number;
}

export interface PlayerState {
  name: string;
  role: Role;
  alive: boolean;
  out?: { cause: Cause; phase: 'night' | 'day'; n: number };
}

/** Human-narrator night script steps (DESIGN §4.2). */
export type StepId = 'cupid' | 'lovers' | 'vampiresMeet' | 'seer' | 'doctor' | 'vampires' | 'witch';

export interface NightRecord {
  n: number;
  /** Phone mode: vampire votes in turn order. Human mode: one entry for the narrator's input (p = -1). */
  vampireVotes: { p: number; target: number }[];
  protect: number | null;
  seer: { target: number; isVampire: boolean } | null;
  /** Phone mode: rescue armed this night. Human mode: rescue used this night. */
  rescue: boolean;
  poison: number | null;
  hunches: { p: number; target: number }[];
  /** Filled at dawn. */
  victim?: number;
  rescueSpent?: boolean;
}

export type AnnounceKind = 'dawn' | 'banish' | 'shot' | 'noBanish';

export type Phase =
  | { k: 'reveal'; order: number[]; i: number }
  | { k: 'nightTurn'; n: number; order: number[]; i: number }
  | { k: 'nightStep'; n: number; steps: StepId[]; i: number }
  | { k: 'announce'; kind: AnnounceKind; n: number; outs: number[]; tally?: number[] }
  | { k: 'hunter'; hunter: number; n: number }
  | { k: 'day'; n: number; round: 1 | 2; candidates: number[] | null }
  | { k: 'secretVote'; n: number; round: 1 | 2; candidates: number[] | null; order: number[]; i: number; ballots: { p: number; target: number }[] }
  | { k: 'end'; winner: Winner };

/** A resolution in progress (DESIGN §8). */
export interface Resolution {
  queue: { p: number; cause: Cause }[];
  phase: 'night' | 'day';
  n: number;
  /** Hunters waiting to shoot, in the order they went out. */
  pendingShots: number[];
  /** What comes after the resolution if nobody has won. */
  next: 'day' | 'night';
}

export interface PublicEvent {
  t: 'out' | 'shot' | 'banishVote' | 'noBanish' | 'lovers';
  n: number;
  p?: number;
  target?: number;
  cause?: Cause;
  tally?: number[];
}

export interface GameState {
  setup: Setup;
  deal: Deal;
  players: PlayerState[];
  lovers: [number, number] | null;
  phase: Phase;
  /** Seat that started the current/last night lap. */
  nightStart: number;
  nights: NightRecord[];
  witch: { rescue: boolean; poison: boolean };
  res: Resolution | null;
  events: PublicEvent[];
  /** Hunter shots taken (for invariants / end screen). */
  shots: { hunter: number; target: number }[];
  winner: Winner | null;
}

export type Action =
  | { t: 'reveal'; p: number; lovers?: [number, number] }
  | { t: 'turn'; p: number; pick: number | null; rescue?: boolean }
  | { t: 'step'; step: StepId; pick?: number | null; pair?: [number, number]; rescue?: boolean }
  | { t: 'ack' }
  | { t: 'shoot'; target: number }
  | { t: 'openVote'; result: 'banish'; target: number }
  | { t: 'openVote'; result: 'tie'; tied: number[] }
  | { t: 'openVote'; result: 'nobody' }
  | { t: 'startSecret' }
  | { t: 'ballot'; p: number; target: number };

export type ApplyResult = { ok: true; state: GameState } | { ok: false; error: string };
