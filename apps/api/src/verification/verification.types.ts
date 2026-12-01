/** A web page the agent read: where it came from and its text. */
export interface SourcePage {
  readonly url: string;
  readonly text: string;
}

/** The vehicle the seller is searching for, taken from the registration document. */
export interface VehicleDescription {
  readonly make: string;
  readonly model: string;
  /** e.g. "1.9 TDI". When set, the engine is checked next to the number. */
  readonly engine?: string;
}

/**
 * confirmed     - number found next to the vehicle on 2+ independent domains
 * single_source - number found, but on one domain or without the vehicle named nearby
 * unverified    - number not found in any page the agent read
 */
export type VerificationStatus = 'confirmed' | 'single_source' | 'unverified';

export interface VerifiedSource {
  readonly url: string;
  readonly domain: string;
  /** Make and model are named close to the number, not just somewhere on the page. */
  readonly vehicleMentioned: boolean;
  /** Every word of the engine is named close to the number; null when no engine was given. */
  readonly engineMatched: boolean | null;
  /** Short quote around the number so the seller can check it at a glance. */
  readonly snippet: string;
}

export interface VerificationResult {
  readonly status: VerificationStatus;
  readonly sources: readonly VerifiedSource[];
  /** How many sources name the requested engine next to the number. */
  readonly engineSupport: number;
  /** Short explanation for the seller, in Ukrainian. */
  readonly reason: string;
}
