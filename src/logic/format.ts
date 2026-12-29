const whole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** $1,234 */
export function money(n: number): string {
  return whole.format(Math.round(n));
}
/** $1,234.56 */
export function money2(n: number): string {
  return cents.format(n);
}
/** Signed with cents for transaction rows: +$12.00 / −$12.00 */
export function signed(n: number): string {
  return (n > 0 ? '+' : n < 0 ? '−' : '') + cents.format(Math.abs(n));
}
export function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}
