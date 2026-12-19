// Fleet money is integer cents end to end; dollars exist only as display text.
const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const usd2 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Whole dollars print without ".00" once they reach $1; anything else shows cents.
export function formatCents(cents: number): string {
  return cents % 100 === 0 && Math.abs(cents) >= 100 ? usd0.format(cents / 100) : usd2.format(cents / 100)
}

// Hours x a cents-per-hour rate. Labor hours are tenths, so round once at the end.
export const laborCents = (hours: number, rateCents: number) => Math.round(hours * rateCents)
