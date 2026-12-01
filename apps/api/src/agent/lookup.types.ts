import type { VerificationResult } from '../verification/verification.types.js';

/** Vehicle data as the seller reads it from the registration document. */
export interface VehicleInput {
  readonly make: string;
  readonly model: string;
  readonly year?: number;
  readonly engine?: string;
  readonly fuel?: string;
  readonly powerKw?: number;
}

export interface LookupRequest {
  readonly vehicle: VehicleInput;
  /** What the seller needs, free text, e.g. "оливний фільтр". */
  readonly part: string;
}

export type CandidateKind = 'oem' | 'analog';

export interface LookupCandidate {
  readonly partNumber: string;
  readonly kind: CandidateKind;
  readonly brand?: string;
  /** Computed by code from the pages the agent read, never by the model. */
  readonly verification: VerificationResult;
}

export interface LookupOutcome {
  readonly candidates: readonly LookupCandidate[];
  /** False when the agent ran out of steps or never submitted an answer. */
  readonly completed: boolean;
  /** Explanation for the seller when the result is incomplete. */
  readonly note?: string;
  readonly searchesUsed: number;
  readonly stepsUsed: number;
  readonly tokens: { readonly prompt: number; readonly completion: number };
}
