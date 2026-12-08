/**
 * The number the store typed, as WhatsApp wants it for a pairing code: `55` + DDD + number.
 * Accepts spaces, parentheses, hyphens, dots and a leading `+`; answers null when it is not a Brazilian
 * number with its DDD (10 digits, or 11 with a 9 after the DDD). A leading `55` is the country only when
 * the digits are 12 or 13: with 10 or 11, `55` is the DDD of Rio Grande do Sul.
 */
export function pairingPhone(input: unknown): string | null {
  if (typeof input !== 'string' || !/^[\d\s().+-]+$/.test(input)) return null;
  let digits = input.replace(/\D/g, '');
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) digits = digits.slice(2);
  if (!/^[1-9][1-9]\d{8}$/.test(digits) && !/^[1-9][1-9]9\d{8}$/.test(digits)) return null;
  return `55${digits}`;
}
