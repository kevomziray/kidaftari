/** Product-agnostic referral types. Nothing here knows about shops or SMS. */

export type ProgramId = string;
export type ParticipantId = string;

export type RewardContext = {
  reason: string;
  referralId: string;
};

/**
 * Each product implements this once. The kernel never assumes what a reward is:
 * Kredoo grants SMS credits, another SaaS might grant days or API credits.
 */
export type RewardAdapter = {
  grant(participantId: ParticipantId, units: number, context: RewardContext): Promise<void>;
  reverse(participantId: ParticipantId, units: number, context: RewardContext): Promise<void>;
};

export type ProgramDefaults = {
  name: string;
  rewardReferrerUnits: number;
  rewardRefereeUnits: number;
  vestingDays: number;
  monthlyRewardCap: number;
  minQualifyingAmountTzs: number;
};

export type AttributeInput = {
  programId: ProgramId;
  refereeId: ParticipantId;
  code: string;
  /** Optional identity hints used to block self-referral. */
  refereePhone?: string | null;
  refereeEmail?: string | null;
};
