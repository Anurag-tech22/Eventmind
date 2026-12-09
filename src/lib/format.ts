const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/** Formats an integer rupee amount in Indian digit grouping (e.g., `₹2,00,000`). */
export function formatInr(amount: number): string {
  return inr.format(amount);
}

/** Capitalizes the first character and converts hyphenated slugs into readable labels. */
export function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1).replace(/-/g, ' ');
}
