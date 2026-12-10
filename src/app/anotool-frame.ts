import type { Words } from './i18n/en';
import type { ApiResponse } from './services/log.service';
import type { AnoTool, AnoToolButton, AnoToolEntry, AnoToolField, AnoToolFound, AnoToolValue } from './services/masterpod-api.service';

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
 *   data-button="NAME"            a button: NAME is a row of the tool's
 *                                 buttons, which names the anoSkill
 *   data-list="NAME"              a list, with one <template> right
 *                                 inside it: what stands in the template
 *                                 is repeated once for each entry
 *   in a list's template          data-field="FIELD" shows a field's
 *                                 value, data-day the day on which the
 *                                 entry was saved, <input type="checkbox"
 *                                 data-tick> lets the member tick the
 *                                 entry, and a button there works on
 *                                 that one entry
 *   outside a template            data-count="LIST" is how many entries
 *                                 the list's last filter found,
 *                                 data-sum="FIELD" data-of="LIST" a
 *                                 number field's sum over them, and
 *                                 data-kinds="FIELD" data-of="LIST" how
 *                                 many different values a field has
 *                                 among them
 *
 * Tabs are the browser's own work: hidden radio inputs, a label for each,
 * and CSS. A file box is no box here, and a button whose anoSkill is none
 * of the three for entries does nothing.
 *
 * Which row of a list belongs to which entry, and which buttons are the
 * wallet's own "Show more", is kept in this file's memory and never in an
 * attribute of the page: a tool's page cannot name an entry or pose as
 * one of the wallet's buttons.
 */

/** The line at the bottom of the screen, which is the wallet's own: the moving bar while a press is under way, a sentence that says what was done, or a sentence that says what went wrong. */
export type ToolLine = { kind: 'working' } | { kind: 'done' | 'failed'; text: string };

/** What the page of one tool gives this file: everything that needs one of the wallet's services. */
export interface ToolOwner {
  /** Sends one press of the button `button` of this tool, with what its anoSkill takes. Null when the anoPod encryption key is not in the wallet's memory, so that nothing was sent. */
  press(button: string, taken: Record<string, unknown>): Promise<ApiResponse<unknown> | null>;
  /** A new id for an entry, 32 random bytes as hex. */
  newEntryId(): string;
  /** The wallet's own box before a delete of `count` entries: true when the member chose Delete. */
  confirmDelete(count: number): Promise<boolean>;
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
const SKILLS = new Set(['save_entry', 'find_entries', 'change_entries']);

/** How many entries one answer of find_entries holds: the masterpod's number. The next page begins that many entries further on. */
const PAGE_ENTRIES = 30;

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
  /** Where the next page begins among the found entries; null when none is left. */
  next: number | null;
  /** The wallet's own button "Show more" under the list; null while there is none. */
  more: HTMLButtonElement | null;
}

/** One row of a list: the entry that it shows, and the nodes that the wallet put into the page for it. */
interface ToolRow {
  entryId: string;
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
 * its parent, and for a form its emptying and its look at its own boxes.
 * They are taken from the frame's window and called on the element, and
 * never read off the element: a box inside a form shadows the form's
 * own property of the same name. With a box named reset, `form.reset`
 * is that box and no function; with a box whose id is parentElement,
 * `form.parentElement` is that box, whose parent is the form again.
 */
interface OwnAnswers {
  parent(element: Element): Element | null;
  reset(form: HTMLFormElement): void;
  reportValidity(form: HTMLFormElement): boolean;
}

function ownAnswers(view: Window & typeof globalThis): OwnAnswers {
  const parent = Object.getOwnPropertyDescriptor(view.Node.prototype, 'parentElement')?.get;
  const form = view.HTMLFormElement.prototype;
  if (parent === undefined) throw new Error('this browser has no parentElement of a node');
  return {
    parent: (element) => parent.call(element) as Element | null,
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

/**
 * One tool's page in its frame. `open` builds it in `place` and fills its
 * lists; `close` takes it away. Everything it holds is in this object and
 * in the frame, for as long as the page of the tool stands: it keeps
 * nothing of a tool between two openings. What the masterpod answered is
 * also in the wallet's activity log, in the page's memory, among the
 * newest calls, as every call's answer is.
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
  /** For a save that may have reached the masterpod although no answer said whether the entry is saved (no answer at all, or a status from 500 on): the id that went out, by the button's name and the values as one text. The same button with the same values goes out with that id again, so that the entry is saved once; the id is kept until an answer says yes or no to those values. */
  private readonly unanswered = new Map<string, string>();
  /** A press of this tool is under way: another tap does nothing. */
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

  /** Takes the frame away. An answer that is still on its way changes nothing afterwards. */
  close(): void {
    this.closed = true;
    this.left?.();
    this.watcher?.disconnect();
    this.frame.remove();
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
      this.lists.set(name, { name, element, template: template as HTMLTemplateElement, rows: [], last: null, next: null, more: null });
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

  /** A tap anywhere in the frame's page: on one of the wallet's own "Show more" buttons, on a button of the tool's, or on something else, which is the browser's own matter. */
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
    if (button === null) return;
    event.preventDefault();
    void this.press(button);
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
    await this.work(() => (row.skill === 'save_entry' ? this.save(row) : row.skill === 'find_entries' ? this.find(row) : this.change(row, button)));
  }

  /** "Show more" under a list: the next entries of the find that filled it, put under the ones that stand there. */
  private async showMore(list: ToolList): Promise<void> {
    const { last, next } = list;
    if (this.busy || last === null || next === null) return;
    await this.work(async () => {
      const res = await this.fill(list, last, next);
      return res !== null && res.ok ? null : this.refused(res);
    });
  }

  /**
   * One piece of work for a tap, or the first fill of the lists: taps do
   * nothing until it has ended. The sentence of the press before goes
   * away at its start, and at its end the line shows what `run` returned:
   * a sentence, or nothing. Work that throws ends with the sentence of a
   * press that failed.
   */
  private async work(run: () => Promise<ToolLine | null>): Promise<void> {
    this.busy = true;
    this.owner.line(null);
    let line: ToolLine | null;
    try {
      line = await run();
    } catch {
      line = this.failed(this.owner.words().anotools.failed);
    }
    this.busy = false;
    if (!this.closed) this.owner.line(line);
  }

  /** Sends one press, with the moving bar in the line while it is under way. */
  private send(button: string, taken: Record<string, unknown>): Promise<ApiResponse<unknown> | null> {
    this.owner.line({ kind: 'working' });
    return this.owner.press(button, taken);
  }

  private failed(text: string): ToolLine {
    return { kind: 'failed', text };
  }

  /** The sentence for a press that the masterpod refused, that got no answer, or that was not sent because the anoPod encryption key is not in the wallet's memory (`res` null). */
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
    return this.failed(words.anotools.failed);
  }

  // --- the three anoSkills -----------------------------------------------------------

  /**
   * "Save an entry". The browser is asked first whether the form's boxes
   * are filled in as the page asks (required, min, max, maxlength): when
   * they are not, it marks the box and nothing is sent. Then the values
   * of the form's boxes go out with an id that the wallet makes for the
   * entry. After the masterpod's yes the form is emptied and the page's
   * lists are filled again.
   *
   * A press that got no answer, or an answer with a status from 500 on,
   * may have saved the entry all the same. So the id of such a press is
   * kept, and the same values go out with it again: the masterpod then
   * answers that it has the entry, and nothing is saved twice. Other
   * values are another entry and get an id of their own: the masterpod
   * does not look at the values of an id that it has, so a correction
   * that went out with the first id would be lost without a word.
   */
  private async save(row: AnoToolButton): Promise<ToolLine | null> {
    const words = this.owner.words().anotools;
    const form = this.formOf(row.form);
    const own = this.own;
    if (form === null || own === null) return this.failed(words.failed);
    if (!own.reportValidity(form)) return this.failed(words.boxMarked);
    const values = valuesOf(form, this.tool.fields);
    if (Object.keys(values).length === 0) return this.failed(words.nothing);
    const tried = `${row.name}\n${JSON.stringify(values)}`;
    const entryId = this.unanswered.get(tried) ?? this.owner.newEntryId();
    const res = await this.send(row.name, { entryId, values });
    if (this.closed) return null;
    if (res === null) return this.refused(res);
    if (!res.ok) {
      if (res.status === 0 || res.status >= 500) this.unanswered.set(tried, entryId);
      else this.unanswered.delete(tried);
      return this.refused(res);
    }
    this.unanswered.delete(tried);
    own.reset(form);
    await this.fillAgain();
    return { kind: 'done', text: words.saved };
  }

  /** "Find entries": the list that the button's row names is filled with what the boxes of its filter form find, from the first entry on. */
  private async find(row: AnoToolButton): Promise<ToolLine | null> {
    const list = row.list === null ? undefined : this.lists.get(row.list);
    if (list === undefined) return null;
    const filter = this.filterFor(row);
    if (filter === null) return this.failed(this.owner.words().anotools.failed);
    const find = { button: row.name, filter };
    const res = await this.fill(list, find, 0);
    if (res === null || !res.ok) return this.refused(res);
    list.last = find;
    return null;
  }

  /**
   * "Change or delete entries". A button that stands inside a row of a
   * list works on that one entry; any other works on the ticked entries
   * of the list that its row names. A row that deletes asks first, with
   * the wallet's own box. Any other row writes the values of its form's
   * boxes into the entries; a box that the member left empty changes
   * nothing. Afterwards the page's lists are filled again, also when the
   * masterpod found one of the entries gone.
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
      await this.fillAgain();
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
    await this.fillAgain();
    return { kind: 'done', text: words.changed(typeof changed === 'number' ? changed : entryIds.length) };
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

  /** After a save, a change or a delete: every list is filled again with the find that it was filled with last, from the first entry on. A fill that fails now leaves its list as it stood; the line says what the press itself did. */
  private async fillAgain(): Promise<void> {
    for (const list of this.lists.values()) {
      if (list.last === null || this.closed) continue;
      try {
        await this.fill(list, list.last, 0);
      } catch {
        // The list stays as it stood.
      }
    }
  }

  /**
   * One press of find_entries for a list, and its answer written into
   * the page. With `offset` 0 the rows that stood in the list are taken
   * out first; with any other the new rows go under them. An entry that
   * stands in the list already is not put in a second time. Then the
   * counts of the list are written, and the wallet's own "Show more"
   * stands under the list while entries are left.
   */
  private async fill(list: ToolList, find: ToolFind, offset: number): Promise<ApiResponse<unknown> | null> {
    const res = await this.send(find.button, { filter: find.filter, offset, kinds: this.kindsCounted(list) });
    if (res === null || !res.ok || this.closed || this.page === null) return res;
    const found = res.body as AnoToolFound;
    if (offset === 0) {
      for (const row of list.rows) for (const node of row.nodes) node.remove();
      list.rows = [];
    }
    const held = new Set(list.rows.map((row) => row.entryId));
    for (const entry of found.entries) {
      if (!held.has(entry.entryId)) this.addRow(list, entry);
    }
    this.widen(list.element);
    list.next = found.more ? offset + PAGE_ENTRIES : null;
    this.placeMore(this.page, list);
    this.writeCounts(this.page, list, found);
    return res;
  }

  /** One entry as a row of a list: what stands in the list's template, once more, with the entry's values written into its places, each as text. */
  private addRow(list: ToolList, entry: AnoToolEntry): void {
    const tag = this.owner.tag();
    const copy = list.template.content.cloneNode(true) as DocumentFragment;
    for (const place of Array.from(copy.querySelectorAll('[data-field]'))) place.textContent = this.shown(place.getAttribute('data-field') ?? '', entry.values, tag);
    for (const place of Array.from(copy.querySelectorAll('[data-day]'))) place.textContent = savedDayShown(entry.savedAt, tag);
    const row: ToolRow = { entryId: entry.entryId, nodes: Array.from(copy.childNodes) };
    for (const node of row.nodes) {
      if (isElement(node)) this.rowOf.set(node, row);
    }
    list.element.append(copy);
    list.rows.push(row);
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

  /** The wallet's own button "Show more" under a list: there while entries are left after the ones that stand in it. Under a list that is a part of a table it stands under the table. */
  private placeMore(page: Document, list: ToolList): void {
    if (list.next === null) {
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

  /** The counts of a list, written into their places outside every row: how many entries the find found, the sum of a number field over them, and how many different values a field has among them. */
  private writeCounts(page: Document, list: ToolList, found: AnoToolFound): void {
    const places = (attribute: string, named: string) =>
      Array.from(page.querySelectorAll(`[${attribute}]`)).filter((place) => place.getAttribute(named) === list.name && this.rowAround(place) === null);
    for (const place of places('data-count', 'data-count')) place.textContent = grouped(found.found);
    for (const place of places('data-sum', 'data-of')) {
      const name = place.getAttribute('data-sum') ?? '';
      place.textContent = Object.hasOwn(found.sums, name) ? grouped(found.sums[name]) : '';
    }
    for (const place of places('data-kinds', 'data-of')) {
      const name = place.getAttribute('data-kinds') ?? '';
      place.textContent = Object.hasOwn(found.kinds, name) ? grouped(found.kinds[name]) : '';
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
