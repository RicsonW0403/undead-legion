// Display formats. Money is integer cents everywhere; it becomes coins only here.
const MINUS = '−';

/** Cents as coins: whole coins without decimals, otherwise two; grouped; "−" for negatives. */
export function coins(cents) {
  const abs = Math.abs(cents);
  const whole = abs % 100 === 0;
  const s = (abs / 100).toLocaleString('en', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  return cents < 0 ? MINUS + s : s;
}

/** A net amount with its sign: "+40", "−50", "0". */
export const signed = (cents) => (cents > 0 ? '+' : '') + coins(cents);

/** Pay units (PAY_UNIT per bet) as a multiplier floored to hundredths, with integer math: 10700 → "1.07×", 100000000 → "10,000.00×". */
export function mult(units) {
  const hundredths = Math.trunc(units / 100);
  const abs = Math.abs(hundredths);
  const s = Math.floor(abs / 100).toLocaleString('en') + '.' + String(abs % 100).padStart(2, '0') + '×';
  return hundredths < 0 ? MINUS + s : s;
}
