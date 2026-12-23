import type { ActionState } from "@/lib/validation";

/** MFA setup returns recovery codes once in the action response. */
export type AdminMfaActionState = ActionState & { recoveryCodes?: string[] };
