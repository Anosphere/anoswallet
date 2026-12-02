# The public ledger id

How the wallet turns a person's birth record into the 32-byte public ledger
id (PLID) the keyholders store, and the lookup id a moderator or the home
computer finds the person by. This is the spec for this wallet, the only
implementation. It replaces the "ANOS PUBLIC LEDGER ID SPECIFICATION
Version 2" of an earlier project (64-byte output, several platforms): the
same fields, normalisation and scrypt parameters, the output cut to 32
bytes so a keyholder stores it as it is, and the two ambiguities of that
document settled (lowercase, not case folding; the whitespace set named).

## 1. The nine fields

    field             asked as               Unknown allowed
    firstname         First name             no
    lastname          Last name              no
    fatherfirstname   Father's first name    yes
    fatherlastname    Father's last name     yes
    motherfirstname   Mother's first name    yes
    mothermaidenname  Mother's maiden name   yes
    city              City of birth          yes
    country           Country of birth       no    a select of ISO 3166-1 alpha-2 codes
    date              Date of birth          no    a date picker, never free text

Unknown: the field has a Known / Unknown select beside it. Unknown makes
the value the literal string `unknown`, lowercase, which nobody types.
The form tells people to write what is on their birth certificate the way
it is commonly written today, and that during a recovery variants can be
tried, so the more exact the easier.

No field may contain the bar character `|` (U+007C); the form refuses it.

## 2. The date

Taken from the date picker as three numbers in the browser's local
calendar: day, month, year (getDate, getMonth + 1 and getFullYear on the
Date the picker hands over). Never through toISOString or UTC. Written
DD/MM/YYYY with zero padding: 05/09/1987. A time zone cannot change it.

## 3. Normalising a text field, in this order

1. Unicode NFKC: value.normalize('NFKC').
2. Whitespace: every character of the JavaScript regular expression class
   \s becomes U+0020. That class is U+0009 to U+000D, U+0020, U+00A0,
   U+1680, U+2000 to U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 and
   U+FEFF. Then runs of spaces become one space, and leading and trailing
   spaces are removed.
3. Lowercase: value.toLowerCase(), the Unicode-aware lowercase every
   platform has. Not case folding: ß stays ß.
4. Nothing else. No diacritics stripped, no homoglyphs merged, no
   punctuation touched, no digit systems changed. "St. Louis" and
   "Saint Louis" are different values, on purpose.

The seven name and city fields go through all four steps, `unknown`
included (it is already normalised). The country is the alpha-2 code
lowercased: `us`. The date is used as section 2 formats it.

## 4. Assembly

The ten parts joined with `|`, no trailing bar, as UTF-8 without a BOM:

    ANOS_PLID_V2|firstname|lastname|fatherfirstname|fatherlastname|motherfirstname|mothermaidenname|city|country|date

## 5. The key derivation

scrypt over those bytes with every parameter explicit: salt empty (zero
bytes), N 16384, r 8, p 1, dkLen 32, maxmem 64 MiB. In the wallet: scrypt
from @noble/hashes/scrypt. Node's crypto.scrypt with the same parameters
gives the same bytes (checked in the build, section 8).

Output: 32 bytes, written as 64 lowercase hex characters. That is the
publicLedgerId every /receive-share carries, and what owners.public_ledger_id
holds under the KMS on each keyholder.

## 6. The lookup id

    lookupId = SHA-256( UTF-8( "ANOS_LOOKUP_V1|" + plidHex[0..16) + "|" + firstname + "|" + lastname ) )

plidHex[0..16) is the first 16 hex characters of the PLID, its first 8
bytes. firstname and lastname are the normalised values of section 3. The
result is 32 bytes, 64 hex characters. A moderator or the home computer
with the person's answers recomputes both ids.

## 7. Where the two ids go, and where they do not

- To the five keyholders, in every share deposit (the publicLedgerId and
  lookupId fields of /receive-share). The first deposit writes the owners
  row there. Since 2026-11-29 one birth record gives one personal anoPod
  and any number of business pods: a business pod's two ids are made from
  the business's name and the id of the person's personal anoPod as well
  (section 9), so each business pod has an owners row of its own.
- To the masterpod once, at setup, inside identityBlob: PLID || lookupId
  (64 bytes) encrypted under the anoPod encryption key. /unlock hands it
  back and the phone opens it. The masterpod cannot read it.
- Nowhere else. The form's answers stay in RAM until the review step is
  confirmed and are dropped once the two ids exist. On the locked-out
  page they stay until the keyholders have found the account (since
  2026-11-08), so a miss can be corrected without typing the record
  again. At the business address (since 2026-11-29, section 9) the
  locked-out page takes two things more, the business's name and the
  username of the person's personal anoPod, and it sends one typed
  thing: that username, to the masterpod, which answers the anoPod's id.
  On the Public ledger id page under Account (since 2026-11-18)
  they stay until a check gives the id the session holds, or until the
  page is left; the id made there is compared in RAM and goes nowhere,
  and the page shows the last 12 characters of an id, never a whole
  one. Nothing goes to browser storage.

## 8. Test vector

Computed 2026-10-25 with `scrypt` from `@noble/hashes/scrypt.js` (the
wallet's library, run under Node on the same code the browser bundles) and
checked against `node:crypto`'s `scryptSync` with the same parameters: the
same 32 bytes; the lookup id likewise with `@noble/hashes` SHA-256 and
`node:crypto`. The answers were chosen to exercise every rule of section 3:
leading, trailing and doubled spaces, a no-break space (U+00A0), a decomposed
accent (e + U+0301, NFKC composes it), uppercase, a hyphen, a period and a
curly apostrophe (U+2019) left alone, and one field Unknown.

    field             as typed                       normalised
    firstname         "  JOSÉ  María "  (É as E + U+0301)   josé maría
    lastname          "Müller-Smith"                 müller-smith
    fatherfirstname   "Jean"                         jean
    fatherlastname    Unknown                        unknown
    motherfirstname   "Ana Luisa"  (U+00A0 between)  ana luisa
    mothermaidenname  "O’Brien"  (U+2019)            o’brien
    city              "St. Louis"                    st. louis
    country           US                             us
    date              5 September 1987 (local)       05/09/1987

Assembled (one line, UTF-8, no BOM):

    ANOS_PLID_V2|josé maría|müller-smith|jean|unknown|ana luisa|o’brien|st. louis|us|05/09/1987

PLID (scrypt, salt empty, N 16384, r 8, p 1, dkLen 32, maxmem 64 MiB):

    2fe661dbbc5c0c8c20ecb6a81c4988e7f7d59f62fb3ba0858e74e9da3e47c2b8

Lookup id input and result:

    ANOS_LOOKUP_V1|2fe661dbbc5c0c8c|josé maría|müller-smith
    d2591b682e6795188c8d9004bcccc0dbc08dce6a938b00c789c45611fd585bdb

The wallet's implementation is `src/app/services/public-ledger-id.ts`;
`identityIdsOf(answers)` on these answers gives the same assembled string
and both ids. The check in the browser itself happens on the identity
page, which runs that file.

## 9. A business pod's two ids

Since 2026-11-29 (wallet spec section 14; the plan is
forclaude/business-pod-application-plan-1.md). A business pod is an anoPod
of a business, made at the wallet's business address. The person behind
it has a personal anoPod too, with the ids of sections 4 to 6. So a
business pod's two ids are made from more than the birth record: the word
`business`, the business's name, the id of the person's personal anoPod,
and then the person's own assembled string of section 4 as it stands.
Thirteen parts joined with `|`, no trailing bar, as UTF-8 without a BOM:

    business|businessname|personanopodid|ANOS_PLID_V2|firstname|lastname|fatherfirstname|fatherlastname|motherfirstname|mothermaidenname|city|country|date

- `businessname`: the business's name, normalised as section 3 normalises
  a text field (NFKC, the whitespace, lowercase). It is not empty once
  normalised, and it holds no bar. The bar is looked for in the
  normalised form: NFKC turns the full-width bar `｜` (U+FF5C) of Chinese
  and Japanese keyboards into `|`, so a name with either is refused, by
  the Create page of the business address and by the masterpod
  (masterpod spec 39.3), which also keeps the name to 1 to 100
  characters with no space at either end.
- `personanopodid`: the id of the person's personal anoPod, trimmed and
  in lowercase: exactly 64 hex characters. It is the anoPod that the
  business pod's request to the moderators named and that two moderators
  approved (masterpod spec 39.4 to 39.6).
- The nine fields are the birth record of the person behind the
  business: the same answers as for that person's personal anoPod.

The public ledger id is the scrypt of section 5 over those bytes. The
lookup id is made from it as section 6 makes a person's: from the first
16 hex characters of the business pod's own public ledger id and the
person's own normalised first and last name. The business's name is no
part of that second string.

Where the two new parts come from. At the sign-up (the identity page) and
on the Public ledger id page under Account nobody types them: the wallet
takes the name and the personal anoPod's id from the pod's status
(`business.name` and `business.person.anopodId` of /check-anopod-status,
masterpod spec 39.6). The ids are made only once two moderators have
approved the pod, because only then is that anoPod the approved one. On
the locked-out page of the business address the person types the
business's name and the username of their personal anoPod, and the
masterpod answers that anoPod's id for the username, with no login
(POST /get-anopod-id, masterpod spec 39.7).

What follows from the string. A business pod's two ids differ from the
person's own, so one person has a personal anoPod and business pods side
by side, and each keyholder writes an owners row for each of them.
Another business name of the same person gives other ids, and so does
the same name with another personal anoPod. Two business pods of one
person with the same name would have the same ids: the keyholders refuse
the second one's shares with 409 anopod mismatch, as they refuse a
person's second personal anoPod.

Test vector, computed 2026-11-29 with this wallet's file under Node 24
and checked against `node:crypto`'s `scryptSync` and SHA-256, which share
no code with `@noble/hashes`. A made-up person and a made-up business:

    part              as typed                   normalised
    businessname      "Vibrant Life Coaching"    vibrant life coaching
    personanopodid    4c1615a63cef934e6e2204dea8ea11e4819c8c9edb31448ca57c1f7a6d45143f
    firstname         "Somchai"                  somchai
    lastname          "Jaidee"                   jaidee
    fatherfirstname   Unknown                    unknown
    fatherlastname    Unknown                    unknown
    motherfirstname   "Malee"                    malee
    mothermaidenname  "Srisuk"                   srisuk
    city              "Bangkok"                  bangkok
    country           TH                         th
    date              5 March 1990 (local)       05/03/1990

Assembled (one line, UTF-8, no BOM):

    business|vibrant life coaching|4c1615a63cef934e6e2204dea8ea11e4819c8c9edb31448ca57c1f7a6d45143f|ANOS_PLID_V2|somchai|jaidee|unknown|unknown|malee|srisuk|bangkok|th|05/03/1990

PLID (scrypt, salt empty, N 16384, r 8, p 1, dkLen 32, maxmem 64 MiB):

    e28e470f2a4b341a0e6c1d77e3f30264856830371ecd19df242d77263e5e83b1

Lookup id input and result:

    ANOS_LOOKUP_V1|e28e470f2a4b341a|somchai|jaidee
    3b705ba2b959372de45c7cfe25986070fdbf5cbb991533c6488149926c35a24d

The same nine answers alone, as sections 4 to 6 make a person's ids, give
the PLID `e26d842c1693065c0857af5ec8533e48408c7c0622a9d36ab03496f47cc6ca3c`
and the lookup id
`ca4e282c7f959ccb933129737e8007e2ef4678b1a1f61faf5a38f6ad854d152f`.

The same business ids come out of the name typed as
"  VIBRANT   life Coaching " or in full-width letters, and of the
anoPod's id in capital letters. No id is made from an empty name, from a
name with `|` or `｜`, or from an id that is not 64 hex characters.

The wallet's implementation is `businessIdsOf(parts, answers)` in
`src/app/services/public-ledger-id.ts`, with `assembleBusiness`,
`businessPartsValid` and `holdsBar`, the one test for a bar in a
business's name. Three pages call it: the identity page, the Public
ledger id page under Account and the locked-out page.
