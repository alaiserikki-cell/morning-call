// Shared by the browser and the server.
export const IMPROVE_CHIPS = ["shorter", "funnier", "more premium", "Hinglish", "add offer", "other product"] as const;
export type ImproveChip = (typeof IMPROVE_CHIPS)[number];
export const SKIP_REASONS = ["off-brand", "wrong product", "too much effort", "done before", "weak idea"] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];
export const ROLES = ["founder", "marketing lead", "content", "agency", "other"] as const;
export type Role = (typeof ROLES)[number];
