export type SplitAddress = {
  /** Street and house numbers, for example «Липа 14» or «Нова 5, 7». */
  street: string;
  /** Settlement after the dash, when BVK gives one. */
  settlement: string | null;
};

// «7», «7а», «12-18», «5 и 7», «бб»: more house numbers of the previous street.
// «1. маја 51» is a street: the dot after the number tells them apart.
const HOUSE_NUMBERS_ONLY =
  /^(?:бб|\d+\s?\p{L}?)(?:\s*(?:[-–/]|и)\s*(?:бб|\d+\s?\p{L}?))*$/iu;
// BVK often forgets one of the spaces: «Нова 5 -Борча». A dash with no spaces
// or before a digit is part of the address: «Нова 41-43», «Нова 12 – 18».
const SETTLEMENT = /^(.*\S)(?:\s+[–—-]\s*|\s*[–—-]\s+)([^\s\d].*)$/u;

/**
 * Splits a BVK list item (without the municipality) into single addresses.
 * A settlement is attached only to the address it directly follows, because
 * the source does not say whether it also covers the ones before it.
 */
export function splitAddresses(value: string): SplitAddress[] {
  const result: SplitAddress[] = [];

  for (const raw of value.split(/[,;\n]/)) {
    const part = raw.trim().replace(/\.$/, '');
    if (!part) {
      continue;
    }

    const [, beforeDash, settlement] = part.match(SETTLEMENT) ?? [];
    const street = beforeDash ?? part;
    const previous = result.at(-1);

    if (previous && !previous.settlement && HOUSE_NUMBERS_ONLY.test(street)) {
      previous.street += `, ${street}`;
      previous.settlement = settlement ?? null;
    } else {
      result.push({ street, settlement: settlement ?? null });
    }
  }

  return result;
}
