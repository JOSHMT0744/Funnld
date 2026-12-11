/** How long a share link can last (shares.ts); here so the form can list them too. */
export const DURATIONS = {
  "1d": { label: "1 day", days: 1 },
  "7d": { label: "7 days", days: 7 },
  "30d": { label: "30 days", days: 30 },
  never: { label: "Until I revoke it", days: 0 },
} as const;

export type Duration = keyof typeof DURATIONS;
