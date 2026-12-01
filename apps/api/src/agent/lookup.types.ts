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
  /** The catalog id of the chosen modification; enables the catalog check. */
  readonly vehicleId?: number;
}

export type CandidateKind = 'oem' | 'analog';

/**
 * fits           - the catalog links this number (or an article for it) to the vehicle
 * does_not_fit   - the catalog knows the number, but nothing is linked to the vehicle
 * not_in_catalog - the catalog does not know the number
 * unchecked      - no vehicle was chosen, or the catalog could not be asked
 */
export type CatalogStatus =
  'fits' | 'does_not_fit' | 'not_in_catalog' | 'unchecked';

export interface CatalogCheck {
  readonly status: CatalogStatus;
  /** Which catalog articles fit, for the seller to read. */
  readonly detail?: string;
}

/**
 * catalog - found in the TecDoc database for the chosen vehicle
 * web     - found only by the agent on the internet
 * both    - listed by the catalog and also seen on the pages the agent read
 */
export type CandidateOrigin = 'catalog' | 'web' | 'both';

export interface LookupCandidate {
  readonly partNumber: string;
  readonly kind: CandidateKind;
  readonly brand?: string;
  readonly origin: CandidateOrigin;
  /** Computed by code from the pages the agent read, never by the model. */
  readonly verification: VerificationResult;
  /** Computed by code from the TecDoc catalog, never by the model. */
  readonly catalog: CatalogCheck;
}

/**
 * matched     - the part was found in the catalog for this vehicle
 * no_match    - the catalog has no kind of part that fits what was typed
 * unavailable - the catalog could not be asked
 */
export type CatalogLookupStatus = 'matched' | 'no_match' | 'unavailable';

/** What the catalog step found, for the seller to read next to the web results. */
export interface CatalogSummary {
  readonly status: CatalogLookupStatus;
  /** The catalog's own names of the kinds of part that were used. */
  readonly products: readonly string[];
}

export interface LookupOutcome {
  /** Absent when no vehicle was chosen from the catalog, so it was never asked. */
  readonly catalog?: CatalogSummary;
  readonly candidates: readonly LookupCandidate[];
  /** False when the agent ran out of steps or never submitted an answer. */
  readonly completed: boolean;
  /** Explanation for the seller when the result is incomplete. */
  readonly note?: string;
  readonly searchesUsed: number;
  readonly stepsUsed: number;
  readonly tokens: { readonly prompt: number; readonly completion: number };
}
