/** Phone helpers shared by client forms and server validation. No Node imports. */

export function normalizeTanzanianPhone(value: string) {
  const digits = value.trim().replace(/[\s()-]/g, "");
  if (/^0[67]\d{8}$/.test(digits)) return `+255${digits.slice(1)}`;
  if (/^255[67]\d{8}$/.test(digits)) return `+${digits}`;
  if (/^\+255[67]\d{8}$/.test(digits)) return digits;
  throw new Error("Enter a valid Tanzanian mobile number, for example 0712 345 678.");
}

/** True when the input can be normalised to a Tanzanian mobile number. */
export function isTanzanianMobileInput(value: string) {
  try {
    normalizeTanzanianPhone(value);
    return true;
  } catch {
    return false;
  }
}
