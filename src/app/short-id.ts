/**
 * An account id in short form (wallet spec 8.2): the first 8 characters, an
 * ellipsis, the last 4, "a1b2c3d4…e5f6". Used wherever an id is shown
 * short: the account cards, the balance sheet, the account page, the
 * history rows and the notes, the three Guardians pages, the person's
 * two recovery pages, a business pod's License page and Payments page,
 * and the payment screen of a business's site; the pinned listing card
 * keeps its own copy.
 */
export function shortId(id: string): string {
  return `${id.slice(0, 8)}…${id.slice(-4)}`;
}
