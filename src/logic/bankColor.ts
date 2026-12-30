import { PALETTE } from '../data/seed';

/** Each bank keeps one color: a soft version of its brand color when we know it, otherwise one picked from its name. */
const BANK_COLORS: [RegExp, string][] = [
  [/bank of america|bofa/i, '#F4A9C8'], [/chase/i, '#8FA8E8'], [/capital one/i, '#C9B6F0'], [/schwab/i, '#7CCBD6'],
  [/american express|amex/i, '#8EC3EC'], [/discover/i, '#F6B48F'], [/wells fargo/i, '#EAC86A'], [/citi/i, '#7FB7E6'],
  [/fidelity/i, '#86CFB3'], [/vanguard/i, '#D49A9A'], [/marcus|goldman/i, '#F2C38B'], [/venmo/i, '#8CC8F0'],
  [/robinhood/i, '#A8D98C'], [/ally/i, '#C9A0DC'], [/sofi/i, '#8FC9E0'], [/apple/i, '#C9C1D3'],
];
export function bankColor(name: string): string {
  const known = BANK_COLORS.find(([re]) => re.test(name));
  if (known) return known[1];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
