import type { Words } from './i18n/en';
import type { ApiResponse, LinesRead } from './services/log.service';
import type { AnoTool, AnoToolButton, AnoToolEntry, AnoToolField, AnoToolFound, AnoToolPhoto, AnoToolPhotoSize, AnoToolSearchMore, AnoToolValue } from './services/masterpod-api.service';

/**
 * An anoTool's page inside the wallet: the frame that shows it, the press
 * of one of its buttons, and its lists. This file holds no Angular: the
 * page of one tool (pages/anotool.page.ts) hands it a place to put the
 * frame, the tool, and what needs the wallet's services (ToolOwner).
 *
 * A tool's page is HTML and CSS that the masterpod hands out; the wallet
 * did not write it. It is shown in a frame of the wallet's own, and this
 * is the one way in which it gets there:
 *
 * 1. The frame is made with the browser's own calls, with a fixed, empty
 *    page of the wallet's in its srcdoc: <iframe sandbox="allow-same-origin
 *    allow-scripts">. Safari calls no listener of the wallet's inside a
 *    frame that may not run scripts, so the frame allows them. What keeps
 *    a tool's own script out is the wallet's page policy, which holds
 *    inside the frame and runs a script from the wallet's own files
 *    alone, and step 3.
 * 2. The browser reads the tool's HTML into a document of its own, which
 *    is shown nowhere (DOMParser).
 * 3. Every script, iframe, frame, object, embed, link, meta and base
 *    element is taken out of that document, inside every <template>
 *    too. A script element could name a script file of the wallet's own
 *    address, which the page policy lets run, and it would reach the
 *    wallet's page; the next four can hold a page of their own with such
 *    an element in it. A link element can make Chrome open a connection
 *    to another address (preconnect), or fetch a page from it
 *    (prerender), although the page policy names no other address; a
 *    meta element can send the frame to another page after a time
 *    (refresh); and a base element changes what every address in the
 *    page means. A tool's page has no use for any of the three. What
 *    stands in a list's <template> is put into the page by the wallet
 *    itself, once for each entry: a link element there would tell
 *    another address that the list holds an entry.
 * 4. What is left in that document's body is brought into the frame's
 *    page node by node, and the tool's CSS goes into a <style> element
 *    as that element's text, after a few rules of the wallet's own. What
 *    the browser put into that document's head is left out: a style or
 *    title element that the tool's HTML begins with. Nothing of the tool
 *    is ever handed to the browser as a page to read, and nothing that
 *    the masterpod answers is ever written as HTML: every value goes in
 *    as text.
 *
 * Nothing here may weaken one of the four. A tool's text never goes into
 * srcdoc, innerHTML or document.write.
 *
 * The parts of a tool's page that this file makes work:
 *
 *   <form data-form="NAME">       a form: its boxes are read at a press
 *   a box                         a text, number, date or search input, a
 *                                 textarea, a select, radio inputs or
 *                                 check boxes, each with a name, inside
 *                                 a form
 *   the photo box                 <input type="file" name="photo"> inside
 *                                 a form: a tap opens the phone's own
 *                                 photo picker, and the picked photo is
 *                                 saved with the form's entry, or goes
 *                                 to an AI model with a question
 *   data-button="NAME"            a button: NAME is a row of the tool's
 *                                 buttons, which names the anoSkill
 *   data-answer="NAME"            a place for an answer: what an AI model
 *                                 answers to a press is written into it,
 *                                 as text, while it arrives
 *   data-list="NAME"              a list, with one <template> right
 *                                 inside it: what stands in the template
 *                                 is repeated once for each entry
 *   in a list's template          data-field="FIELD" shows a field's
 *                                 value, data-day the day on which the
 *                                 entry was saved, <input type="checkbox"
 *                                 data-tick> lets the member tick the
 *                                 entry, <img data-photo> shows the
 *                                 entry's photo as a small picture, and
 *                                 a button there works on that one entry
 *   outside a template            data-count="LIST" is how many entries
 *                                 the list's last filter found,
 *                                 data-sum="FIELD" data-of="LIST" a
 *                                 number field's sum over them, and
 *                                 data-kinds="FIELD" data-of="LIST" how
 *                                 many different values a field has
 *                                 among them
 *
 * Tabs are the browser's own work: hidden radio inputs, a label for each,
 * and CSS. The photo box is no box that gives a value: its photo goes out
 * with a save, or with a question to an AI model. A button whose anoSkill
 * is none of the six that this file makes work does nothing: they are the
 * three for entries, "Make it a keeper", and the two that ask an AI
 * model.
 *
 * A photo. An entry can hold one photo. The answer that fills a list
 * holds no picture: it says of each entry whether it has a photo. The
 * small pictures are asked for after the list is filled, 30 at a time,
 * and only those that this file does not hold; each is opened with the
 * pod's own key and shown as an address of the browser's own. The opened
 * pictures are held here by the entry's id while the tool's page stands,
 * so a photo that stands in two lists is asked for once, and after a
 * save the small picture that was drawn for the save is put under the
 * new entry's id and nothing is asked for. A tap on a small picture
 * opens the wallet's own box with the picture of 720 pixels. When a
 * request for pictures fails, the pictures stay empty and the line says
 * the sentence of that failure. The full photo is never handed to the
 * wallet.
 *
 * A filter form can hold a box named sentence. When the member has typed
 * into it, the press of that form's button is a search of the tool's
 * photos by that sentence. Its answer has no count, no sum and no count
 * of kinds, and "Show more" sends back what the last answer handed out.
 * A list that such a search filled is not searched again by itself after
 * a save, a change or a delete: the deleted entries are taken out of it,
 * and changed values are written into its rows, from what the press
 * sent.
 *
 * A question. A button can ask an AI model: the small one or the large
 * one, by its row. Its press carries the text of the boxes of the row's
 * form, each under its box's name, and for a row whose with_photo is true
 * one photo: of a button outside every list's row the photo that the
 * member picked in the form's photo box, drawn anew as one picture, and
 * of a button inside a row of a list the photo of that row's entry, which
 * is saved already. Of a saved photo the press carries the entry's id
 * and the key of the photo's 720-pixel size, which is worked out from
 * that size's head. Such a press carries no tool's key. The masterpod
 * hands the instruction of the button's row, the text and the photo to
 * the model's company, and its answer comes as a stream of lines, which
 * is read while it arrives. The answer goes one of two ways. For a row
 * that names boxes in fills, it is one text for each of those boxes, and
 * each is put into its box of the row's form when the last line has
 * come; an empty text leaves its box as it is. For any other row it is
 * plain text, which is written into the place that carries
 * data-answer="NAME", NAME being the row's answer, piece by piece as it
 * arrives: for a button inside a row of a list the place of that same
 * row, and otherwise the place outside every row. Nothing is saved by a
 * question: the member reads what came, and taps Save.
 *
 * Which row of a list belongs to which entry, and which buttons are the
 * wallet's own "Show more", is kept in this file's memory and never in an
 * attribute of the page: a tool's page cannot name an entry or pose as
 * one of the wallet's buttons.
 */

/** The line at the bottom of the screen, which is the wallet's own: the moving bar while a press is under way, with a sentence under it while that press has one to say ("Searching the web…"); a sentence that says what was done; or a sentence that says what went wrong. */
export type ToolLine = { kind: 'working'; text?: string } | { kind: 'done' | 'failed'; text: string };

/** What the page of one tool gives this file: everything that needs one of the wallet's services. */
export interface ToolOwner {
  /** Sends one press of the button `button` of this tool, with what its anoSkill takes. Null when the anoPod encryption key is not in the wallet's memory, so that nothing was sent. */
  press(button: string, taken: Record<string, unknown>): Promise<ApiResponse<unknown> | null>;
  /** Sends one press of the button `button` whose anoSkill asks an AI model, with the boxes' text and the photo in `taken`, and hands each line of the answer to `onLine` while the answer arrives. Such a press carries no tool's key. */
  ask(button: string, taken: Record<string, unknown>, onLine: (line: unknown) => void): Promise<ApiResponse<LinesRead>>;
  /** Makes the photo of a form's photo box ready for a question to an AI model: one picture, drawn anew, as base64. Null when the browser cannot draw the file. */
  picture(file: Blob): Promise<string | null>;
  /** A new id for an entry, 32 random bytes as hex. */
  newEntryId(): string;
  /** The wallet's own box before a delete of `count` entries: true when the member chose Delete. */
  confirmDelete(count: number): Promise<boolean>;
  /** Makes the photo of a form's photo box ready for a save: the sizes that the tool keeps, each drawn anew, with the day, the time and the place that the file names. `small` is the small picture as it was drawn. Null when the browser cannot draw the file. */
  photo(file: Blob): Promise<{ photo: AnoToolPhoto; small: Blob } | null>;
  /** One size of the photos of some entries of this tool, at most 30, opened: `res` is the answer to the request, and `opened` holds for each entry the picture as an address of the browser's own, which this file hands back to the browser, or null for an entry whose picture did not come or did not open. `opened` is null when the request failed. */
  pictures(entryIds: string[], size: AnoToolPhotoSize): Promise<{ res: ApiResponse<unknown>; opened: { entryId: string; picture: string | null }[] | null }>;
  /** The keys of the sizes of one entry's photo, for a press of "Make it a keeper" and for a question about that photo: `res` is the answer to the request for the heads of the sizes, and `keys` holds one key for each size, as hex, the small picture's first and the 720-pixel picture's second, or is null when they could not be worked out. */
  photoKeys(entryId: string): Promise<{ res: ApiResponse<unknown>; keys: string[] | null }>;
  /** The wallet's own box before a photo is made a keeper: true when the member chose "Make it a keeper". */
  confirmKeeper(): Promise<boolean>;
  /** A photo of this tool was made a keeper: the wallet's list of keepers is of before it. */
  keeperMade(): void;
  /** Opens the wallet's own box for one photo. The box shows the picture once `picture` hands out its address, and says that the photo could not be loaded when it hands out null. */
  showPhoto(picture: Promise<string | null>): void;
  /** Shows the line at the bottom of the screen; null takes it away. */
  line(line: ToolLine | null): void;
  /** The wallet's words in the language on screen. */
  words(): Words;
  /** The locale tag of the language on screen, for a day. */
  tag(): string;
}

/** The frame's own page before anything of a tool is in it. */
const EMPTY_PAGE = '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>';

/** The wallet's own rules in the frame, in front of the tool's CSS: a white ground, dark letters, and a part that is marked hidden stays hidden whatever the tool's CSS says of its kind of element. */
const OWN_CSS = 'html{background:#fff;color:#1c1b1f}[hidden]{display:none!important}';

/** The elements that are taken out of a tool's page before it is shown. A script, iframe, frame, object or embed element can run a script file or hold a page of its own. A link or meta element can reach another address, or send the frame there, although the wallet's page policy names no other address, and a base element changes what the addresses in the page mean. */
const TAKEN_OUT = 'script, iframe, frame, object, embed, link, meta, base';

/** The anoSkills whose buttons this file makes work. */
const SKILLS = new Set(['save_entry', 'find_entries', 'change_entries', 'make_keeper', 'ask_small_model', 'ask_large_model']);

/** How many entries one answer of find_entries holds: the masterpod's number. The next page begins that many entries further on. */
const PAGE_ENTRIES = 30;

/** How many small pictures one request asks for at the most: the masterpod's number. */
const PICTURES_AT_A_TIME = 30;

/** The filter box that holds a sentence to search a tool's photos by. No field of a tool has this name. */
const SENTENCE = 'sentence';

/** A press that the masterpod could not take at that moment is sent again after this long, this many times at the most: a save, with the id that it has, and a search by a sentence. */
const RESEND_WAIT_MS = 5_000;
const RESENDS = 2;

/** How many photos a pod saves into its tools in any 24 hours, and how many keepers it saves in any 24 hours: the masterpod's two settings as production has them. Each stands in its sentence of the limit when the masterpod's refusal names no number. */
const PHOTOS_PER_DAY = 100;
const KEEPERS_PER_DAY = 40;

/** How many questions a pod's tools ask the small AI model on one day, and how many the large one: the masterpod's two settings as production has them. Each stands in the sentence of the day's questions when the masterpod's refusal names no number. */
const SMALL_QUESTIONS_PER_DAY = 200;
const LARGE_QUESTIONS_PER_DAY = 50;

/** How many entries one press changes or deletes at the most: the masterpod's number. */
const PRESS_ENTRIES_MAX = 100;

/** How many entries one tool holds at the most, for the sentence of a full tool: the masterpod's setting as production has it. The masterpod's refusal names no number. */
const TOOL_ENTRIES_MAX = 10_000;

/** The letters of a text box are at least this many pixels high: Safari zooms into the page when a box with smaller letters is tapped. */
const TEXT_BOX_MIN_PX = 16;

/** The kinds of input that are text boxes. With radio inputs and check boxes they are the inputs that are boxes of a form. */
const TEXT_INPUTS = new Set(['text', 'number', 'date', 'search']);

/** The half of a character pair that stands alone, which a box that counts its letters can leave at its end. The wallet's signing refuses a text that holds one. */
const LONE_HALF = /\p{Cs}/gu;

/** One list of a tool's page, as this file holds it. */
interface ToolList {
  name: string;
  /** The element that carries data-list. */
  element: Element;
  template: HTMLTemplateElement;
  /** The rows that the wallet put into the list, in their order. */
  rows: ToolRow[];
  /** The press of find_entries that the list is filled with: its button's name and its filter. Null for a list that no button fills. */
  last: ToolFind | null;
  /** Where the next page begins among the found entries; null when none is left, and for a list that a search by a sentence filled. */
  next: number | null;
  /** For a list that a search by a sentence filled: what the last answer handed out for "Show more" to send back, as it came; null when no entry is left to look through, and for every other list. */
  search: AnoToolSearchMore | null;
  /** The wallet's own button "Show more" under the list; null while there is none. */
  more: HTMLButtonElement | null;
}

/** One row of a list: the entry that it shows, whether that entry holds a photo, its values as the row shows them, and the nodes that the wallet put into the page for it. */
interface ToolRow {
  entryId: string;
  photo: boolean;
  values: Record<string, AnoToolValue>;
  nodes: ChildNode[];
}

/** One press of find_entries: the button's name and the filter boxes' values. */
interface ToolFind {
  button: string;
  filter: Record<string, string>;
}

/** True for an element, of whatever window. A node of the frame's page is no instance of this window's Element. */
function isElement(node: unknown): node is Element {
  return typeof node === 'object' && node !== null && (node as Node).nodeType === 1;
}

/**
 * What the browser itself answers for an element of the frame's page:
 * its parent, whether it fits a selector and what under it fits one, and
 * for a form its emptying and its look at its own boxes.
 * They are taken from the frame's window and called on the element, and
 * never read off the element: a box inside a form shadows the form's
 * own property of the same name. With a box named reset, `form.reset`
 * is that box and no function; with a box whose id is parentElement,
 * `form.parentElement` is that box, whose parent is the form again.
 */
interface OwnAnswers {
  parent(element: Element): Element | null;
  matches(element: Element, selector: string): boolean;
  all(element: Element, selector: string): Element[];
  reset(form: HTMLFormElement): void;
  reportValidity(form: HTMLFormElement): boolean;
}

function ownAnswers(view: Window & typeof globalThis): OwnAnswers {
  const parent = Object.getOwnPropertyDescriptor(view.Node.prototype, 'parentElement')?.get;
  const form = view.HTMLFormElement.prototype;
  const element = view.Element.prototype;
  if (parent === undefined) throw new Error('this browser has no parentElement of a node');
  return {
    parent: (element) => parent.call(element) as Element | null,
    matches: (one, selector) => element.matches.call(one, selector),
    all: (one, selector) => Array.from(element.querySelectorAll.call(one, selector)),
    reset: (one) => form.reset.call(one),
    reportValidity: (one) => form.reportValidity.call(one),
  };
}

/** Takes every element that TAKEN_OUT names out of `root`, inside every <template> too. */
function takeOut(root: ParentNode): void {
  for (const element of Array.from(root.querySelectorAll(TAKEN_OUT))) element.remove();
  for (const template of Array.from(root.querySelectorAll('template'))) takeOut(template.content);
}

/** A whole number, or a number as a text with a point for its decimals, with a comma between the thousands of its digits before the point: "2,340", "4,200.50". The decimals stay as they are. Any other text stays as it is. */
export function grouped(number: number | string): string {
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(String(number));
  return match === null ? String(number) : `${match[1]}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${match[3] ?? ''}`;
}

/**
 * A number as it was typed, in the form in which the masterpod takes one:
 * at least one digit before the point. A box can give ".5" and "5." as
 * they were typed (Chrome's number box gives ".5" so, and "5" for a typed
 * "5."), and the masterpod refuses both: so ".5" goes out as "0.5" and
 * "5." as "5". Any other text goes out as it is, and what is
 * no number then is refused by the masterpod with the field's name.
 */
export function numberOnWire(text: string): string {
  const match = /^(-?)(\d*)\.(\d*)$/.exec(text);
  if (match === null || (match[2] === '' && match[3] === '')) return text;
  return `${match[1]}${match[2] === '' ? '0' : match[2]}${match[3] === '' ? '' : `.${match[3]}`}`;
}

/** A day, YYYY-MM-DD, as the wallet writes every date, in the language whose tag is given: "Apr 13, 2026". A day has no time zone, so it reads the same wherever the phone is. A text that is no day stays as it is. */
function dayShown(day: string, tag: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : date.toLocaleDateString(tag, { dateStyle: 'medium', timeZone: 'UTC' });
}

/** The day on which an entry was saved, by the phone's own clock, as the wallet writes every date. */
function savedDayShown(savedAt: string, tag: string): string {
  const date = new Date(savedAt);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(tag, { dateStyle: 'medium' });
}

/**
 * The moment at which a day begins on the phone, `daysLater` days after
 * the day YYYY-MM-DD, as toISOString() writes a moment. The two filter
 * boxes for the day of a save go out so: day_from as the moment at which
 * its day begins, day_to as the moment at which the day after its day
 * begins, and the masterpod finds the entries that were saved from the
 * first moment on and before the second. So an entry's day is the
 * phone's. Null for a text that is no day of the calendar.
 */
function dayStart(day: string, daysLater: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return null;
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const start = new Date(0);
  start.setFullYear(year, month - 1, date);
  start.setHours(0, 0, 0, 0);
  if (start.getFullYear() !== year || start.getMonth() !== month - 1 || start.getDate() !== date) return null;
  start.setDate(date + daysLater);
  return Number.isNaN(start.getTime()) ? null : start.toISOString();
}

/**
 * What one box of a form gives, or null when it gives nothing. A text,
 * number, date or search input, a textarea and a select give what stands
 * in them. A radio input or a check box gives its value while it is
 * ticked. The spaces are cut off both ends, and a box that is empty then
 * gives nothing. An input of any other kind, a file box among them, is
 * no box.
 */
function given(box: Element): string | null {
  let value: string;
  if (box.localName === 'input') {
    const input = box as HTMLInputElement;
    if (input.type === 'checkbox' || input.type === 'radio') {
      if (!input.checked) return null;
    } else if (!TEXT_INPUTS.has(input.type)) {
      return null;
    }
    value = input.value;
  } else {
    value = (box as HTMLTextAreaElement | HTMLSelectElement).value;
  }
  const text = value.replace(LONE_HALF, '').trim();
  return text === '' ? null : text;
}

/** What the boxes of a form give, by the box's name, each name with the values of its boxes in the order of the page. */
function givenByName(form: HTMLFormElement): Map<string, string[]> {
  const byName = new Map<string, string[]>();
  for (const box of Array.from(form.querySelectorAll('input[name], textarea[name], select[name]'))) {
    const name = box.getAttribute('name') ?? '';
    const value = given(box);
    if (name === '' || value === null) continue;
    byName.set(name, [...(byName.get(name) ?? []), value]);
  }
  return byName;
}

/**
 * The values of a form's boxes for a save or a change, by the field's
 * name: only for the tool's fields, and only for a field whose boxes
 * gave something. A field of the kind tags takes every box of its name:
 * each value is cut at commas and at line breaks, the spaces are cut off
 * each tag, an empty tag is left out and a tag that stands twice counts
 * once. Every other kind takes the first box of its name that gives a
 * value; a number goes out as numberOnWire writes it.
 */
export function valuesOf(form: HTMLFormElement, fields: AnoToolField[]): Record<string, AnoToolValue> {
  const byName = givenByName(form);
  const values = new Map<string, AnoToolValue>();
  for (const field of fields) {
    const texts = byName.get(field.name);
    if (texts === undefined) continue;
    if (field.kind === 'tags') {
      const tags = [...new Set(texts.flatMap((text) => text.split(/[,\r\n]/)).map((tag) => tag.trim()).filter((tag) => tag !== ''))];
      if (tags.length > 0) values.set(field.name, tags);
    } else {
      values.set(field.name, field.kind === 'number' ? numberOnWire(texts[0]) : texts[0]);
    }
  }
  return Object.fromEntries(values);
}

/**
 * The values of a filter form's boxes, each a text by the box's name: of
 * each name the first box that gives a value, and nothing for a box that
 * the member left empty. The boxes day_from and day_to go out as moments
 * (dayStart). A box of a number field, with _min or _max after the
 * field's name or without, goes out as numberOnWire writes it. The box of
 * a tags field carries one tag.
 */
export function filterOf(form: HTMLFormElement, fields: AnoToolField[]): Record<string, string> {
  const filter = new Map<string, string>();
  for (const [name, texts] of givenByName(form)) {
    const text = texts[0];
    if (name === 'day_from' || name === 'day_to') {
      filter.set(name, dayStart(text, name === 'day_to' ? 1 : 0) ?? text);
      continue;
    }
    const edge = /^(.+)_(min|max)$/.exec(name);
    const field = fields.find((one) => one.name === name) ?? (edge === null ? undefined : fields.find((one) => one.name === edge[1]));
    filter.set(name, field?.kind === 'number' ? numberOnWire(text) : text);
  }
  return Object.fromEntries(filter);
}

/** The masterpod's word for why it refused, or an empty text. */
function errorOf(res: ApiResponse<unknown>): string {
  const body = res.body as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : '';
}

/** True for a filter that makes its press a search by a sentence: its box sentence holds more than spaces, which is how the masterpod tells such a press. */
function bySentence(filter: Record<string, string>): boolean {
  return Object.hasOwn(filter, SENTENCE) && filter[SENTENCE].trim() !== '';
}

/** A moment as the phone's own day, YYYY-MM-DD. A search by a sentence carries it, so that "yesterday" in a sentence is the member's yesterday. */
function ownDay(moment: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${String(moment.getFullYear()).padStart(4, '0')}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`;
}

/** The photo that a form's photo box holds: the file of the first <input type="file" name="photo"> of the form that holds one. Null when the form has no such box, and when none holds a file. */
function photoIn(form: HTMLFormElement): File | null {
  for (const box of Array.from(form.querySelectorAll('input[name="photo"]'))) {
    const input = box as HTMLInputElement;
    if (input.type === 'file' && input.files !== null && input.files.length > 0) return input.files[0];
  }
  return null;
}

/** The sentence of a limit of 24 hours with, when the masterpod named the moment at which the next one becomes free, in about how long that is: in whole hours, or in minutes when it is under an hour. The second sentence is the keepers' own, and it is worded as the Upload keepers page words it. */
function withWhen(reached: string, nextAt: unknown, words: Words): string {
  const left = typeof nextAt === 'string' ? Date.parse(nextAt) - Date.now() : Number.NaN;
  if (Number.isNaN(left)) return reached;
  const minutes = Math.max(1, Math.ceil(left / 60_000));
  return `${reached} ${minutes < 60 ? words.keepers.moreInMinutes(minutes) : words.keepers.moreInHours(Math.round(minutes / 60))}`;
}

/** True for the answer to a save that the masterpod could not take at that moment, or that did not come from the masterpod at all: no answer, the wallet server's own 502 for a masterpod that did not answer it, a 504, and a 503, which is the masterpod's `anotools busy` or `anotools unavailable` or the word of a server on the way. Such a save is sent again. `503 photos are off` is not: sending again changes nothing there. */
function saveAgain(res: ApiResponse<unknown>): boolean {
  return res.status === 0 || res.status === 502 || res.status === 504 || (res.status === 503 && errorOf(res) !== 'photos are off');
}

/** True for the answer to a search by a sentence that the masterpod was too busy to take at that moment (503 anotools busy): such a search is sent again. */
function searchAgain(res: ApiResponse<unknown>): boolean {
  return res.status === 503 && errorOf(res) === 'anotools busy';
}

/**
 * One tool's page in its frame. `open` builds it in `place` and fills its
 * lists; `close` takes it away. Everything it holds is in this object and
 * in the frame, for as long as the page of the tool stands, the pictures
 * that it opened among them: it keeps nothing of a tool between two
 * openings, and `close` hands every opened picture's address back to the
 * browser. What the masterpod answered is also in the wallet's activity
 * log, in the page's memory, among the newest calls, as every call's
 * answer is. Of an AI model's answer the log holds the status and how
 * many lines came, and none of its words.
 */
export class ToolFrame {
  private readonly frame: HTMLIFrameElement;
  /** The frame's own page, once it is loaded. */
  private page: Document | null = null;
  /** What the browser itself answers for an element of that page (ownAnswers), once it is loaded. */
  private own: OwnAnswers | null = null;
  /** What follows the height of the frame's page. */
  private watcher: ResizeObserver | null = null;
  /** The lists of the page, by their names, in the order of the page. */
  private readonly lists = new Map<string, ToolList>();
  /** For each element that the wallet put right into a list for an entry: that entry's row. */
  private readonly rowOf = new WeakMap<Element, ToolRow>();
  /** For each "Show more" button that the wallet put under a list: that list. */
  private readonly listOfMore = new WeakMap<Element, ToolList>();
  /** For a save that may have reached the masterpod although no answer said whether the entry is saved (no answer at all, or a status from 500 on): the id that went out, by the button's name, the values and, when the form's photo box held a photo, that file's name, size and time, as one text. The same button with the same values and the same photo goes out with that id again, so that the entry is saved once; the id is kept until an answer says yes or no to those values, or until the entry of that id was deleted on this page. */
  private readonly unanswered = new Map<string, string>();
  /** The small pictures that this file holds, by the entry's id, each as an address of the browser's own: the ones that were asked for and opened, and for an entry that was saved here the one that was drawn for the save. */
  private readonly small = new Map<string, string>();
  /** The pictures of 720 pixels that were opened for the box for one photo, by the entry's id. */
  private readonly medium = new Map<string, string>();
  /** The entries whose small picture is asked for at this moment: no second request names them. */
  private readonly asking = new Set<string>();
  /** The entries whose small picture was asked for and did not come or did not open: they are not asked for again while the page stands. */
  private readonly without = new Set<string>();
  /** The sentence of a request for small pictures that failed while a press was under way: it is shown when that press is over and has no sentence of its own. */
  private picturesLine: ToolLine | null = null;
  /** The last press ended with a sentence of its own: a request for small pictures that fails after it says nothing, so that what the press did stays in the line. */
  private answered = false;
  /** A press of this tool is under way: another tap on a button does nothing. A tap on a small picture opens its box all the same. */
  private busy = false;
  /** The page of the tool was left: an answer that comes now changes nothing. */
  private closed = false;
  /** Ends the wait of `open` for the frame's own page, which never loads once the frame is taken away. */
  private left: (() => void) | null = null;

  constructor(
    private readonly place: HTMLElement,
    private readonly tool: AnoTool,
    private readonly owner: ToolOwner,
  ) {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin allow-scripts');
    frame.setAttribute('scrolling', 'no');
    frame.setAttribute('srcdoc', EMPTY_PAGE);
    frame.title = tool.title;
    frame.style.display = 'block';
    frame.style.width = '100%';
    frame.style.height = '0';
    frame.style.border = '0';
    this.frame = frame;
  }

  /** Puts the frame into its place, builds the tool's page in it and fills each list once. It resolves when the lists are filled, or when the page of the tool was left meanwhile. */
  async open(): Promise<void> {
    const loaded = new Promise<void>((done) => {
      this.frame.addEventListener('load', () => done(), { once: true });
      this.left = done;
    });
    this.place.append(this.frame);
    await loaded;
    const page = this.frame.contentDocument;
    const view = this.frame.contentWindow;
    if (this.closed || page === null || view === null) return;
    this.page = page;
    this.own = ownAnswers(view as Window & typeof globalThis);
    this.build(page);
    await this.work(() => this.fillFirst());
  }

  /** Takes the frame away, and hands the address of every picture that was opened back to the browser. An answer that is still on its way changes nothing afterwards. */
  close(): void {
    this.closed = true;
    this.left?.();
    this.watcher?.disconnect();
    this.frame.remove();
    for (const address of [...this.small.values(), ...this.medium.values()]) URL.revokeObjectURL(address);
    this.small.clear();
    this.medium.clear();
  }

  // --- the page ----------------------------------------------------------------

  /** Builds the tool's page in the frame's own, empty page: steps 2 to 4 of this file's head, the two listeners, the lists, the text boxes' letters and the frame's height. */
  private build(page: Document): void {
    const read = new DOMParser().parseFromString(this.tool.html, 'text/html');
    takeOut(read);
    for (const css of [OWN_CSS, this.tool.css]) {
      const style = page.createElement('style');
      style.textContent = css;
      page.head.append(style);
    }
    // The wallet's two listeners, on the frame's page before anything of the tool is in it: every tap on a button, and a form that would be sent somewhere when a member presses Enter in a box.
    page.addEventListener('click', (event) => this.tapped(event));
    page.addEventListener('submit', (event) => event.preventDefault());
    for (const node of Array.from(read.body.childNodes)) page.body.append(page.importNode(node, true));

    for (const element of Array.from(page.querySelectorAll('[data-list]'))) {
      const name = element.getAttribute('data-list') ?? '';
      const template = Array.from(element.children).find((child) => child.localName === 'template' && 'content' in child);
      if (name === '' || template === undefined || this.lists.has(name)) continue;
      this.lists.set(name, { name, element, template: template as HTMLTemplateElement, rows: [], last: null, next: null, search: null, more: null });
    }
    this.widen(page);
    // The frame is as tall as its page and stays so: the tool's page scrolls with the wallet's page, never inside a box of its own.
    this.watcher = new ResizeObserver(() => this.fit());
    this.watcher.observe(page.documentElement);
    this.fit();
  }

  /** Makes the frame as tall as its page is now. */
  private fit(): void {
    if (this.page === null) return;
    const height = `${Math.ceil(this.page.documentElement.getBoundingClientRect().height)}px`;
    if (this.frame.style.height !== height) this.frame.style.height = height;
  }

  /** Gives letters of TEXT_BOX_MIN_PX pixels to every text box under `root` whose letters are smaller, in a way that a rule of the tool's CSS marked !important does not undo. */
  private widen(root: ParentNode): void {
    const view = this.frame.contentWindow;
    if (view === null) return;
    for (const box of Array.from(root.querySelectorAll<HTMLElement>('input, textarea, select'))) {
      if (box.localName === 'input' && !TEXT_INPUTS.has((box as HTMLInputElement).type)) continue;
      if (Number.parseFloat(view.getComputedStyle(box).fontSize) < TEXT_BOX_MIN_PX) box.style.setProperty('font-size', `${TEXT_BOX_MIN_PX}px`, 'important');
    }
  }

  /** The form of the page that carries data-form="name"; null when the page has none, and for a row that names no form. A form that stands inside a row of a list belongs to that row and is not read. */
  private formOf(name: string | null): HTMLFormElement | null {
    if (name === null || this.page === null) return null;
    for (const form of Array.from(this.page.querySelectorAll('form[data-form]'))) {
      if (form.getAttribute('data-form') === name && this.rowAround(form) === null) return form as HTMLFormElement;
    }
    return null;
  }

  /** The row of a list that `element` stands in, or is; null for an element outside every row. */
  private rowAround(element: Element): ToolRow | null {
    const own = this.own;
    if (own === null) return null;
    for (let at: Element | null = element; at !== null; at = own.parent(at)) {
      const row = this.rowOf.get(at);
      if (row !== undefined) return row;
    }
    return null;
  }

  // --- a tap ---------------------------------------------------------------------

  /** A tap anywhere in the frame's page: on one of the wallet's own "Show more" buttons, on a button of the tool's, on the small picture of an entry's photo, or on something else, which is the browser's own matter. */
  private tapped(event: Event): void {
    const target = event.target;
    if (!isElement(target)) return;
    const plain = target.closest('button');
    const list = plain === null ? undefined : this.listOfMore.get(plain);
    if (list !== undefined) {
      event.preventDefault();
      void this.showMore(list);
      return;
    }
    const button = target.closest('[data-button]');
    if (button !== null) {
      event.preventDefault();
      void this.press(button);
      return;
    }
    const picture = target.closest('img[data-photo]');
    const row = picture === null ? null : this.rowAround(picture);
    if (row === null || !row.photo) return;
    event.preventDefault();
    this.owner.showPhoto(this.mediumOf(row.entryId));
  }

  /**
   * A press of a button of the tool's page. A button with no row, and one
   * whose anoSkill this file does not make work, does nothing; and while
   * a press of this tool is under way, another tap does nothing. At a
   * press the cursor leaves the text box that it stood in: a phone's
   * keyboard closes then, and the line at the bottom of the screen,
   * which says what the press did, is in sight and not behind the
   * keyboard. A button that has the focus keeps it, so a member who
   * works with the keyboard stays where they are.
   */
  private async press(button: Element): Promise<void> {
    const name = button.getAttribute('data-button');
    const row = this.tool.buttons.find((one) => one.name === name);
    if (row === undefined || !SKILLS.has(row.skill) || this.busy) return;
    const cursor = this.page?.activeElement;
    if (isElement(cursor) && (cursor.localName === 'textarea' || cursor.localName === 'select' || (cursor.localName === 'input' && TEXT_INPUTS.has((cursor as HTMLInputElement).type)))) (cursor as HTMLElement).blur();
    await this.work(() =>
      row.skill === 'save_entry' ? this.save(row) : row.skill === 'find_entries' ? this.find(row) : row.skill === 'change_entries' ? this.change(row, button) : row.skill === 'make_keeper' ? this.keep(row, button) : this.ask(row, button),
    );
  }

  /** "Show more" under a list: the next entries of the find that filled it, put under the ones that stand there. Under a list that a search by a sentence filled, it sends back what the last answer handed out, and the masterpod looks through the next entries. */
  private async showMore(list: ToolList): Promise<void> {
    const { last, next, search } = list;
    if (this.busy || last === null || (next === null && search === null)) return;
    await this.work(async () => {
      const res = await this.fill(list, last, next ?? 0, search);
      return res !== null && res.ok ? this.noneFit(list) : this.refused(res);
    });
  }

  /**
   * One piece of work for a tap, or the first fill of the lists: taps on
   * buttons do nothing until it has ended. The sentence of the press
   * before goes away at its start, and at its end the line shows what
   * `run` returned: a sentence, or nothing. Work that throws ends with
   * the sentence of a press that failed. A request for small pictures
   * that failed while the work was under way is told at its end, when
   * the work has no sentence of its own and a picture is still missing.
   */
  private async work(run: () => Promise<ToolLine | null>): Promise<void> {
    this.busy = true;
    this.picturesLine = null;
    this.owner.line(null);
    let line: ToolLine | null;
    try {
      line = await run();
    } catch {
      line = this.failed(this.owner.words().anotools.failed);
    }
    this.busy = false;
    this.answered = line !== null;
    if (!this.closed) this.owner.line(line ?? (this.picturesMissing() ? this.picturesLine : null));
    this.picturesLine = null;
  }

  /** True while a row of a list holds a photo whose small picture is not there and is not on its way. A request that failed during a press is told at the press's end only then: the press's own fill may have fetched the pictures meanwhile. */
  private picturesMissing(): boolean {
    for (const list of this.lists.values()) {
      for (const row of list.rows) {
        if (row.photo && !this.small.has(row.entryId) && !this.without.has(row.entryId) && !this.asking.has(row.entryId)) return true;
      }
    }
    return false;
  }

  /** Sends one press, with the moving bar in the line while it is under way. */
  private send(button: string, taken: Record<string, unknown>): Promise<ApiResponse<unknown> | null> {
    this.owner.line({ kind: 'working' });
    return this.owner.press(button, taken);
  }

  /**
   * Sends one press, and sends the same press again after RESEND_WAIT_MS,
   * RESENDS times at the most, while `again` says of its answer that the
   * masterpod could not take the press at that moment. The bar moves the
   * whole time. Returns the last answer; null when the anoPod encryption
   * key is not in the wallet's memory, so that nothing was sent.
   */
  private async sendAgain(button: string, taken: Record<string, unknown>, again: (res: ApiResponse<unknown>) => boolean): Promise<ApiResponse<unknown> | null> {
    for (let sent = 0; ; sent += 1) {
      const res = await this.send(button, taken);
      if (res === null || res.ok || this.closed || sent >= RESENDS || !again(res)) return res;
      await new Promise((resolve) => setTimeout(resolve, RESEND_WAIT_MS));
      if (this.closed) return res;
    }
  }

  private failed(text: string): ToolLine {
    return { kind: 'failed', text };
  }

  /** The sentence for a press, or a request for a photo's keys, that the masterpod refused, that got no answer, or that was not sent because the anoPod encryption key is not in the wallet's memory (`res` null). */
  private refused(res: ApiResponse<unknown> | null): ToolLine {
    const words = this.owner.words();
    if (res === null) return this.failed(words.common.noKeyInRamSentence);
    const reason = errorOf(res);
    if (res.status === 400 && reason.startsWith('invalid value: ')) {
      const field = this.tool.fields.find((one) => one.name === reason.slice('invalid value: '.length));
      if (field !== undefined) return this.failed(words.anotools.boxRefused(field.label));
    }
    if (res.status === 400 && reason === 'entry too long') return this.failed(words.anotools.tooLong);
    if (res.status === 409 && reason === 'tool is full') return this.failed(words.anotools.full(grouped(TOOL_ENTRIES_MAX)));
    // The tool was deleted while its page stood open, in this wallet or by a request that was on its way.
    if (res.status === 404 && reason === 'tool not found') return this.failed(words.anotools.notYours);
    // A size of the photo that the masterpod, or the server that draws it again, could not read as a picture.
    if (res.status === 400 && (reason === 'invalid thumbnail' || reason === 'invalid medium' || reason === 'invalid original')) return this.failed(words.camera.unreadable);
    if (res.status === 429 && (reason === 'too many photos today' || reason === 'too many keepers today')) {
      const { nextAt, perDay } = res.body as { nextAt?: unknown; perDay?: unknown };
      const limit = (fallback: number) => (typeof perDay === 'number' ? perDay : fallback);
      return this.failed(withWhen(reason === 'too many photos today' ? words.anotools.photosLimit(limit(PHOTOS_PER_DAY)) : words.keepers.limitReached(limit(KEEPERS_PER_DAY)), nextAt, words));
    }
    return this.failed(words.anotools.failed);
  }

  /** The sentence for a request for pictures that failed. Null for the two answers that say the request itself was shaped wrong: the pictures stay empty then, and nothing is said. */
  private picturesRefused(res: ApiResponse<unknown>): ToolLine | null {
    const reason = errorOf(res);
    return res.status === 400 && (reason === 'invalid entryIds' || reason === 'invalid size') ? null : this.refused(res);
  }

  /** The sentence for a list that a search by a sentence filled with nothing and that has nothing left to look through; null for any other list. It stays in the line until the next press, as the list under it stays empty. */
  private noneFit(list: ToolList): ToolLine | null {
    return list.last !== null && bySentence(list.last.filter) && list.rows.length === 0 && list.search === null ? this.failed(this.owner.words().anotools.noneFit) : null;
  }

  // --- the six anoSkills -------------------------------------------------------------

  /**
   * "Save an entry". The browser is asked first whether the form's boxes
   * are filled in as the page asks (required, min, max, maxlength): when
   * they are not, it marks the box and nothing is sent. Then the values
   * of the form's boxes go out with an id that the wallet makes for the
   * entry. After the masterpod's yes the form is emptied and the page's
   * lists are filled again, as fillAgain says.
   *
   * When the form's photo box holds a photo, the photo goes out with the
   * values: the day, the time and the place are read from its file, and
   * the sizes that the tool keeps are drawn, before anything is sent. A
   * file that the browser cannot draw is not sent, and the line says so.
   * A photo alone is a save: such a press carries no value. After the
   * save, the small picture that was drawn stands under the new entry's
   * id, so the lists show it and it is not asked for.
   *
   * A save that the masterpod could not take at that moment, or whose
   * answer did not come, is sent again by itself (sendAgain, saveAgain),
   * with the same id, so that an entry and its photo are saved once: the
   * masterpod answers a second arrival of an id that it has with the
   * entry it has.
   *
   * A press that still got no answer, or an answer with a status from
   * 500 on, may have saved the entry all the same. So the id of such a
   * press is kept, and the same values with the same photo go out with
   * it again at the member's next tap: the masterpod then answers that
   * it has the entry, and nothing is saved twice. Other values, or
   * another photo, are another entry and get an id of their own: the
   * masterpod does not look at the values of an id that it has, so a
   * correction that went out with the first id would be lost without a
   * word.
   */
  private async save(row: AnoToolButton): Promise<ToolLine | null> {
    const words = this.owner.words();
    const form = this.formOf(row.form);
    const own = this.own;
    if (form === null || own === null) return this.failed(words.anotools.failed);
    if (!own.reportValidity(form)) return this.failed(words.anotools.boxMarked);
    const values = valuesOf(form, this.tool.fields);
    const file = photoIn(form);
    if (Object.keys(values).length === 0 && file === null) return this.failed(words.anotools.nothing);
    let made: { photo: AnoToolPhoto; small: Blob } | null = null;
    if (file !== null) {
      // Drawing a photo takes a moment on a phone: the bar moves from here on.
      this.owner.line({ kind: 'working' });
      try {
        made = await this.owner.photo(file);
      } catch {
        made = null;
      }
      if (this.closed) return null;
      if (made === null) return this.failed(words.camera.unreadable);
    }
    const tried = `${row.name}\n${JSON.stringify(values)}${file === null ? '' : `\n${file.name}\n${file.size}\n${file.lastModified}`}`;
    const entryId = this.unanswered.get(tried) ?? this.owner.newEntryId();
    const res = await this.sendAgain(row.name, made === null ? { entryId, values } : { entryId, values, photo: made.photo }, saveAgain);
    if (this.closed) return null;
    if (res === null) return this.refused(res);
    if (!res.ok) {
      if (res.status === 0 || res.status >= 500) this.unanswered.set(tried, entryId);
      else this.unanswered.delete(tried);
      return this.refused(res);
    }
    this.unanswered.delete(tried);
    if (made !== null && !this.small.has(entryId)) this.small.set(entryId, URL.createObjectURL(made.small));
    own.reset(form);
    await this.fillAgain();
    return { kind: 'done', text: words.anotools.saved };
  }

  /** "Find entries": the list that the button's row names is filled with what the boxes of its filter form find, from the first entry on. With a sentence in the form's box sentence, it is a search of the tool's photos by that sentence; when it finds none and has none left to look through, the line says so. */
  private async find(row: AnoToolButton): Promise<ToolLine | null> {
    const list = row.list === null ? undefined : this.lists.get(row.list);
    if (list === undefined) return null;
    const filter = this.filterFor(row);
    if (filter === null) return this.failed(this.owner.words().anotools.failed);
    const find = { button: row.name, filter };
    const res = await this.fill(list, find);
    if (res === null || !res.ok) return this.refused(res);
    list.last = find;
    return this.noneFit(list);
  }

  /**
   * "Change or delete entries". A button that stands inside a row of a
   * list works on that one entry; any other works on the ticked entries
   * of the list that its row names. A row that deletes asks first, with
   * the wallet's own box. Any other row writes the values of its form's
   * boxes into the entries; a box that the member left empty changes
   * nothing. Afterwards the page's lists are filled again, as fillAgain
   * says, also when the masterpod found one of the entries gone.
   */
  private async change(row: AnoToolButton, button: Element): Promise<ToolLine | null> {
    const words = this.owner.words().anotools;
    const own = this.rowAround(button);
    const list = row.list === null ? undefined : this.lists.get(row.list);
    const entryIds = own !== null ? [own.entryId] : list === undefined ? [] : this.ticked(list);
    if (entryIds.length === 0) return this.failed(words.noneTicked);
    if (entryIds.length > PRESS_ENTRIES_MAX) return this.failed(words.tooManyTicked(grouped(entryIds.length), grouped(PRESS_ENTRIES_MAX)));

    if (row.delete) {
      if (!(await this.owner.confirmDelete(entryIds.length)) || this.closed) return null;
      const res = await this.send(row.name, { entryIds });
      if (this.closed) return null;
      if (res === null || !res.ok) return this.refused(res);
      const deleted = (res.body as { deleted?: unknown } | null)?.deleted;
      // The id of a save that got no answer is kept for a second try (unanswered). Once its entry was deleted here it is forgotten: the masterpod would answer that second try with the entry that it had, and nothing would be saved.
      for (const [tried, id] of this.unanswered) {
        if (entryIds.includes(id)) this.unanswered.delete(tried);
      }
      await this.fillAgain({ deleted: entryIds });
      return { kind: 'done', text: words.deleted(typeof deleted === 'number' ? deleted : entryIds.length) };
    }

    const form = this.formOf(row.form);
    if (form === null) return this.failed(words.failed);
    const values = valuesOf(form, this.tool.fields);
    if (Object.keys(values).length === 0) return this.failed(words.nothing);
    const res = await this.send(row.name, { entryIds, values });
    if (this.closed) return null;
    if (res === null || !res.ok) {
      if (res !== null && res.status === 404 && errorOf(res) === 'entry not found') await this.fillAgain();
      return this.refused(res);
    }
    const changed = (res.body as { changed?: unknown } | null)?.changed;
    await this.fillAgain({ changed: entryIds, values });
    return { kind: 'done', text: words.changed(typeof changed === 'number' ? changed : entryIds.length) };
  }

  /**
   * "Make it a keeper": the photo of one entry becomes a keeper, a photo
   * that the pod keeps for a long time. The button stands inside a row of
   * a list and works on that row's entry. For an entry without a photo
   * the line says so, and nothing is sent. The wallet's own box asks
   * first. Then the heads of the photo's sizes are read, the key of each
   * size is worked out from its head, and the press carries those keys:
   * with them the masterpod opens that one photo and saves it as a
   * keeper. The keys are not held after the press. A photo that is a
   * keeper already is not made one a second time: the masterpod answers
   * with the keeper that is there, and the line says so. The entry stays
   * as it is.
   */
  private async keep(row: AnoToolButton, button: Element): Promise<ToolLine | null> {
    const words = this.owner.words().anotools;
    const own = this.rowAround(button);
    if (own === null) return null;
    if (!own.photo) return this.failed(words.noPhoto);
    if (!(await this.owner.confirmKeeper()) || this.closed) return null;
    this.owner.line({ kind: 'working' });
    const found = await this.owner.photoKeys(own.entryId);
    if (this.closed) return null;
    if (!found.res.ok) return this.refused(found.res);
    if (found.keys === null) {
      // The entry is gone, or its photo's file is not there to read: the lists that the masterpod fills are read again. A list that a search by a sentence filled keeps its row.
      await this.fillAgain();
      return this.failed(words.failed);
    }
    const res = await this.send(row.name, { entryId: own.entryId, keys: found.keys });
    if (this.closed) return null;
    if (res === null || !res.ok) {
      // The entry has ended meanwhile: the lists are read again, and a list that a search by a sentence filled loses its row.
      if (res !== null && res.status === 404 && errorOf(res) === 'entry not found') await this.fillAgain({ deleted: [own.entryId] });
      return this.refused(res);
    }
    this.owner.keeperMade();
    return { kind: 'done', text: res.status === 201 ? words.keeperMade : words.keeperAlready };
  }

  /**
   * "Ask the small model" and "Ask the large model": one question to an
   * AI model, and its answer. The press carries the text of the boxes of
   * the row's form, each under its box's name; several boxes of one
   * name, such as ticked check boxes, are joined with a comma. The
   * browser is not asked whether the boxes are filled in as the page
   * asks: a box that a save requires can be the very box that the model
   * fills.
   *
   * For a row whose with_photo is true, one photo goes along. A button
   * outside every row of a list sends the photo of the form's photo box,
   * drawn anew as one picture; with none picked the line says so, and a
   * file that the browser cannot draw is not sent. A button inside a row
   * of a list sends that row's saved photo: the heads of its sizes are
   * read, the key of the 720-pixel size is worked out, and the press
   * carries the entry's id and that key. For an entry without a photo
   * the line says so. With no text and no photo, the line asks for one,
   * and nothing is sent.
   *
   * The answer is read line by line while it arrives. The bar moves the
   * whole time, and while the model searches the web the line says so
   * under the bar. An answer that is plain text is written into its
   * places (answerPlaces), which are emptied when the press goes out. An
   * answer that fills boxes comes whole in the last line and is put into
   * the boxes then (put); an answer that did not end leaves every box as
   * it is. When the model reached its longest answer, a plain text stays
   * as far as it came. An answer that ended and holds no text at all is
   * told as one that the model did not give. A stream that breaks off
   * with no last line is an answer that was cut off. A question is sent
   * once: it is not sent again by itself.
   */
  private async ask(row: AnoToolButton, button: Element): Promise<ToolLine | null> {
    const words = this.owner.words();
    const form = this.formOf(row.form);
    if (form === null || this.own === null) return this.failed(words.anotools.failed);
    const around = this.rowAround(button);
    const fills = row.fills.length > 0;
    const values: Record<string, string> = {};
    for (const [name, texts] of givenByName(form)) values[name] = texts.join(', ');
    const taken: Record<string, unknown> = { values };

    if (row.with_photo && around !== null) {
      if (!around.photo) return this.failed(words.anotools.noPhoto);
      this.owner.line({ kind: 'working' });
      const found = await this.owner.photoKeys(around.entryId);
      if (this.closed) return null;
      if (!found.res.ok) return this.refused(found.res);
      if (found.keys === null || found.keys.length < 2) {
        // The entry is gone, or its photo's file is not there to read: the lists that the masterpod fills are read again.
        await this.fillAgain();
        return this.failed(words.anotools.failed);
      }
      taken['entryId'] = around.entryId;
      taken['photoKey'] = found.keys[1];
    } else if (row.with_photo) {
      const file = photoIn(form);
      if (file === null) return this.failed(words.anotools.pickPhoto);
      // Drawing a photo takes a moment on a phone: the bar moves from here on.
      this.owner.line({ kind: 'working' });
      let picture: string | null;
      try {
        picture = await this.owner.picture(file);
      } catch {
        picture = null;
      }
      if (this.closed) return null;
      if (picture === null) return this.failed(words.camera.unreadable);
      taken['picture'] = picture;
    } else if (Object.keys(values).length === 0) {
      return this.failed(words.anotools.nothing);
    }

    const places = fills || row.answer === null ? [] : this.answerPlaces(row.answer, around);
    for (const place of places) place.textContent = '';
    let written = '';
    let searching = false;
    let last: { stop: 'end' | 'length' | 'refused'; values: unknown } | { error: string } | null = null;
    this.owner.line({ kind: 'working' });
    const res = await this.owner.ask(row.name, taken, (line) => {
      if (this.closed || typeof line !== 'object' || line === null) return;
      const piece = line as { text?: unknown; searching?: unknown; done?: unknown; stop?: unknown; values?: unknown; error?: unknown };
      if (typeof piece.text === 'string') {
        // The next piece of the answer takes the words on a search away.
        if (searching) this.owner.line({ kind: 'working' });
        searching = false;
        written += piece.text;
        for (const place of places) place.textContent = written;
      } else if (piece.searching === true) {
        searching = true;
        this.owner.line({ kind: 'working', text: words.anotools.searching });
      } else if (piece.done === true) {
        last = { stop: piece.stop === 'length' || piece.stop === 'refused' ? piece.stop : 'end', values: piece.values };
      } else if (typeof piece.error === 'string') {
        last = { error: piece.error };
      }
    });
    if (this.closed) return null;
    if (!res.ok) {
      // The entry has ended meanwhile: the lists are read again, and a list that a search by a sentence filled loses its row.
      if (around !== null && res.status === 404 && errorOf(res) === 'entry not found') await this.fillAgain({ deleted: [around.entryId] });
      return this.questionRefused(res, row);
    }
    const ended = last as { stop: 'end' | 'length' | 'refused'; values: unknown } | { error: string } | null;
    if (ended === null) return this.failed(words.anotools.answerCut);
    if ('error' in ended) return this.failed(ended.error === 'anotools busy' ? words.anotools.modelBusy : ended.error === 'answer cut off' ? words.anotools.answerCut : words.anotools.failed);
    if (ended.stop === 'refused') return this.failed(words.anotools.declined);
    if (ended.stop === 'length') return this.failed(fills ? words.anotools.answerLongBoxes : words.anotools.answerLong);
    if (!fills) return written.trim() === '' ? this.failed(words.anotools.declined) : null;
    if (typeof ended.values !== 'object' || ended.values === null) return this.failed(words.anotools.answerCut);
    const answers = ended.values as Record<string, unknown>;
    let given = false;
    for (const name of row.fills) {
      const text = Object.hasOwn(answers, name) ? answers[name] : null;
      // An empty text leaves its box as it is.
      if (typeof text !== 'string' || text.trim() === '') continue;
      given = true;
      this.put(form, name, text);
    }
    return given ? { kind: 'done', text: words.anotools.filled } : this.failed(words.anotools.declined);
  }

  /** The places for the plain-text answer of a button: every element that carries data-answer="name" in the row of a list that the button stands in, or, for a button outside every row, outside every row. */
  private answerPlaces(name: string, row: ToolRow | null): Element[] {
    if (this.page === null) return [];
    const named = (place: Element) => place.getAttribute('data-answer') === name;
    if (row !== null) return row.nodes.flatMap((node) => (isElement(node) ? this.within(node, '[data-answer]') : [])).filter(named);
    return Array.from(this.page.querySelectorAll('[data-answer]')).filter((place) => named(place) && this.rowAround(place) === null);
  }

  /**
   * Puts one text of an answer into the boxes of `form` that carry
   * `name`, each by its kind. A text, number, date or search box and a
   * textarea get the text; a number box or a date box takes only what
   * the browser takes as a number or a date, and stays as it was for any
   * other text. A select picks the option whose value is the text, or
   * else the one whose words are the text; with no such option it stays
   * as it is. Of radio inputs the one whose value is the text is ticked.
   * Check boxes: the text is cut at commas, and a box is ticked when its
   * value is among the pieces and unticked otherwise. Any other input,
   * the photo box among them, is left alone. The browser itself is asked
   * for the form's boxes (ownAnswers), and the text goes in as a box's
   * value, never as HTML.
   */
  private put(form: HTMLFormElement, name: string, text: string): void {
    const own = this.own;
    if (own === null) return;
    const pieces = text.split(',').map((piece) => piece.trim()).filter((piece) => piece !== '');
    for (const box of own.all(form, 'input[name], textarea[name], select[name]')) {
      if (box.getAttribute('name') !== name) continue;
      if (box.localName === 'select') {
        const options = own.all(box, 'option') as HTMLOptionElement[];
        const option = options.find((one) => one.value === text) ?? options.find((one) => one.text === text);
        if (option !== undefined) option.selected = true;
      } else if (box.localName === 'textarea') {
        (box as HTMLTextAreaElement).value = text;
      } else {
        const input = box as HTMLInputElement;
        if (input.type === 'radio') {
          if (input.value === text) input.checked = true;
        } else if (input.type === 'checkbox') {
          input.checked = pieces.includes(input.value);
        } else if (TEXT_INPUTS.has(input.type)) {
          const before = input.value;
          input.value = text;
          if (input.value === '') input.value = before;
        }
      }
    }
  }

  /** The sentence for a question that the masterpod refused or that got no answer: a model that is switched off, a question that is too long, a picture that the masterpod could not read as one, and the day's questions, with the limit and with the phone's own time of the moment at which the masterpod's day ends. Everything else as every press (refused). */
  private questionRefused(res: ApiResponse<unknown>, row: AnoToolButton): ToolLine {
    const words = this.owner.words();
    const reason = errorOf(res);
    if (res.status === 503 && (reason === 'small model is off' || reason === 'large model is off')) return this.failed(words.anotools.modelOff);
    if (res.status === 400 && reason === 'question too long') return this.failed(words.anotools.questionTooLong);
    if (res.status === 400 && reason === 'invalid picture') return this.failed(words.camera.unreadable);
    if (res.status === 429 && reason === 'too many questions today') {
      const { nextAt, perDay } = res.body as { nextAt?: unknown; perDay?: unknown };
      const limit = typeof perDay === 'number' ? perDay : row.skill === 'ask_large_model' ? LARGE_QUESTIONS_PER_DAY : SMALL_QUESTIONS_PER_DAY;
      // The masterpod's day is a day of UTC: when the refusal names no moment, it ends at the next midnight of UTC.
      const now = new Date();
      const named = typeof nextAt === 'string' ? new Date(nextAt) : new Date(Number.NaN);
      const end = Number.isNaN(named.getTime()) ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)) : named;
      return this.failed(words.anotools.questionsLimit(limit, end.toLocaleTimeString(this.owner.tag(), { hour: 'numeric', minute: '2-digit' })));
    }
    return this.refused(res);
  }

  // --- the lists -----------------------------------------------------------------------

  /** The filter of a button of find_entries as the page has it at this moment: the boxes of the form that its row names, or no filter for a row that names none. Null when the row names a form that the page does not have. */
  private filterFor(row: AnoToolButton): Record<string, string> | null {
    if (row.form === null) return {};
    const form = this.formOf(row.form);
    return form === null ? null : filterOf(form, this.tool.fields);
  }

  /**
   * The first fill, when the tool opens: for each list the wallet
   * presses, by itself, the first button of find_entries whose row names
   * that list, with that button's filter form as the page has it. A list
   * that no row names stays empty. The line shows the sentence of a fill
   * that failed, and nothing when all are filled.
   */
  private async fillFirst(): Promise<ToolLine | null> {
    let line: ToolLine | null = null;
    for (const list of this.lists.values()) {
      const row = this.tool.buttons.find((one) => one.skill === 'find_entries' && one.list === list.name);
      const filter = row === undefined ? null : this.filterFor(row);
      if (row === undefined || filter === null) continue;
      list.last = { button: row.name, filter };
      const res = await this.fill(list, list.last, 0);
      if (this.closed) return null;
      if (res === null || !res.ok) line = this.refused(res);
      // Without the anoPod encryption key no press is sent: the other lists are not tried.
      if (res === null) break;
    }
    return line;
  }

  /**
   * After a save, a change or a delete: every list is filled again with
   * the find that it was filled with last, from the first entry on. A
   * fill that fails now leaves its list as it stood; the line says what
   * the press itself did. A list that a search by a sentence filled is
   * not searched again: `sent` says what the press deleted or changed,
   * and the list is mended from it (mend).
   */
  private async fillAgain(sent: { deleted?: string[]; changed?: string[]; values?: Record<string, AnoToolValue> } = {}): Promise<void> {
    for (const list of this.lists.values()) {
      if (list.last === null || this.closed) continue;
      if (bySentence(list.last.filter)) {
        this.mend(list, sent);
        continue;
      }
      try {
        await this.fill(list, list.last);
      } catch {
        // The list stays as it stood.
      }
    }
  }

  /**
   * A list that a search by a sentence filled, after a press that deleted
   * or changed entries: the deleted entries' rows are taken out of it,
   * and the values that the press sent are written into the rows of the
   * changed entries, whose ticks are taken off, as a list that is filled
   * again has them. Nothing is asked of the masterpod for it. The place
   * for the list's count then says how many entries the list shows.
   */
  private mend(list: ToolList, sent: { deleted?: string[]; changed?: string[]; values?: Record<string, AnoToolValue> }): void {
    if (this.page === null) return;
    if (sent.deleted !== undefined) {
      const gone = new Set(sent.deleted);
      for (const row of list.rows) {
        if (gone.has(row.entryId)) for (const node of row.nodes) node.remove();
      }
      list.rows = list.rows.filter((row) => !gone.has(row.entryId));
    }
    if (sent.changed !== undefined && sent.values !== undefined) {
      const changed = new Set(sent.changed);
      const tag = this.owner.tag();
      for (const row of list.rows) {
        if (!changed.has(row.entryId)) continue;
        row.values = { ...row.values, ...sent.values };
        for (const node of row.nodes) {
          if (!isElement(node)) continue;
          for (const place of this.within(node, '[data-field]')) place.textContent = this.shown(place.getAttribute('data-field') ?? '', row.values, tag);
          // In a list that is filled again a changed entry's row is a new one and is not ticked: here the tick is taken off.
          for (const tick of this.within(node, 'input[data-tick]')) (tick as HTMLInputElement).checked = false;
        }
      }
    }
    this.writeCounts(this.page, list, null);
  }

  /**
   * One press of find_entries for a list, and its answer written into
   * the page. With `offset` 0 the rows that stood in the list are taken
   * out first; with any other the new rows go under them. An entry that
   * stands in the list already is not put in a second time. Then the
   * counts of the list are written, the wallet's own "Show more" stands
   * under the list while entries are left, and the small pictures of
   * the list's photos are asked for.
   *
   * A filter that holds a sentence makes the press a search by that
   * sentence. It carries the phone's own date and no offset. With
   * `more`, which is what the answer before handed out, it is "Show
   * more": it carries `more` in the place of the date, and its entries
   * go under the ones that stand in the list. A search that the
   * masterpod was too busy for is sent again by itself.
   */
  private async fill(list: ToolList, find: ToolFind, offset = 0, more: AnoToolSearchMore | null = null): Promise<ApiResponse<unknown> | null> {
    const search = bySentence(find.filter);
    const fresh = search ? more === null : offset === 0;
    const res = !search
      ? await this.send(find.button, { filter: find.filter, offset, kinds: this.kindsCounted(list) })
      : await this.sendAgain(find.button, more === null ? { filter: find.filter, today: ownDay(new Date()) } : { filter: find.filter, search: more }, searchAgain);
    if (res === null || !res.ok || this.closed || this.page === null) return res;
    const found = res.body as AnoToolFound;
    if (fresh) {
      for (const row of list.rows) for (const node of row.nodes) node.remove();
      list.rows = [];
    }
    const held = new Set(list.rows.map((row) => row.entryId));
    for (const entry of found.entries) {
      if (!held.has(entry.entryId)) this.addRow(list, entry);
    }
    this.widen(list.element);
    list.next = !search && found.more ? offset + PAGE_ENTRIES : null;
    list.search = search ? (found.search ?? null) : null;
    this.placeMore(this.page, list);
    this.writeCounts(this.page, list, search ? null : found);
    void this.askPictures();
    return res;
  }

  /** One entry as a row of a list: what stands in the list's template, once more, with the entry's values written into its places, each as text, and with the entry's small picture in its places for a photo when this file holds it. */
  private addRow(list: ToolList, entry: AnoToolEntry): void {
    const tag = this.owner.tag();
    const copy = list.template.content.cloneNode(true) as DocumentFragment;
    for (const place of Array.from(copy.querySelectorAll('[data-field]'))) place.textContent = this.shown(place.getAttribute('data-field') ?? '', entry.values, tag);
    for (const place of Array.from(copy.querySelectorAll('[data-day]'))) place.textContent = savedDayShown(entry.savedAt, tag);
    const row: ToolRow = { entryId: entry.entryId, photo: entry.photo === true, values: entry.values, nodes: Array.from(copy.childNodes) };
    for (const node of row.nodes) {
      if (isElement(node)) this.rowOf.set(node, row);
    }
    const picture = row.photo ? this.small.get(row.entryId) : undefined;
    if (picture !== undefined) this.showSmall(row, picture);
    list.element.append(copy);
    list.rows.push(row);
  }

  /** The elements of a row's node that fit a selector, the node itself among them when it fits. The browser itself is asked (ownAnswers): a row can be a form, and a box of a form shadows the form's own property of its name. */
  private within(node: Element, selector: string): Element[] {
    const own = this.own;
    return own === null ? [] : [...(own.matches(node, selector) ? [node] : []), ...own.all(node, selector)];
  }

  // --- the pictures ----------------------------------------------------------------------

  /** Puts a small picture into the places for a photo of one row: every <img data-photo> of it. */
  private showSmall(row: ToolRow, address: string): void {
    for (const node of row.nodes) {
      if (!isElement(node)) continue;
      for (const image of this.within(node, 'img[data-photo]')) (image as HTMLImageElement).src = address;
    }
  }

  /**
   * Asks for the small pictures of the entries on the page's lists that
   * hold a photo and whose small picture this file does not hold, 30 in
   * a request at the most, and shows each in every row of every list
   * that shows its entry. It is no press: no bar moves for it, and a tap
   * works meanwhile. An entry that is asked for at this moment is not
   * asked for by a second call, so a photo that stands in two lists is
   * asked for once. After a request that failed, its pictures stay empty
   * and are asked for again when a list is filled next, and the line says
   * the sentence of that failure (picturesRefused); a press's own
   * sentence is not painted over by it. A picture that did not come, or
   * did not open, stays empty while the page stands.
   */
  private async askPictures(): Promise<void> {
    const wanted = new Set<string>();
    for (const list of this.lists.values()) {
      for (const row of list.rows) {
        if (row.photo && !this.small.has(row.entryId) && !this.asking.has(row.entryId) && !this.without.has(row.entryId)) wanted.add(row.entryId);
      }
    }
    const ids = [...wanted];
    for (const id of ids) this.asking.add(id);
    for (let from = 0; from < ids.length; from += PICTURES_AT_A_TIME) {
      const some = ids.slice(from, from + PICTURES_AT_A_TIME);
      let opened: { entryId: string; picture: string | null }[] | null = null;
      let line: ToolLine | null = null;
      try {
        if (!this.closed) {
          const got = await this.owner.pictures(some, 'thumbnail');
          opened = got.opened;
          if (opened === null) line = this.picturesRefused(got.res);
        }
      } catch {
        line = this.failed(this.owner.words().anotools.failed);
      }
      for (const id of some) this.asking.delete(id);
      if (line !== null && !this.closed) {
        // While a press is under way the sentence waits for its end (work); after a press that said something it is left out.
        if (this.busy) this.picturesLine = line;
        else if (!this.answered) this.owner.line(line);
      }
      for (const one of opened ?? []) {
        if (one.picture === null) {
          this.without.add(one.entryId);
        } else if (this.closed || this.small.has(one.entryId)) {
          // The page was left meanwhile, or a save put its own small picture under this id: this one goes back to the browser.
          URL.revokeObjectURL(one.picture);
        } else {
          this.small.set(one.entryId, one.picture);
          for (const list of this.lists.values()) {
            for (const row of list.rows) {
              if (row.entryId === one.entryId) this.showSmall(row, one.picture);
            }
          }
        }
      }
    }
  }

  /**
   * An entry's picture of 720 pixels, for the box for one photo, as an
   * address of the browser's own: asked for at the first tap on that
   * entry's small picture, opened, and held while the page stands. Null
   * when it did not come or did not open. When the request itself
   * failed, the line says the sentence of that failure, unless a press
   * is under way, whose bar stays.
   */
  private async mediumOf(entryId: string): Promise<string | null> {
    const held = this.medium.get(entryId);
    if (held !== undefined) return held;
    let opened: { entryId: string; picture: string | null }[] | null = null;
    let line: ToolLine | null = null;
    try {
      const got = await this.owner.pictures([entryId], 'medium');
      opened = got.opened;
      if (opened === null) line = this.picturesRefused(got.res);
    } catch {
      line = this.failed(this.owner.words().anotools.failed);
    }
    if (line !== null && !this.closed && !this.busy) this.owner.line(line);
    const picture = opened?.find((one) => one.entryId === entryId)?.picture ?? null;
    if (picture === null) return null;
    // The page was left meanwhile, or a second tap for the same entry was the faster one: this one goes back to the browser.
    const first = this.medium.get(entryId);
    if (this.closed || first !== undefined) {
      URL.revokeObjectURL(picture);
      return first ?? null;
    }
    this.medium.set(entryId, picture);
    return picture;
  }

  /** A field's value of an entry as a list shows it: a text and a choice as they were saved, a number with its digits grouped, a day as the wallet writes every date, tags with a comma between them. Nothing for a field that the entry has no value for, and for a name that is no field of the tool. */
  private shown(name: string, values: Record<string, AnoToolValue>, tag: string): string {
    const field = this.tool.fields.find((one) => one.name === name);
    if (field === undefined || !Object.hasOwn(values, name)) return '';
    const value = values[name];
    if (field.kind === 'tags') return Array.isArray(value) ? value.join(', ') : '';
    if (typeof value !== 'string') return '';
    return field.kind === 'number' ? grouped(value) : field.kind === 'day' ? dayShown(value, tag) : value;
  }

  /** The wallet's own button "Show more" under a list: there while entries are left after the ones that stand in it, or, for a list that a search by a sentence filled, while entries are left to look through. Under a list that is a part of a table it stands under the table. */
  private placeMore(page: Document, list: ToolList): void {
    if (list.next === null && list.search === null) {
      list.more?.remove();
      list.more = null;
      return;
    }
    if (list.more !== null) return;
    const button = page.createElement('button');
    button.type = 'button';
    button.textContent = this.owner.words().anotools.showMore;
    this.listOfMore.set(button, list);
    const table = ['table', 'thead', 'tbody', 'tfoot', 'tr'].includes(list.element.localName) ? list.element.closest('table') : null;
    (table ?? list.element).after(button);
    list.more = button;
  }

  /** The counts of a list, written into their places outside every row: how many entries the find found, the sum of a number field over them, and how many different values a field has among them. With `found` null the list is one that a search by a sentence filled, which counts nothing: the place for the count says how many entries the list shows, and the places for a sum and for a count of kinds stay empty. */
  private writeCounts(page: Document, list: ToolList, found: AnoToolFound | null): void {
    const places = (attribute: string, named: string) =>
      Array.from(page.querySelectorAll(`[${attribute}]`)).filter((place) => place.getAttribute(named) === list.name && this.rowAround(place) === null);
    for (const place of places('data-count', 'data-count')) place.textContent = grouped(found?.found ?? list.rows.length);
    for (const place of places('data-sum', 'data-of')) {
      const name = place.getAttribute('data-sum') ?? '';
      place.textContent = found !== null && Object.hasOwn(found.sums, name) ? grouped(found.sums[name]) : '';
    }
    for (const place of places('data-kinds', 'data-of')) {
      const name = place.getAttribute('data-kinds') ?? '';
      place.textContent = found !== null && Object.hasOwn(found.kinds, name) ? grouped(found.kinds[name]) : '';
    }
  }

  /** The fields whose different values the page counts for a list: the names in its places data-kinds, each once, and only fields of the tool. A press of find_entries names them. */
  private kindsCounted(list: ToolList): string[] {
    if (this.page === null) return [];
    const names = new Set<string>();
    for (const place of Array.from(this.page.querySelectorAll('[data-kinds]'))) {
      const name = place.getAttribute('data-kinds') ?? '';
      if (place.getAttribute('data-of') === list.name && this.rowAround(place) === null && this.tool.fields.some((one) => one.name === name)) names.add(name);
    }
    return [...names];
  }

  /** The entries of a list whose tick box is ticked, in the order of the list. */
  private ticked(list: ToolList): string[] {
    const isTicked = (box: Element) => box.localName === 'input' && (box as HTMLInputElement).type === 'checkbox' && (box as HTMLInputElement).checked;
    return list.rows
      .filter((row) => row.nodes.some((node) => isElement(node) && ((node.hasAttribute('data-tick') && isTicked(node)) || Array.from(node.querySelectorAll('[data-tick]')).some(isTicked))))
      .map((row) => row.entryId);
  }
}
