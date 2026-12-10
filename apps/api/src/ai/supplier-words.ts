/*
 * The service words of a supplier in the names of rooms and hotels (stage 10, part 93 — the owner's
 * dialogues of 2026-12-10: «Deluxe Room (Except Moldova Market)», «… B Block» went to the customer):
 * the market a price is sold to and the block of the contract are the supplier's, not the
 * customer's. The patterns below take them out of the words the customer and the model read; the
 * rest of the name stays as the supplier writes it (a building in brackets — «(MAIN BUILDING)» —
 * is the hotel's, and stays).
 */

/** The countries and the groups of the markets of the suppliers, in their own Latin words. */
const MARKETS =
  '(?:ru|rus|russia|russian|cis|kz|kaz|kazakhstan|kg|kgz|kyrgyzstan|uz|uzb|uzbekistan|ua|ukraine|moldova|md|belarus|by|azerbaijan|az|armenia|georgia|tajikistan|turkmenistan|mongolia|eu|europe|european|asia|asian|gcc|india|indian|china|chinese|local|domestic|all|other|world|worldwide)';

/** The patterns of the service words: each removed with what brackets or dashes it stands in. */
export const SUPPLIER_WORD_PATTERNS: readonly RegExp[] = [
  // «(Except Moldova Market)», «- except CIS & Russia markets», «excl. RU market».
  /[([]?\s*[-–—,]?\s*\b(?:except|excl\.?|excluding|not\s+for)\s+[\p{L}&,./\s]{2,60}?\s+markets?\b\s*[)\]]?/giu,
  // «(RU Market)», «Russian market only», «for CIS markets», «non-RU market».
  new RegExp(
    `[([]?\\s*[-–—,]?\\s*\\b(?:for\\s+|only\\s+)?(?:non[-\\s]?)?${MARKETS}(?:\\s*(?:&|,|/|and)\\s*${MARKETS})*\\s+markets?(?:\\s+only)?\\b\\s*[)\\]]?`,
    'giu',
  ),
  // «Market: RU», «MKT-CIS».
  /[([]?\s*\b(?:[Mm]arket|MARKET|[Mm]kt|MKT)\s*[:-]\s*\p{Lu}{2,4}\b\s*[)\]]?/gu,
  // «B Block», «(A BLOCK)», «Block B»: a letter of the block of the contract.
  /[([]?\s*\b\p{Lu}\s+(?:block|Block|BLOCK)\b\s*[)\]]?/gu,
  /[([]?\s*\b(?:block|Block|BLOCK)\s+\p{Lu}\b\s*[)\]]?/gu,
];

/** What is left of a name after the words removed: empty brackets, doubled marks, end dashes. */
function tidy(text: string): string {
  let out = text;
  for (let before = ''; before !== out;) {
    before = out;
    out = out
      .replace(/\(\s*\)|\[\s*\]/gu, ' ')
      .replace(/\s+([,)\]])/gu, '$1')
      .replace(/([([])\s+/gu, '$1')
      .replace(/\s{2,}/gu, ' ')
      .replace(/^[\s\-–—,/]+|[\s\-–—,/]+$/gu, '')
      .replace(/\s[-–—]\s*(?=[-–—])/gu, ' ');
  }
  return out.trim();
}

/**
 * The name without the service words of the supplier (SUPPLIER_WORD_PATTERNS); the name as it is
 * when nothing would be left of it.
 */
export function withoutSupplierWords(name: string): string {
  let out = name;
  for (const pattern of SUPPLIER_WORD_PATTERNS) out = out.replace(pattern, ' ');
  const tidied = tidy(out);
  return tidied === '' ? name.trim() : tidied;
}
