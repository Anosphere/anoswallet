/*
 * The kit: the wallet's own code that makes an anoTool's page work, in
 * plain JavaScript. It runs INSIDE the frame in which a tool is shown,
 * and nowhere else. The build writes it as anotool-kit.js (angular.json,
 * "scripts"), and the wallet's server program puts its text into the
 * file that the frame loads (server/app.js, frameFile). The other half
 * is the wallet's side, the class ToolFrame of src/app/anotool-frame.ts,
 * which runs in the wallet's page: that file's head says what the frame
 * is and how the two halves talk.
 *
 * What the kit does. It builds the tool's page from the tool's HTML and
 * CSS; fills the lists, their rows, the wallet's own "Show more", the
 * counts and the sums, and keeps them up to date in a tool that several
 * people use together; reads the forms and puts an AI model's answer
 * into them; does the press of a button, which is to pick the row, say
 * what the press carries and send it again where a press is sent again;
 * shows the pictures that it is handed as bytes; says what a form gives
 * at each change; names the sentence that the wallet shows after a
 * press; runs the libraries that the tool's script uses, starts the
 * tool's one script and gives it its functions; and
 * keeps the tool's page clear of what stands over the frame, the
 * wallet's pill in the top right corner, the phone's keyboard and the
 * line at the phone's lower edge.
 *
 * What it never does. It holds no key and is handed none. It reaches no
 * address: the frame's policy names none. Everything that needs the
 * wallet it asks of the wallet's page with a message (parent.postMessage),
 * and the wallet's page takes every such message as a stranger's.
 *
 * How a tool's page gets into the frame is the one way that the wallet
 * has for it, and nothing here may weaken it:
 *
 * 1. The frame loads a fixed file of the wallet's own, which holds this
 *    kit and an empty body.
 * 2. The browser reads the tool's HTML into a document of its own, which
 *    is shown nowhere (DOMParser).
 * 3. Every script, iframe, frame, object, embed, link, meta and base
 *    element is taken out of that document, inside every template too.
 * 4. What is left in that document's body is brought into the frame's
 *    page node by node, and the tool's CSS goes into a style element as
 *    that element's text, after a few rules of the wallet's own.
 *
 * A tool's text never goes into innerHTML, srcdoc or document.write, and
 * nothing that the masterpod answers is ever written as HTML: every
 * value goes in as text. A tool's one script is the only code of a tool
 * that runs, and it runs because the kit starts it (startScript). Before
 * it the kit runs the libraries that the tool names (runLibrary): code
 * of the wallet's own files, which the wallet's page fetched from the
 * wallet's server and handed in as text, and never a text of a tool.
 *
 * The kit is no longer out of a tool's reach: the tool's script runs
 * beside it in the same page and can change everything here. So nothing
 * that leaves this frame counts as the kit's word in the wallet's page.
 *
 * The parts of a tool's page that the kit makes work, a photo, a
 * question, a document, a layout, a picture of the tool's own, typed
 * words and what an anoCloudTool has beside them are told in the head of
 * src/app/anotool-frame.ts.
 *
 * No text of this file may hold the letters of an end tag of a script
 * element or of the start of an HTML comment, in a comment either: the
 * build keeps such a text as it is written, and the server program does
 * not send a frame's file whose kit holds one.
 */
(() => {
  'use strict';

  // The window of the page around this frame, kept under a name of this file's own: a tool's script can give the name `parent` another meaning.
  const around = parent;
  // Opened by itself, in a tab of its own, the file does nothing: only the wallet's page around a frame hands it a tool.
  if (around === self) return;

  /** The message to the wallet's page. The page in this frame belongs to no address and cannot name the wallet's, so the message goes to whatever page stands around the frame: only the wallet's own page may show this file in a frame (the frame's policy, frame-ancestors). */
  const tell = (message) => around.postMessage(message, '*');

  // WebRTC is taken away before anything of a tool is in the page: it is the browser's built-in way to open a connection to another device, and the frame's policy cannot refuse it. A tool's script cannot bring it back: the one place with a fresh copy is the window of a further frame, and the browser closes that window to a page that belongs to no address.
  for (const name of Object.getOwnPropertyNames(self)) {
    if (!/RTCPeerConnection$/.test(name)) continue;
    try {
      Object.defineProperty(self, name, { value: undefined, writable: false, configurable: false });
    } catch {
      // The browser does not let go of it.
    }
  }

  // No worker runs in this frame: the frame's policy names none (worker-src, server/app.js), and it has to stay so. Where a worker was let run in a trial, Safari on an iPhone gave it the browser's cache store, which the page in this frame is refused: a tool could keep a note on the phone there, outside the anoPod, and a second tool's worker read the first tool's note. But the browser still hands a script the name Worker, and a worker that is made then never starts: a library that finds the name waits for its worker for ever. So the two names are taken away before anything of a tool or a library runs. A library that finds none works in the page itself, as Tone.js and canvas-confetti do. Nothing leans on the names staying away: a worker that a script made all the same would not start, by the policy.
  for (const name of ['Worker', 'SharedWorker']) {
    try {
      Object.defineProperty(self, name, { value: undefined, writable: false, configurable: false });
    } catch {
      // The browser does not let go of it.
    }
  }

  /** The wallet's own rules in the frame, in front of the tool's CSS: dark letters; letters of one size however the phone is held; a page that is pulled beyond its end moves by itself and not the wallet around it; and a part that is marked hidden stays hidden whatever the tool's CSS says of its kind of element. The page's ground has no rule here: white lies behind the frame, and a colour that the tool gives its body fills the whole frame. */
  const OWN_CSS = 'html{color:#1c1b1f;-webkit-text-size-adjust:100%;text-size-adjust:100%;overscroll-behavior:contain}[hidden]{display:none!important}';

  /** The room that a page leaves at the edges of a phone's screen, as CSS names it. A tool's page stands in the part of the screen that the phone leaves free, so there it is nothing. Safari would name a page in a frame the room of the whole screen. */
  const EDGE = /env\(\s*safe-area-(?:max-)?inset-(top|right|bottom|left)/gi;
  const EDGES_CSS = ':root{--safe-area-inset-top:0px;--safe-area-inset-right:0px;--safe-area-inset-bottom:0px;--safe-area-inset-left:0px}';

  /** The elements that are taken out of a tool's page before it is shown. A script, iframe, frame, object or embed element can run a script file or hold a page of its own. A link or meta element can reach another address, or send the frame there, and a base element changes what the addresses in the page mean. */
  const TAKEN_OUT = 'script, iframe, frame, object, embed, link, meta, base';

  /** The anoSkills whose buttons the kit makes work. */
  const SKILLS = new Set(['save_entry', 'find_entries', 'change_entries', 'make_keeper', 'ask_small_model', 'ask_large_model', 'make_document', 'list_documents', 'make_layout', 'save_picture']);

  /** The three anoSkills whose press is answered as a stream of lines: the two that ask an AI model, and the one that has a layout made. */
  const ASKS = new Set(['ask_small_model', 'ask_large_model', 'make_layout']);

  /** How many entries one answer of find_entries holds, and how many documents one answer of list_documents: the masterpod's numbers. The next page begins that many further on. */
  const PAGE_ENTRIES = 30;
  const PAGE_DOCUMENTS = 30;
  /** How many of those pages a list is read on at the most when it is filled again as far as it stood (readAsFar). */
  const FILLED_PAGES_MAX = 10;

  /** An anoCloudTool that updates by itself rests this long after each request that it sent for it, so that a tool with many long lists does not use up what one tool may ask in a minute. */
  const REST_MS = 500;
  /** What was read for it waits until no finger has been on the screen and nothing has moved for this long, which is looked at this often, and this many times. */
  const STILL_MS = 300;
  const STILL_LOOKS = 20;
  /** How long it waits at the most for the pictures of new rows, so that a row comes into the page with its picture. */
  const PICTURES_WAIT_MS = 2000;
  /** How long after an update has moved something a tap on it does nothing (tooSoon): the person was about to tap what stood there before. */
  const MOVED_MS = 400;
  /** What a person can tap by itself, for that. */
  const TAPPED = 'button, input, select, textarea, label, summary, a';

  /** How many small pictures one request asks for at the most: the masterpod's number. */
  const PICTURES_AT_A_TIME = 30;

  /** The filter box that holds a sentence to search a tool's photos by. No field of a tool has this name. */
  const SENTENCE = 'sentence';

  /** The parts of an anoCloudTool's page that are for its owner alone: each element that carries this is taken out of the page of everybody else. */
  const OWNERS = '[data-owner]';

  /** A press that the masterpod could not take at that moment is sent again after this long, this many times at the most: a save, with the id that it has, and a search by a sentence. */
  const RESEND_WAIT_MS = 5000;
  const RESENDS = 2;

  /** How many entries one press changes or deletes at the most: the masterpod's number. */
  const PRESS_ENTRIES_MAX = 100;

  /** The letters of a text box are at least this many pixels high: Safari zooms into the page when a box with smaller letters is tapped. */
  const TEXT_BOX_MIN_PX = 16;

  /** The kinds of input that a person types into, or picks a day or a time in: for these the kit looks after the keyboard, the cursor and the size of the letters. */
  const TEXT_INPUTS = new Set(['text', 'number', 'date', 'search', 'tel', 'email', 'url', 'time', 'datetime-local', 'month', 'week']);

  /** The kinds of input that give a form a value: those, and three that nobody types into, a slider, a colour and a hidden box, into which a tool's script puts a value. With radio inputs and check boxes they are the inputs that are boxes of a form. The masterpod's check takes these kinds in a tool's page, and the photo box (INPUT_TYPES in masterpodsoftware, src/anotools/anotools.check.js). */
  const VALUE_INPUTS = new Set([...TEXT_INPUTS, 'range', 'color', 'hidden']);

  /** The boxes of a form: every input, textarea and select that carries a name. Which of them give a value is `given`'s matter. */
  const BOXES = 'input[name], textarea[name], select[name]';

  /** The half of a character pair that stands alone, which a box that counts its letters can leave at its end. The wallet's signing refuses a text that holds one. */
  const LONE_HALF = /\p{Cs}/gu;

  /** The form of an entry's and of a document's id: 32 bytes as hex. */
  const ID = /^[0-9a-f]{64}$/;

  // --- what both halves need: written here in JavaScript and in src/app/anotool-frame.ts in TypeScript ------------

  /** A whole number, or a number as a text with a point for its decimals, with a comma between the thousands of its digits before the point: "2,340", "4,200.50". Its twin is `grouped` of anotool-frame.ts. */
  const grouped = (number) => {
    const match = /^(-?)(\d+)(\.\d+)?$/.exec(String(number));
    return match === null ? String(number) : `${match[1]}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${match[3] ?? ''}`;
  };

  /** A number as it was typed, in the form in which the masterpod takes one: at least one digit before the point, so ".5" goes out as "0.5" and "5." as "5". Any other text goes out as it is. Its twin is `numberOnWire` of anotool-frame.ts. */
  const numberOnWire = (text) => {
    const match = /^(-?)(\d*)\.(\d*)$/.exec(text);
    if (match === null || (match[2] === '' && match[3] === '')) return text;
    return `${match[1]}${match[2] === '' ? '0' : match[2]}${match[3] === '' ? '' : `.${match[3]}`}`;
  };

  /** A day, YYYY-MM-DD, as the wallet writes every date, in the language whose tag is given. A text that is no day stays as it is. Its twin is `dayShown` of anotool-frame.ts. */
  const dayShown = (day, tag) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
    const date = new Date(`${day}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? day : date.toLocaleDateString(tag, { dateStyle: 'medium', timeZone: 'UTC' });
  };

  /** The day on which an entry was saved, by the phone's own clock, as the wallet writes every date. Its twin is `savedDayShown` of anotool-frame.ts. */
  const savedDayShown = (savedAt, tag) => {
    const date = new Date(savedAt);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(tag, { dateStyle: 'medium' });
  };

  /** The moment at which a day begins on the phone, `daysLater` days after the day YYYY-MM-DD, as toISOString() writes a moment: the two filter boxes for the day of a save go out so. Null for a text that is no day of the calendar. Its twin is `dayStart` of anotool-frame.ts. */
  const dayStart = (day, daysLater) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
    if (match === null) return null;
    const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const start = new Date(0);
    start.setFullYear(year, month - 1, date);
    start.setHours(0, 0, 0, 0);
    if (start.getFullYear() !== year || start.getMonth() !== month - 1 || start.getDate() !== date) return null;
    start.setDate(date + daysLater);
    return Number.isNaN(start.getTime()) ? null : start.toISOString();
  };

  /** A field's value of an entry as a list of a tool's page shows it: a text and a choice as they were saved, a number with its digits grouped, a day as the wallet writes every date, tags with a comma and a space between them. Its twin is `valueShown` of anotool-frame.ts. */
  const valueShown = (fields, name, values, tag) => {
    const field = fields.find((one) => one.name === name);
    if (field === undefined || !Object.hasOwn(values, name)) return '';
    const value = values[name];
    if (field.kind === 'tags') return Array.isArray(value) ? value.join(', ') : '';
    if (typeof value !== 'string') return '';
    return field.kind === 'number' ? grouped(value) : field.kind === 'day' ? dayShown(value, tag) : value;
  };

  /** What a row of a form's typed words says, as it was read from the row's JSON: for each box's name the texts that its boxes gave. Null when the row is not in that form. Its twin is `typedGiven` of anotool-frame.ts. */
  const typedGiven = (value) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
    const given = new Map();
    for (const [name, texts] of Object.entries(value)) {
      if (!Array.isArray(texts) || !texts.every((text) => typeof text === 'string')) return null;
      given.set(name, texts);
    }
    return given;
  };

  /** A form's typed words as the text that is saved: what its boxes give, by the box's name, the names in one fixed order, as JSON. Null for a form whose boxes give nothing. Its twin is `typedForm` of anotool-frame.ts. */
  const typedForm = (given) => {
    const sorted = [...given].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return sorted.length === 0 ? null : JSON.stringify(Object.fromEntries(sorted));
  };

  /** A list's typed words as the text that is saved: the ids of its ticked entries, in one fixed order, as JSON. Null for a list with no tick. Its twin is `typedList` of anotool-frame.ts. */
  const typedList = (ticked) => (ticked.size === 0 ? null : JSON.stringify([...ticked].sort()));

  // --- what only the kit needs -----------------------------------------------------------------------------------

  /** True for an element. */
  const isElement = (node) => typeof node === 'object' && node !== null && node.nodeType === 1;

  /**
   * What the browser itself answers for an element of the page: its
   * parent, whether it fits a selector and what under it fits one, what
   * stands right in it, an attribute, and for a form its emptying and its
   * look at its own boxes. They are taken from the prototypes when the
   * kit starts, and called on the element, never read off the element: a
   * box inside a form shadows the form's own property of the same name.
   * With a box named reset, `form.reset` is that box and no function.
   */
  const parentOf = Object.getOwnPropertyDescriptor(Node.prototype, 'parentElement').get;
  const nodesOf = Object.getOwnPropertyDescriptor(Node.prototype, 'childNodes').get;
  const elementProto = Element.prototype;
  const formProto = HTMLFormElement.prototype;
  const own = {
    parent: (element) => parentOf.call(element),
    matches: (element, selector) => elementProto.matches.call(element, selector),
    all: (element, selector) => Array.from(elementProto.querySelectorAll.call(element, selector)),
    nodes: (element) => Array.from(nodesOf.call(element)),
    attribute: (element, name) => elementProto.getAttribute.call(element, name),
    reset: (form) => formProto.reset.call(form),
    reportValidity: (form) => formProto.reportValidity.call(form),
  };

  /** Takes every element that TAKEN_OUT names out of `root`, inside every template too. */
  const takeOut = (root) => {
    for (const element of Array.from(root.querySelectorAll(TAKEN_OUT))) element.remove();
    for (const template of Array.from(root.querySelectorAll('template'))) takeOut(template.content);
  };

  /** Runs `look` for `root` and for the content of every template in it, templates inside templates too. */
  const everyPart = (root, look) => {
    look(root);
    for (const template of Array.from(root.querySelectorAll('template'))) everyPart(template.content, look);
  };

  /** What one box of a form gives, or null when it gives nothing. An input of one of the kinds of VALUE_INPUTS, a textarea and a select give what stands in them; a slider and a colour box always hold a value. A radio input or a check box gives its value while it is ticked. The spaces are cut off both ends, and a box that is empty then gives nothing. An input of any other kind, a file box among them, is no box. */
  const given = (box) => {
    if (box.localName === 'input') {
      if (box.type === 'checkbox' || box.type === 'radio') {
        if (!box.checked) return null;
      } else if (!VALUE_INPUTS.has(box.type)) {
        return null;
      }
    }
    const text = box.value.replace(LONE_HALF, '').trim();
    return text === '' ? null : text;
  };

  /** True for an element that is a box of a form: an input of one of the kinds of VALUE_INPUTS, a radio input, a check box, a textarea or a select. */
  const isBox = (box) => {
    if (box.localName !== 'input') return box.localName === 'textarea' || box.localName === 'select';
    return box.type === 'checkbox' || box.type === 'radio' || VALUE_INPUTS.has(box.type);
  };

  /** What boxes give, by the box's name, each name with the values of its boxes in the order in which they came. */
  const givenOf = (boxes) => {
    const byName = new Map();
    for (const box of boxes) {
      const name = box.getAttribute('name') ?? '';
      const value = given(box);
      if (name === '' || value === null) continue;
      byName.set(name, [...(byName.get(name) ?? []), value]);
    }
    return byName;
  };

  /** What the boxes of a form give, by the box's name, each name with the values of its boxes in the order of the page. */
  const givenByName = (form) => givenOf(Array.from(form.querySelectorAll(BOXES)));

  /** The values of a form's boxes for a save or a change, by the field's name: only for the tool's fields, and only for a field whose boxes gave something. A field of the kind tags takes every box of its name: each value is cut at commas and at line breaks, the spaces are cut off each tag, an empty tag is left out and a tag that stands twice counts once. Every other kind takes the first box of its name that gives a value; a number goes out as numberOnWire writes it. */
  const valuesOf = (form, fields) => {
    const byName = givenByName(form);
    const values = {};
    for (const field of fields) {
      const texts = byName.get(field.name);
      if (texts === undefined) continue;
      if (field.kind === 'tags') {
        const tags = [...new Set(texts.flatMap((text) => text.split(/[,\r\n]/)).map((tag) => tag.trim()).filter((tag) => tag !== ''))];
        if (tags.length > 0) values[field.name] = tags;
      } else {
        values[field.name] = field.kind === 'number' ? numberOnWire(texts[0]) : texts[0];
      }
    }
    return values;
  };

  /** One box of a filter as it goes out: day_from as the moment at which its day begins and day_to as the moment at which the day after its day begins (dayStart), a box of a number field, with _min or _max after the field's name or without, as numberOnWire writes it, and any other text as it is. */
  const filterText = (name, text, fields) => {
    if (name === 'day_from' || name === 'day_to') return dayStart(text, name === 'day_to' ? 1 : 0) ?? text;
    const edge = /^(.+)_(min|max)$/.exec(name);
    const field = fields.find((one) => one.name === name) ?? (edge === null ? undefined : fields.find((one) => one.name === edge[1]));
    return field !== undefined && field.kind === 'number' ? numberOnWire(text) : text;
  };

  /** The values of a filter form's boxes, each a text by the box's name: of each name the first box that gives a value, and nothing for a box that the member left empty. The box of a tags field carries one tag. */
  const filterOf = (form, fields) => {
    const filter = {};
    for (const [name, texts] of givenByName(form)) filter[name] = filterText(name, texts[0], fields);
    return filter;
  };

  /** The masterpod's word for why it refused, or an empty text. */
  const errorOf = (res) => (res !== null && typeof res === 'object' && res.body !== null && typeof res.body === 'object' && typeof res.body.error === 'string' ? res.body.error : '');

  /** True for a filter that makes its press a search by a sentence: its box sentence holds more than spaces, which is how the masterpod tells such a press. */
  const bySentence = (filter) => Object.hasOwn(filter, SENTENCE) && typeof filter[SENTENCE] === 'string' && filter[SENTENCE].trim() !== '';

  /** A moment as the phone's own day, YYYY-MM-DD. A search by a sentence carries it, so that "yesterday" in a sentence is the member's yesterday. */
  const ownDay = (moment) => {
    const two = (n) => String(n).padStart(2, '0');
    return `${String(moment.getFullYear()).padStart(4, '0')}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`;
  };

  /** The photo that a form's photo box holds: the file of the first file input named photo of the form that holds one. Null when the form has no such box, and when none holds a file. */
  const photoIn = (form) => {
    for (const input of Array.from(form.querySelectorAll('input[name="photo"]'))) {
      if (input.type === 'file' && input.files !== null && input.files.length > 0) return input.files[0];
    }
    return null;
  };

  /** True for the answer to a save that the masterpod could not take at that moment, or that did not come from the masterpod at all: no answer, the wallet server's own 502 for a masterpod that did not answer it, a 504, and a 503 other than `photos are off`. Such a save is sent again. */
  const saveAgain = (res) => res.status === 0 || res.status === 502 || res.status === 504 || (res.status === 503 && errorOf(res) !== 'photos are off');

  /** True for the answer to a search by a sentence that the masterpod was too busy to take at that moment (503 anotools busy): such a search is sent again. */
  const searchAgain = (res) => res.status === 503 && errorOf(res) === 'anotools busy';

  /** A new id for an entry or for a document, 32 random bytes as hex. The kit makes it, so that a press which is sent a second time saves one entry, or makes one document. */
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, '0')).join('');

  // --- the calls to the wallet's page -------------------------------------------------------------------------------

  let calls = 0;
  /** The calls that wait for their answer, by their ids. */
  const waiting = new Map();

  /**
   * One call to the wallet's page, and its answer: what the masterpod
   * answered as { ok, status, body }, with `call`, this call's id, and
   * with what the wallet's page adds: `own`, a word for an outcome of
   * the wallet's own with nothing sent (cancelled, nokey, unreadable,
   * wrongkind, toolarge, nokeys, toofast or shape); `small`, a small
   * picture as bytes;
   * `pictures`, a list of pictures as bytes; `names`, the names of the
   * tool's layouts. `what` is press, ask, pictures, ownPictures or
   * layoutNames, and `more` what that call takes. `onLine` gets each
   * line of an AI model's answer while the answer arrives.
   */
  const call = (what, more, onLine) =>
    new Promise((done) => {
      calls += 1;
      const id = calls;
      waiting.set(id, { done, onLine });
      tell({ kind: 'call', id, what, ...more });
    });

  // --- what the kit holds while the tool's page stands ------------------------------------------------------------

  /** The tool, the names of its layouts, the words "Show more" in the member's language and the language's tag, as the wallet's page handed them in. */
  let tool = null;
  let layouts = [];
  /** For an anoCloudTool, which several people use together: whether it is this person's own (`mine`), their username (`me`) and the usernames of everybody in it, the owner's first (`people`). Null for an ordinary anoTool. The wallet's page hands the tool in with the fields that this person may see and the rows of the buttons that they may press. */
  let cloud = null;
  /** In an anoCloudTool, the number of the last change of each entry that this page was handed, by the entry's id. A change and a delete name it, and the masterpod refuses them when somebody has changed the entry since. A row of a list holds the number that it was filled with; this map is for what a script changes without a row. */
  const changes = new Map();
  let words = { showMore: 'Show more' };
  let tag = 'en';
  /** The lists of the page, by their names, in the order of the page. Each: its name, the element that carries data-list, its template, its rows, the find that filled it (`last`), where the next page begins (`next`), what a search by a sentence handed out for "Show more" (`search`), the wallet's own button "Show more" (`more`), for a list of documents the name of the button that fills it (`documents`) with its rows (`papers`), the ids of the ticked entries, or null for a list without a tick box (`ticked`), how often it was filled (`fills`), and in an anoCloudTool the number of the last change that it holds (`number`). */
  const lists = new Map();
  /** In an anoCloudTool, the number of the last change of an entry and of a document that this person can see: what there is, as the wallet's page said it last (`there`), and what the tool's script has heard of (`heard`), null until a first number is known. */
  const there = { entries: 0, documents: 0 };
  const heard = { entries: null, documents: null };
  /** For each element that the kit put right into a list for an entry: that entry's row. */
  const rowOf = new WeakMap();
  /** For each "Show more" button that the kit put under a list: that list. */
  const listOfMore = new WeakMap();
  /** For each element that the kit put right into a list of documents for a document: that document's row. */
  const paperOf = new WeakMap();
  /** For a save, a making of a document, or in an anoCloudTool a change, that may have reached the masterpod although no answer said so (no answer at all, or a status from 500 on): the id that went out, by the button's name and what the press carried, as one text. The same press goes out with that id again, so that the entry is saved once, the document made once and the change written once. */
  const unanswered = new Map();
  /** The small pictures that the kit shows, by the entry's id, each as an address that this page made from the bytes that it was handed. */
  const small = new Map();
  /** The pictures of 720 pixels that a script asked for, by the entry's id, each as such an address. */
  const large = new Map();
  /** The entries whose small picture is asked for at this moment: no second request names them. */
  const asking = new Set();
  /** The entries whose small picture was asked for and did not come or did not open: they are not asked for again while the page stands. */
  const without = new Set();
  /** The sentence of a request for small pictures that failed while a press was under way: it is shown when that press is over and has no sentence of its own. */
  let picturesLine = null;
  /** The last press ended with a sentence of its own: a request for small pictures that fails after it says nothing. */
  let answered = false;
  /** The small pictures of the tool's own, by their names, each as an address of this page's own, or null while the picture is not there. */
  const toolPictures = new Map();
  /** The names of the forms and of the lists whose typed words the wallet saves. */
  const typedForms = new Set();
  const typedLists = new Set();
  /** The document that a press of "Make a document" made: its box opens when that press's work has ended. */
  let made = null;
  /** The wallet's box for one document was asked for and has not closed: a tap on a document's row does nothing. */
  let boxOpen = false;
  /** A press of this tool is under way: another tap on a button does nothing. */
  let busy = false;
  /** What the press that is under way answered, for the functions that a script gave `anotool.on('pressed', ...)`. */
  let outcome = null;
  /** What the kit last named for the wallet's line. */
  let shown = null;
  /** The functions that the tool's script asked to have called. */
  const listeners = { filled: [], pressed: [], news: [] };
  /** An anoCloudTool is updating by itself at this moment, and when it may do so again. */
  let updating = false;
  let restUntil = 0;
  /** Whether a finger is on the screen or a button of the mouse is down, when the person last touched or scrolled the page, when the page last updated by itself, and where each thing in sight that can be tapped stood before that, from the upper edge. */
  let touching = false;
  let touched = 0;
  let movedAt = -MOVED_MS;
  let stood = new Map();

  // --- the wallet's line ----------------------------------------------------------------------------------------------

  /**
   * Names what the wallet's line shows: null for nothing, the turning
   * ring ({ kind: 'working' }, with `key` for a sentence beside it), or
   * one sentence. The kit never writes a sentence. It names one by its
   * key in the wallet's own list, with a number `n` or a field's name
   * `field` where the sentence takes one; or, for a request that was
   * refused or got no answer, by the call's id: the wallet's page had
   * that answer itself and picks the sentence.
   */
  const line = (now) => {
    shown = now;
    tell({ kind: 'line', line: now });
  };
  const done = (key, more) => ({ kind: 'done', key, ...(more ?? {}) });
  const failed = (key, more) => ({ kind: 'failed', key, ...(more ?? {}) });
  /** The sentence for a request that the masterpod refused, that got no answer, or that the wallet's page did not send: named by the call. */
  const refused = (res) => ({ kind: 'failed', call: res.call });

  /** What a press answered, as a tool's script reads it: an object with `ok`, with what the masterpod's answer held beside it when it said yes, and with `error`, a word for why, when it did not. */
  const asAnswer = (res) => {
    if (res.ok) return { ok: true, ...(res.body !== null && typeof res.body === 'object' ? res.body : {}) };
    const word = res.own === 'cancelled' ? 'cancelled' : res.own === 'nokey' ? 'no key' : res.own === 'unreadable' ? 'unreadable photo' : res.own === 'wrongkind' ? 'wrong photo kind' : res.own === 'toolarge' ? 'photo too large' : res.own === 'toofast' ? 'too fast' : errorOf(res) || 'failed';
    return { ok: false, error: word, status: res.status };
  };

  /** Calls the functions that the tool's script gave for `what`. A function that throws stops none of the others, and nothing of the kit. */
  const emit = (what, ...args) => {
    for (const fn of listeners[what]) {
      try {
        fn(...args);
      } catch {
        // The script's own matter.
      }
    }
  };

  // --- the page -----------------------------------------------------------------------------------------------------

  /** Builds the tool's page in the frame's own, empty page: steps 2 to 4 of this file's head, the four listeners, the lists, the lists of layouts, the forms and lists whose typed words are saved, the text boxes' letters and the page's room. */
  function build() {
    const read = new DOMParser().parseFromString(tool.html, 'text/html');
    takeOut(read);
    if (cloud !== null) {
      // The parts for the owner alone go out of everybody else's page. They hold nothing that is kept from the others: the masterpod hands nobody but the owner a value that is the owner's.
      if (!cloud.mine) everyPart(read, (root) => { for (const element of Array.from(root.querySelectorAll(OWNERS))) element.remove(); });
      everyPart(read, fillPeople);
    }
    for (const css of [OWN_CSS + EDGES_CSS, tool.css.replace(EDGE, 'var(--safe-area-inset-$1')]) {
      const style = document.createElement('style');
      style.textContent = css;
      document.head.append(style);
    }
    document.title = tool.title;
    // The kit's four listeners, on the page before anything of the tool is in it: every tap on a button, a form that would be sent somewhere when a member presses Enter in a box, and, for the typed words, typing in a box and a change of a choice or of a tick.
    document.addEventListener('click', tapped);
    document.addEventListener('submit', (event) => event.preventDefault());
    document.addEventListener('input', typedEvent);
    document.addEventListener('change', typedEvent);
    for (const node of Array.from(read.body.childNodes)) document.body.append(document.importNode(node, true));

    for (const element of Array.from(document.querySelectorAll('[data-list]'))) {
      const name = element.getAttribute('data-list') ?? '';
      const template = Array.from(element.children).find((child) => child.localName === 'template' && 'content' in child);
      if (name === '' || template === undefined || lists.has(name)) continue;
      // A list that a button of list_documents names is a list of documents. Any other list is one of entries, and the member's ticks are kept for it when its template holds a tick box.
      const documents = tool.buttons.find((one) => one.skill === 'list_documents' && one.list === name)?.name ?? null;
      const ticks = documents === null && template.content.querySelector('input[data-tick]') !== null;
      lists.set(name, { name, element, template, rows: [], last: null, next: null, search: null, more: null, documents, papers: [], ticked: ticks ? new Set() : null, fills: 0, number: 0 });
      if (ticks) typedLists.add(name);
    }
    // The forms whose typed words are saved: each form outside every list's row that a button names, other than one that only buttons of find_entries name. Of two forms of one name the first is the form (formOf).
    for (const form of Array.from(document.querySelectorAll('form[data-form]'))) {
      const name = own.attribute(form, 'data-form') ?? '';
      if (name === '' || typedForms.has(name) || !tool.buttons.some((one) => one.form === name && one.skill !== 'find_entries')) continue;
      typedForms.add(name);
    }
    fillLayouts(layouts);
    widen(document);
    watchRoom();
    if (cloud !== null) watchHand();
  }

  /** Fills every list of the people in an anoCloudTool under `root` with their usernames, the owner's first, each as an option whose value and words are the username, behind an empty option that picks nobody. */
  function fillPeople(root) {
    for (const select of Array.from(root.querySelectorAll('select[data-people]'))) select.replaceChildren(...['', ...cloud.people].map((name) => layoutOption(name)));
  }

  // --- the page's room ------------------------------------------------------------------------------------------------

  /** What stands over the frame, in pixels, as the wallet's page said last: how much of its height the phone's keyboard covers, how much of its end lies under the line at the phone's lower edge, and the top right corner that the wallet's pill covers. */
  let room = { covered: 0, foot: 0, corner: { width: 0, height: 0 } };
  /** The part of the page that was moved down out of the pill's corner, with the space at its top that it had of its own. */
  let moved = null;
  /** What the wallet's page was told last of the page's colours, and of whether it runs on (runsOn). */
  let coloursTold = '';
  let runsTold = false;

  /** The width of the page, without a scroll bar that stands beside it. */
  const pageWidth = () => document.documentElement.clientWidth;
  /** The element at a place of the frame; null where there is none. */
  const elementAt = (x, y) => document.elementFromPoint(x, y);
  /** True for a part that goes from one side of the page to the other. */
  const acrossPage = (place) => place.left <= 0 && place.right >= pageWidth();

  /** The part around `element`, or the element itself, that the tool pins to the screen (position fixed or sticky); null for what scrolls with the page. */
  function pinnedAround(element) {
    for (let one = element; one !== null; one = own.parent(one)) if (['fixed', 'sticky'].includes(getComputedStyle(one).position)) return one;
    return null;
  }

  /** True for what a person types into: a text box, a textarea, and a part that a tool's script made one. */
  const isTyped = (box) => isElement(box) && (box.localName === 'textarea' || (box.localName === 'input' && TEXT_INPUTS.has(box.type)) || box.isContentEditable === true);

  /** The box that the cursor stands in; null while nobody types. */
  const typedIn = () => (isTyped(document.activeElement) ? document.activeElement : null);

  /**
   * Puts the cursor into a box that a person taps, or whose label they
   * tap, before the browser does it. The browser would move the whole
   * screen to bring the box into sight, and Safari tells that move
   * before it makes it, so the screen would jump. Two things keep it from
   * moving: the cursor goes in with preventScroll, which Safari 27 does
   * not heed, and the box is transparent for two frames, because Safari
   * moves nothing for a box that cannot be seen. The kit brings the box
   * into sight itself (inSight). The browser then sets the cursor to the
   * place of the tap, as always.
   */
  function cursorInto(box) {
    if (!isTyped(box) || box === document.activeElement) return;
    const before = box.style.opacity;
    box.style.opacity = '0';
    requestAnimationFrame(() => requestAnimationFrame(() => { box.style.opacity = before; }));
    box.focus({ preventScroll: true });
  }

  /**
   * Tells the wallet's page whether somebody types, and whether the frame
   * keeps its height while the phone's keyboard is open (`keeps`). It
   * does for a page that scrolls: the keyboard then covers the end of the
   * frame, and a menu that the tool has there, as in an app of the phone.
   * The frame ends above the keyboard for a page that is made as tall as
   * the screen, and when the box is in a part that the tool pins to the
   * screen: so a box at the lower edge stands right on the keyboard.
   */
  function typingNow() {
    const box = typedIn();
    const menu = pinnedAround(elementAt(pageWidth() / 2, innerHeight - 2)) !== null;
    const tall = !menu && document.documentElement.scrollHeight <= innerHeight && document.body.getBoundingClientRect().bottom >= innerHeight - 1;
    tell({ kind: 'typing', on: box !== null, keeps: box !== null && !tall && pinnedAround(box) === null });
    // Into a box, or from one to the next with the keyboard open. The browser moves the page itself right after the cursor, which would end the glide. A window that comes to the front again tells of the box in which the cursor has been all the time: that moves nothing.
    if (box !== null && box !== cursorIn) setTimeout(inSight, 50);
    cursorIn = box;
  }

  /** The box that the cursor went into last, and how high the frame was when its size was looked at last. */
  let cursorIn = null;
  let high = innerHeight;

  /** True while the box that the cursor stands in is in sight, in a frame that is so high and of which the keyboard covers so much. Whoever has scrolled away from it is not brought back. */
  function typedSeen(height) {
    const place = typedIn()?.getBoundingClientRect();
    return place !== undefined && place.bottom > 0 && place.top < height - room.covered;
  }

  /** True for a part of the page that scrolls inside itself. */
  const scrolls = (box) => box.scrollHeight > box.clientHeight && ['auto', 'scroll'].includes(getComputedStyle(box).overflowY);

  /** Scrolls the page, or a part of it, on by `px` pixels, as far as its end. It names the place to go to: told how far to go (scrollBy), Safari up to iOS 26 takes a page in a frame there twice; and under an open keyboard Safari lets a page go past its end, and takes it back at the next change. */
  function scrollOn(box, px, behavior = 'instant') {
    if (px !== 0) (box === document.documentElement ? self : box).scrollTo({ top: Math.min(box.scrollTop + px, box.scrollHeight - box.clientHeight), behavior });
  }

  /** Brings the box that the cursor stands in into the part of the frame that the keyboard leaves, when it is not there, by scrolling what scrolls around it. Under a keyboard that covers the end of the frame the page glides until the box is in the middle of that part. Beside a frame that gets smaller step by step it moves as far as each step takes. A box in a pinned part stays where the tool has it. */
  function inSight() {
    const box = typedIn();
    if (box === null || pinnedAround(box) !== null) return;
    const [top, end] = [room.corner.height, innerHeight - room.covered - 16];
    for (let one = own.parent(box); one !== null; one = own.parent(one)) {
      const page = one === document.documentElement;
      if (!page && !scrolls(one)) continue;
      const place = box.getBoundingClientRect();
      const middle = room.covered > 0;
      if (!middle && place.top >= top && place.bottom <= end) return;
      const by = place.height > end - top || (!middle && place.top < top) ? place.top - top : middle ? (place.top + place.bottom - top - end) / 2 : place.bottom - end;
      scrollOn(one, by, page && middle ? 'smooth' : 'instant');
    }
  }

  /** The wheel of a mouse has turned beside the frame, on a wide window: the page scrolls as if the mouse stood in the middle of it. */
  function wheeled(px) {
    let box = elementAt(pageWidth() / 2, innerHeight / 2);
    while (box !== null && !scrolls(box)) box = own.parent(box);
    scrollOn(box ?? document.documentElement, px);
  }

  /** A colour as rgb(r, g, b), in whatever way the tool's CSS names it; null for one that lets what lies behind it through. Each way of writing is worked out once, by drawing one dot in it. */
  const solid = (() => {
    const known = new Map();
    const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    return (colour) => {
      if (known.has(colour)) return known.get(colour);
      let dot = /^rgb\(/.test(colour) ? colour : null;
      if (dot === null && pen !== null) {
        pen.clearRect(0, 0, 1, 1);
        pen.fillStyle = 'transparent';
        pen.fillStyle = colour;
        pen.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
        dot = a === 255 ? `rgb(${r}, ${g}, ${b})` : null;
      }
      known.set(colour, dot);
      return dot;
    };
  })();
  const paint = (element) => solid(getComputedStyle(element).backgroundColor);

  /** Tells the wallet's page the colours that the screen around the frame takes: the page's own ground, and the colours at its upper and at its lower edge. At an edge only a part counts that goes across the whole page, such as a header or a menu, and not a card that scrolls by. */
  function coloursNow() {
    const ground = paint(document.documentElement) ?? paint(document.body) ?? 'rgb(255, 255, 255)';
    const at = (y) => {
      for (let one = elementAt(pageWidth() / 2, y); one !== null; one = own.parent(one)) {
        const colour = acrossPage(one.getBoundingClientRect()) ? paint(one) : null;
        if (colour !== null) return colour;
      }
      return ground;
    };
    const now = { ground, top: at(1), bottom: at(innerHeight - 2) };
    const said = JSON.stringify(now);
    if (said === coloursTold) return;
    coloursTold = said;
    tell({ kind: 'colours', ...now });
  }

  /** Tells the wallet's page whether the page may run on under the line at the phone's lower edge, as a list does in an app: it may when it scrolls and the tool has pinned nothing there. Else the frame ends above that line. A few places near the lower edge are looked at. */
  function runsOn() {
    const pinned = [2, 26, 50].some((up) => [0.12, 0.5, 0.88].some((across) => pinnedAround(elementAt(pageWidth() * across, innerHeight - up)) !== null));
    const runs = !pinned && document.documentElement.scrollHeight > innerHeight;
    if (runs === runsTold) return;
    runsTold = runs;
    tell({ kind: 'foot', runs });
  }

  /** What a person reads or taps in the pill's corner: the element that holds it, or null. The corner is looked at in steps of 8 pixels, so a long page costs no more than a short one. What has been scrolled there is left out: it passes. */
  function inCorner() {
    const { width, height } = room.corner;
    const left = pageWidth() - width;
    const there = new Set();
    for (let y = 2; y < height; y += 8) for (let x = left + 2; x < pageWidth(); x += 8) there.add(elementAt(x, y));
    const within = (place) => place.width > 0 && place.height > 0 && place.right > left && place.top < height;
    for (const one of there) {
      if (one === null) continue;
      const words = own.nodes(one).some((node) => {
        if (node.nodeType !== Node.TEXT_NODE || node.data.trim() === '') return false;
        const range = document.createRange();
        range.selectNodeContents(node);
        return Array.from(range.getClientRects()).some(within);
      });
      if (!words && !own.matches(one, 'img, svg, svg *, canvas, button, input, select, textarea, summary')) continue;
      let scrolled = false;
      for (let at = one; at !== null; at = own.parent(at)) if (at.scrollTop !== 0) scrolled = true;
      if (!scrolled) return one;
    }
    return null;
  }

  /**
   * Keeps the pill off what a person reads or taps at the top of the
   * page. When something stands in its corner, the page moves down by
   * the corner's height: the page as a whole, or inside itself a header
   * that has a colour of its own, so that the colour still begins at the
   * upper edge. Where that does not help, because the part is pinned to
   * the screen or because the page is made as tall as the screen, the
   * wallet's page has the whole frame begin under the pill. A page that
   * keeps the corner free stays as it is.
   */
  function clearCorner() {
    if (room.corner.width === 0 || room.corner.height === 0 || moved !== null) return;
    const found = inCorner();
    if (found === null) return;
    const root = document.documentElement;
    if (pinnedAround(found) === null) {
      let part = root;
      for (let one = found; one !== null && one !== document.body; one = own.parent(one)) {
        const place = one.getBoundingClientRect();
        if (place.top <= 0 && acrossPage(place) && paint(one) !== null) part = one;
      }
      const fits = root.scrollHeight <= innerHeight;
      moved = { part, space: part.style.paddingTop };
      part.style.setProperty('padding-top', `calc(${getComputedStyle(part).paddingTop} + ${room.corner.height}px)`, 'important');
      if (inCorner() === null && !(fits && root.scrollHeight > innerHeight)) return;
      part.style.setProperty('padding-top', moved.space);
      moved = null;
    }
    tell({ kind: 'corner' });
  }

  /** Takes what the wallet's page says of the room. The page gets as much more at its end as is covered there, so that all of it can still be scrolled into sight. For another corner the page is looked at anew. */
  function roomOf(message) {
    const px = (value) => (typeof value === 'number' && value >= 0 ? value : 0);
    const corner = { width: px(message.corner?.width), height: px(message.corner?.height) };
    if (moved !== null && JSON.stringify(corner) !== JSON.stringify(room.corner)) {
      moved.part.style.setProperty('padding-top', moved.space);
      moved = null;
    }
    const seen = typedSeen(innerHeight);
    room = { covered: px(message.covered), foot: px(message.foot), corner };
    const more = Math.max(room.covered, room.foot);
    document.documentElement.style.paddingBottom = more === 0 ? '' : `${more}px`;
    look();
    if (seen) inSight();
  }

  /** Looks at the page as it stands now. */
  function look() {
    if (tool === null) return;
    clearCorner();
    coloursNow();
    runsOn();
  }

  let looking = false;
  /** Looks at the page when it is drawn the next time, once for all that happens until then. */
  function lookSoon() {
    if (looking) return;
    looking = true;
    requestAnimationFrame(() => {
      looking = false;
      look();
    });
  }

  /** How far the page is scrolled, and for each part of it that a menu switches to (partShown), by its radio input: how far it was when the person left that part. */
  let scrolled = 0;
  const leftAt = new Map();

  /**
   * A menu that the tool pins to the screen shows another part of the
   * page: a radio input outside every form, as Joy's guide makes such
   * parts, whose label stands in the menu. The page would stay scrolled
   * as far as the part before it was. As in an app, each part opens at
   * its top, and later where the person left it.
   */
  function partShown(event) {
    const part = event.target;
    if (!isElement(part) || part.localName !== 'input' || part.type !== 'radio' || part.form !== null || !Array.from(part.labels ?? []).some((label) => pinnedAround(label) !== null)) return;
    const others = own.all(document.documentElement, 'input[type="radio"]').filter((one) => one !== part && one.form === null && one.name === part.name);
    const before = others.find((one) => leftAt.get(one) === null) ?? others.find((one) => one.defaultChecked);
    if (before !== undefined) leftAt.set(before, scrolled);
    self.scrollTo({ top: leftAt.get(part) ?? 0, behavior: 'instant' });
    // Null stands for the part that shows.
    leftAt.set(part, null);
  }

  /** From here on the page's room is looked after: at a tap, a change of a box, a scroll, and when the page or the frame gets another size. */
  function watchRoom() {
    document.addEventListener('change', partShown, true);
    document.addEventListener('scroll', () => { scrolled = document.documentElement.scrollTop; }, { passive: true });
    for (const what of ['click', 'change', 'scroll']) document.addEventListener(what, lookSoon, { capture: true, passive: true });
    new ResizeObserver(lookSoon).observe(document.body);
    addEventListener('resize', () => {
      const seen = typedSeen(high);
      high = innerHeight;
      lookSoon();
      if (seen) inSight();
    });
    document.addEventListener('mousedown', (event) => cursorInto(event.target), true);
    document.addEventListener('click', (event) => cursorInto(isElement(event.target) ? (event.target.closest('label')?.control ?? null) : null), true);
    document.addEventListener('focusin', typingNow);
    // From one box into the next is no end of the typing: where the cursor went is looked at a moment later.
    document.addEventListener('focusout', () => setTimeout(typingNow, 0));
  }

  // --- the page's boxes and rows ------------------------------------------------------------------------------------

  /** Gives letters of TEXT_BOX_MIN_PX pixels to every text box under `root` whose letters are smaller, in a way that a rule of the tool's CSS marked !important does not undo. */
  function widen(root) {
    for (const box of Array.from(root.querySelectorAll('input, textarea, select'))) {
      if (box.localName === 'input' && !TEXT_INPUTS.has(box.type)) continue;
      if (Number.parseFloat(getComputedStyle(box).fontSize) < TEXT_BOX_MIN_PX) box.style.setProperty('font-size', `${TEXT_BOX_MIN_PX}px`, 'important');
    }
  }

  /** The form of the page that carries data-form="name"; null when the page has none, and for a row that names no form. A form that stands inside a row of a list belongs to that row and is not read. */
  function formOf(name) {
    if (name === null || name === undefined) return null;
    for (const form of Array.from(document.querySelectorAll('form[data-form]'))) {
      if (form.getAttribute('data-form') === name && rowAround(form) === null) return form;
    }
    return null;
  }

  /** The row of a list that `element` stands in, or is; null for an element outside every row. */
  function rowAround(element) {
    for (let at = element; at !== null; at = own.parent(at)) {
      const row = rowOf.get(at);
      if (row !== undefined) return row;
    }
    return null;
  }

  /** The elements of a row's node that fit a selector, the node itself among them when it fits. The browser itself is asked: a row can be a form, and a box of a form shadows the form's own property of its name. */
  const within = (node, selector) => [...(own.matches(node, selector) ? [node] : []), ...own.all(node, selector)];

  // --- a tap --------------------------------------------------------------------------------------------------------

  /** A tap anywhere in the page: on one of the kit's own "Show more" buttons, on a button of the tool's, on the small picture of an entry's photo, on the row of a document, or on something else, which is the browser's own matter. A click that a tool's script makes with the browser's own click() arrives here as a member's tap does. */
  function tapped(event) {
    const target = event.target;
    if (!isElement(target)) return;
    const plain = target.closest('button');
    const list = plain === null ? undefined : listOfMore.get(plain);
    if (list !== undefined) {
      event.preventDefault();
      void showMore(list);
      return;
    }
    const button = target.closest('[data-button]');
    if (button !== null) {
      event.preventDefault();
      void press(button);
      return;
    }
    const picture = target.closest('img[data-photo]');
    const row = picture === null ? null : rowAround(picture);
    if (row !== null && row.photo) {
      event.preventDefault();
      // The wallet's page reads the picture of 720 pixels and shows it in its own box.
      tell({ kind: 'show', what: 'photo', id: row.entryId });
      return;
    }
    // A tap anywhere on a document's row opens the wallet's box for that document. While a press is under way it does nothing, as a tap on a button.
    const paper = paperAround(target);
    if (paper === null || busy) return;
    event.preventDefault();
    openDocument(paper.documentId);
  }

  /**
   * A press of a button of the tool's page. A button with no row, and one
   * whose anoSkill the kit does not make work, does nothing; and while a
   * press of this tool is under way, another tap does nothing. At a press
   * the cursor leaves the text box that it stood in: a phone's keyboard
   * closes then, and the whole page is in sight again. A button that has
   * the focus keeps it.
   */
  async function press(button) {
    const name = button.getAttribute('data-button');
    const row = tool.buttons.find((one) => one.name === name);
    if (row === undefined || !SKILLS.has(row.skill) || busy) return;
    const cursor = document.activeElement;
    if (isElement(cursor) && (cursor.localName === 'textarea' || cursor.localName === 'select' || (cursor.localName === 'input' && TEXT_INPUTS.has(cursor.type)))) cursor.blur();
    outcome = null;
    await work(() => {
      switch (row.skill) {
        case 'save_entry':
          return save(row);
        case 'find_entries':
          return find(row);
        case 'change_entries':
          return change(row, button);
        case 'make_keeper':
          return keep(row, button);
        case 'make_document':
          return makeDocument(row);
        case 'list_documents':
          return listDocuments(row);
        case 'make_layout':
          return makeLayout(row);
        case 'save_picture':
          return savePicture(row);
        default:
          return ask(row, button);
      }
    });
    const answer = outcome ?? { ok: false, error: 'not sent' };
    outcome = null;
    // The box of a document that this press made opens once the press's work has ended.
    const madeId = made;
    made = null;
    if (madeId !== null) openDocument(madeId);
    emit('pressed', row.name, answer);
  }

  /** "Show more" under a list: the next entries of the find that filled it, put under the ones that stand there. Under a list that a search by a sentence filled, it sends back what the last answer handed out, and the masterpod answers the next entries. Under a list of documents: the next 30 documents. */
  async function showMore(list) {
    const { last, next, search } = list;
    if (list.documents !== null) {
      if (busy || next === null) return;
      await work(async () => {
        const res = await fillDocuments(list, next);
        return res.ok ? null : refused(res);
      });
      return;
    }
    if (busy || last === null || (next === null && search === null)) return;
    await work(async () => {
      const res = await fill(list, last, next ?? 0, search);
      return res.ok ? noneFit(list) : refused(res);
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
  async function work(run) {
    busy = true;
    picturesLine = null;
    line(null);
    let now;
    try {
      now = await run();
    } catch {
      now = failed('failed');
    }
    busy = false;
    answered = now !== null;
    line(now ?? (picturesMissing() ? picturesLine : null));
    picturesLine = null;
  }

  /** True while a row of a list holds a photo whose small picture is not there and is not on its way. */
  function picturesMissing() {
    for (const list of lists.values()) {
      for (const row of list.rows) {
        if (row.photo && !small.has(row.entryId) && !without.has(row.entryId) && !asking.has(row.entryId)) return true;
      }
    }
    return false;
  }

  /** Sends one press, with the turning ring in the line while it is under way. In a tap's work the line is that work's own. A press that belongs to a script's own press, such as the fill of the lists after it, leaves a sentence where it stands. */
  function send(button, taken) {
    if (busy || shown === null || shown.kind === 'working') line({ kind: 'working' });
    return call('press', { button, taken });
  }

  /** Sends one press, and sends the same press again after RESEND_WAIT_MS, RESENDS times at the most, while `again` says of its answer that the masterpod could not take the press at that moment. The ring turns the whole time. Returns the last answer. An outcome of the wallet's own, with nothing sent, is not sent again. */
  async function sendAgain(button, taken, again) {
    for (let sent = 0; ; sent += 1) {
      const res = await send(button, taken);
      if (res.ok || res.own !== undefined || sent >= RESENDS || !again(res)) return res;
      await new Promise((resolve) => setTimeout(resolve, RESEND_WAIT_MS));
    }
  }

  /** The sentence for a request for pictures that failed. Null for the two answers that say the request itself was shaped wrong: the pictures stay empty then, and nothing is said. */
  function picturesRefused(res) {
    const reason = errorOf(res);
    return res.status === 400 && (reason === 'invalid entryIds' || reason === 'invalid size') ? null : refused(res);
  }

  /** The sentence for a list that a search by a sentence filled with nothing and that has no entry left to come; null for any other list. */
  function noneFit(list) {
    return list.last !== null && bySentence(list.last.filter) && list.rows.length === 0 && list.search === null ? failed('noneFit') : null;
  }

  // --- the six anoSkills of entries, of a keeper and of a question ------------------------------------------------

  /**
   * "Save an entry". The browser is asked first whether the form's boxes
   * are filled in as the page asks (required, min, max, maxlength): when
   * they are not, it marks the box and nothing is sent. Then the values
   * of the form's boxes go out with an id that the kit makes for the
   * entry. When the form's photo box holds a photo, the file goes with
   * the press: the wallet's page reads its day, time and place, and
   * sends the file as it is for a tool that keeps the full photo, and
   * one drawing of 720 pixels for every other tool. A photo alone is a
   * save. After the masterpod's yes the picture that the wallet's page
   * drew comes back as bytes and stands under the new entry's id; for a
   * tool that keeps the full photo none comes back, and the lists ask
   * for the entry's small picture. The form is emptied, unless its row
   * keeps it, and the page's lists are filled again.
   *
   * A save that the masterpod could not take at that moment, or whose
   * answer did not come, is sent again by itself, with the same id. A
   * press that still got no answer, or an answer with a status from 500
   * on, may have saved the entry all the same: so its id is kept, and
   * the same values with the same photo go out with it again at the
   * member's next tap. Other values, or another photo, are another entry
   * and get an id of their own.
   */
  async function save(row) {
    const form = formOf(row.form);
    if (form === null) return failed('failed');
    if (!own.reportValidity(form)) return failed('boxMarked');
    const values = valuesOf(form, tool.fields);
    const file = photoIn(form);
    if (Object.keys(values).length === 0 && file === null) return failed('nothing');
    const tried = `${row.name}\n${JSON.stringify(values)}${file === null ? '' : `\n${file.name}\n${file.size}\n${file.lastModified}`}`;
    const entryId = unanswered.get(tried) ?? newId();
    const res = await sendAgain(row.name, file === null ? { entryId, values } : { entryId, values, photo: file }, saveAgain);
    outcome = asAnswer(res);
    if (res.own !== undefined) return refused(res);
    if (!res.ok) {
      if (res.status === 0 || res.status >= 500) unanswered.set(tried, entryId);
      else unanswered.delete(tried);
      return refused(res);
    }
    unanswered.delete(tried);
    keepSmall(entryId, res.small);
    changedHere([entryId], res);
    if (row.keeps_form !== true) {
      own.reset(form);
      // The masterpod deleted this form's typed words with the save: the wallet's page is told that the form was emptied here, and not by the member.
      typedSay('form', row.form, true);
    }
    await fillAgain();
    return done('saved');
  }

  /** Holds the picture that the wallet's page drew for a save, under the new entry's id, so that the lists show it and it is not asked for. */
  function keepSmall(entryId, picture) {
    if (picture instanceof Blob && !small.has(entryId)) small.set(entryId, URL.createObjectURL(picture));
  }

  /** "Find entries": the list that the button's row names is filled with what the boxes of its filter form find, from the first entry on. With a sentence in the form's box sentence, it is a search of the tool's photos by that sentence; when it has no entry to show, the line says so. */
  async function find(row) {
    const list = row.list === null ? undefined : lists.get(row.list);
    if (list === undefined) return null;
    const filter = filterFor(row);
    if (filter === null) return failed('failed');
    const found = { button: row.name, filter };
    const res = await fill(list, found);
    outcome = asAnswer(res);
    if (!res.ok) return refused(res);
    list.last = found;
    return noneFit(list);
  }

  /**
   * "Change or delete entries". A button that stands inside a row of a
   * list works on that one entry; any other works on the ticked entries
   * of the list that its row names. Before a row that deletes, the
   * wallet's page asks the member in its own box, and answers
   * `cancelled` when they say no. Any other row writes the values of its
   * form's boxes into the entries; a box that the member left empty
   * changes nothing. Afterwards the page's lists are filled again, also
   * when the masterpod found one of the entries gone.
   *
   * In an anoCloudTool the press also names, for each entry, the number of
   * its last change as this page shows it. When somebody has changed one of
   * the entries since, the masterpod writes nothing: the lists are filled
   * again, so that the member sees that change, and the line says what
   * happened. What they typed still stands in the form, and their ticks
   * stand, so a second press makes their change. When one of the entries
   * does not stand in its list any more, because it was deleted or does
   * not fit the list's filter now, the line says so. A change carries an id
   * too: one whose answer did not come goes out under the same id at the
   * member's next tap, and is written once. A button that works only on
   * one's own entries says so when an entry of somebody else's is ticked,
   * and nothing is sent.
   */
  async function change(row, button) {
    const around = rowAround(button);
    const list = row.list === null ? undefined : lists.get(row.list);
    const worked = around !== null ? [around] : list === undefined ? [] : tickedRows(list);
    const entryIds = worked.map((one) => one.entryId);
    if (entryIds.length === 0) return failed('noneTicked');
    if (entryIds.length > PRESS_ENTRIES_MAX) return failed('tooManyTicked', { n: entryIds.length });
    if (worked.some((one) => notReached(row, one))) return failed('onlyYours');
    const shownAt = cloud === null ? {} : { shown: worked.map((one) => one.change) };

    if (row.delete) {
      // No ring while the wallet's box asks: the wallet's page starts it after the member's yes.
      const res = await call('press', { button: row.name, taken: { entryIds, ...shownAt } });
      outcome = asAnswer(res);
      if (res.own === 'cancelled') return null;
      if (changedBefore(res)) return (await goneFromList(worked)) ?? failed('deleteBehind', { n: entryIds.length });
      if (!res.ok) return refused(res);
      wroteHere('entries', res);
      afterDelete(entryIds, around === null ? list : undefined);
      await fillAgain({ deleted: entryIds });
      const deleted = res.body !== null && typeof res.body === 'object' ? res.body.deleted : undefined;
      return done('deleted', { n: typeof deleted === 'number' ? deleted : entryIds.length });
    }

    const form = formOf(row.form);
    if (form === null) return failed('failed');
    const values = valuesOf(form, tool.fields);
    if (Object.keys(values).length === 0) return failed('nothing');
    const taken = { entryIds, values, ...shownAt };
    const tried = `${row.name}\n${JSON.stringify(taken)}`;
    const changeId = cloud === null ? null : (unanswered.get(tried) ?? newId());
    const res = await send(row.name, cloud === null ? taken : { ...taken, changeId });
    outcome = asAnswer(res);
    if (cloud !== null) triedAfter(tried, changeId, res);
    if (changedBefore(res)) return (await goneFromList(worked)) ?? failed('changeBehind', { n: entryIds.length });
    if (!res.ok) {
      if (notThere(res)) {
        if (cloud !== null) return (await goneFromList(worked)) ?? refused(res);
        await fillAgain();
      }
      return refused(res);
    }
    changedHere(entryIds, res);
    // A press that worked on a list's ticked entries takes the ticks of that list off.
    if (around === null && list !== undefined) untick(list, null);
    await fillAgain({ changed: entryIds, values, number: changeOf(res) });
    const changed = res.body !== null && typeof res.body === 'object' ? res.body.changed : undefined;
    return done('changed', { n: typeof changed === 'number' ? changed : entryIds.length });
  }

  /** True when a button whose row works only on one's own entries does not work on this entry: somebody else saved it, and the tool is not this person's own. Never in an ordinary anoTool. */
  function notReached(row, one) {
    return cloud !== null && !cloud.mine && row.entries === 'own' && one.savedBy !== cloud.me;
  }

  /** True for the masterpod's refusal of a change or a delete of an entry that somebody else has changed since this page was shown it. */
  const changedBefore = (res) => res.status === 409 && errorOf(res) === 'entry changed';

  /** The number of an entry's last change that the answer to a save or a change names, in an anoCloudTool; undefined when it names none. */
  const changeOf = (res) => (res.body !== null && typeof res.body === 'object' && typeof res.body.change === 'number' ? res.body.change : undefined);

  /** A press of this page saved or changed these entries: the number that its answer names is held for each of them, so that a script can change one that stands in no list. */
  function changedHere(entryIds, res) {
    const number = changeOf(res);
    if (number !== undefined) for (const id of entryIds) changes.set(id, number);
    wroteHere('entries', res);
  }

  /** In an anoCloudTool a press of this page wrote something, `of` the entries or the documents. What this person does is no news to the tool's script, unless somebody else did something right before it: the answer names the number of the press and the one before it. */
  function wroteHere(of, res) {
    const before = cloud !== null && res.body !== null && typeof res.body === 'object' ? res.body.before : undefined;
    const number = changeOf(res);
    if (typeof before === 'number' && number !== undefined && heard[of] !== null && heard[of] >= before && heard[of] < number) heard[of] = number;
  }

  /** The masterpod refused a press of an anoCloudTool because somebody else had changed or deleted one of its entries. `worked` are the rows that it worked on, all of one list. The lists are filled again, so that this person sees what was done. Returns the sentence for entries that do not stand in their list any more, which a second press would leave out, or null when all of them do. */
  async function goneFromList(worked) {
    const list = Array.from(lists.values()).find((one) => one.rows.includes(worked[0]));
    const entryIds = worked.map((row) => row.entryId);
    await fillAgain({ anew: true });
    const gone = list === undefined ? 0 : entryIds.filter((id) => !list.rows.some((row) => row.entryId === id)).length;
    return gone === 0 ? null : failed('goneFromList', { n: entryIds.length, gone });
  }

  /** True for the masterpod's refusal of a press whose entry is not there any more. */
  const notThere = (res) => res.status === 404 && errorOf(res) === 'entry not found';

  /** After a delete of entries. The id of a save that got no answer is kept for a second try (unanswered): once its entry was deleted here it is forgotten. A deleted entry is ticked in no list any more, and a press that worked on the ticked entries of `ofList` takes all the ticks of that list off. */
  function afterDelete(entryIds, ofList) {
    for (const [tried, id] of unanswered) {
      if (entryIds.includes(id)) unanswered.delete(tried);
    }
    for (const one of lists.values()) untick(one, one === ofList ? null : entryIds);
  }

  /**
   * "Make it a keeper": the photo of one entry becomes a keeper, a photo
   * that the pod keeps for a long time. The button stands inside a row of
   * a list and works on that row's entry. For an entry without a photo
   * the line says so, and nothing is sent. The kit names the entry; the
   * wallet's page asks the member in its own box, reads the heads of the
   * photo's sizes, works the keys out and sends the press. No key
   * reaches this frame.
   */
  async function keep(row, button) {
    const around = rowAround(button);
    if (around === null) return null;
    if (!around.photo) return failed('noPhoto');
    const res = await call('press', { button: row.name, taken: { entryId: around.entryId } });
    outcome = asAnswer(res);
    if (res.own === 'cancelled') return null;
    if (cloud !== null && (res.own === 'nokeys' || notThere(res))) return (await goneFromList([around])) ?? refused(res);
    if (res.own === 'nokeys') {
      // The entry is gone, or its photo's file is not there to read: the lists that the masterpod fills are read again.
      await fillAgain();
      return refused(res);
    }
    if (!res.ok) {
      // The entry has ended meanwhile: the lists are read again, and a list that a search by a sentence filled loses its row.
      if (notThere(res)) await fillAgain({ deleted: [around.entryId] });
      return refused(res);
    }
    return done(res.status === 201 ? 'keeperMade' : 'keeperAlready');
  }

  /**
   * "Ask the small model" and "Ask the large model": one question to an
   * AI model, and its answer. The press carries the text of the boxes of
   * the row's form, each under its box's name; several boxes of one
   * name, such as ticked check boxes, are joined with a comma. The list
   * of layouts is left out: it is no box of a question. The browser is
   * not asked whether the boxes are filled in as the page asks: a box
   * that a save requires can be the very box that the model fills.
   *
   * For a row whose with_photo is true, one photo goes along. A button
   * outside every row of a list sends the file of the form's photo box,
   * which the wallet's page draws anew as one picture; with none picked
   * the line says so. A button inside a row of a list names that row's
   * entry, and the wallet's page works out the key of its saved photo.
   * With no text and no photo, the line asks for one, and nothing is
   * sent.
   *
   * The answer comes line by line, as the wallet's page reads it. The
   * ring turns the whole time, and while the model searches the web the
   * line says so beside the ring. An answer that is plain text is written
   * into its places (answerPlaces), which are emptied when the press
   * goes out. An answer that fills boxes comes whole in the last line
   * and is put into the boxes then (put). A stream that breaks off with
   * no last line is an answer that was cut off. A question is sent once.
   */
  async function ask(row, button) {
    const form = formOf(row.form);
    if (form === null) return failed('failed');
    const around = rowAround(button);
    const fills = row.fills.length > 0;
    const values = {};
    // The list of layouts is no box of a question: a button that asks a model can share its form with the button that makes a document.
    for (const [name, texts] of givenOf(own.all(form, BOXES).filter((box) => !own.matches(box, 'select[data-layouts]')))) values[name] = texts.join(', ');
    const taken = { values };
    if (row.with_photo && around !== null) {
      if (!around.photo) return failed('noPhoto');
      taken.entryId = around.entryId;
    } else if (row.with_photo) {
      const file = photoIn(form);
      if (file === null) return failed('pickPhoto');
      taken.photo = file;
    } else if (Object.keys(values).length === 0) {
      return failed('nothing');
    }
    const places = fills || row.answer === null ? [] : answerPlaces(row.answer, around);
    for (const place of places) place.textContent = '';
    line({ kind: 'working' });
    const got = await asked(row, taken, (written) => {
      for (const place of places) place.textContent = written;
    });
    outcome = got.answer;
    const res = got.res;
    if (!res.ok) {
      if (cloud !== null && around !== null && (res.own === 'nokeys' || notThere(res))) return (await goneFromList([around])) ?? refused(res);
      if (res.own === 'nokeys') await fillAgain();
      // The entry has ended meanwhile: the lists are read again, and a list that a search by a sentence filled loses its row.
      else if (around !== null && notThere(res)) await fillAgain({ deleted: [around.entryId] });
      return refused(res);
    }
    const ended = got.last;
    if (ended === null) return failed('answerCut');
    if ('error' in ended) return failed(ended.error === 'anotools busy' ? 'modelBusy' : ended.error === 'answer cut off' ? 'answerCut' : 'failed');
    if (ended.stop === 'refused') return failed('declined');
    if (ended.stop === 'length') return failed(fills ? 'answerLongBoxes' : 'answerLong');
    if (!fills) return got.written.trim() === '' ? failed('declined') : null;
    if (typeof ended.values !== 'object' || ended.values === null) return failed('answerCut');
    let filledAny = false;
    for (const name of row.fills) {
      const text = Object.hasOwn(ended.values, name) ? ended.values[name] : null;
      // An empty text leaves its box as it is.
      if (typeof text !== 'string' || text.trim() === '') continue;
      filledAny = true;
      put(form, name, text);
    }
    // What the answer put into the boxes stands there as the member's own typing does: it is saved with the form's typed words.
    if (filledAny) typedSay('form', row.form, false);
    return filledAny ? done('filled') : failed('declined');
  }

  /**
   * One question to an AI model through a row, read to its end. Returns
   * the call's answer (`res`), the text that came (`written`), the last
   * line as it was read (`last`: { stop, values }, { error }, or null
   * when none came), and `answer`, the whole as a tool's script reads
   * it: { ok, text, values } or { ok: false, error }. `onText` gets the
   * text so far at each piece, and the line says beside the ring when the
   * model searches the web.
   */
  async function asked(row, taken, onText) {
    let written = '';
    let searching = false;
    let last = null;
    const res = await call('ask', { button: row.name, taken }, (piece) => {
      if (typeof piece !== 'object' || piece === null) return;
      if (typeof piece.text === 'string') {
        // The next piece of the answer takes the words on a search away.
        if (searching && shown !== null && shown.kind === 'working') line({ kind: 'working' });
        searching = false;
        written += piece.text;
        if (onText !== null) onText(written);
      } else if (piece.searching === true) {
        searching = true;
        if (shown !== null && shown.kind === 'working') line({ kind: 'working', key: 'searching' });
      } else if (piece.done === true) {
        last = { stop: piece.stop === 'length' || piece.stop === 'refused' ? piece.stop : 'end', values: piece.values };
      } else if (typeof piece.error === 'string') {
        last = { error: piece.error };
      }
    });
    let answer;
    if (!res.ok) answer = asAnswer(res);
    else if (last === null) answer = { ok: false, error: 'answer cut off' };
    else if ('error' in last) answer = { ok: false, error: last.error };
    else if (last.stop === 'refused') answer = { ok: false, error: 'declined' };
    else answer = { ok: true, text: written, values: typeof last.values === 'object' && last.values !== null ? last.values : undefined, stop: last.stop };
    return { res, written, last, answer };
  }

  /** The places for the plain-text answer of a button: every element that carries data-answer="name" in the row of a list that the button stands in, or, for a button outside every row, outside every row. */
  function answerPlaces(name, row) {
    const named = (place) => place.getAttribute('data-answer') === name;
    if (row !== null) return row.nodes.flatMap((node) => (isElement(node) ? within(node, '[data-answer]') : [])).filter(named);
    return Array.from(document.querySelectorAll('[data-answer]')).filter((place) => named(place) && rowAround(place) === null);
  }

  /**
   * Puts one text of an answer into the boxes of `form` that carry
   * `name`, each by its kind. An input of one of the kinds of
   * VALUE_INPUTS and a textarea get the text; a box that takes only one
   * form of text, such as a number, a day or a time, takes only what
   * the browser takes as that, and stays as it was for any
   * other text. A select picks the option whose value is the text, or
   * else the one whose words are the text; with no such option it stays
   * as it is. Of radio inputs the one whose value is the text is ticked.
   * Check boxes: the text is cut at commas, and a box is ticked when its
   * value is among the pieces and unticked otherwise. Any other input,
   * the photo box among them, is left alone. The text goes in as a
   * box's value, never as HTML.
   */
  function put(form, name, text) {
    const pieces = text.split(',').map((piece) => piece.trim()).filter((piece) => piece !== '');
    for (const box of own.all(form, BOXES)) {
      if (box.getAttribute('name') !== name) continue;
      if (box.localName === 'select') {
        const options = own.all(box, 'option');
        const option = options.find((one) => one.value === text) ?? options.find((one) => one.text === text);
        if (option !== undefined) option.selected = true;
      } else if (box.localName === 'textarea') {
        box.value = text;
      } else if (box.type === 'radio') {
        if (box.value === text) box.checked = true;
      } else if (box.type === 'checkbox') {
        box.checked = pieces.includes(box.value);
      } else if (VALUE_INPUTS.has(box.type)) {
        const before = box.value;
        box.value = text;
        if (box.value === '') box.value = before;
      }
    }
  }

  // --- the four anoSkills of documents ----------------------------------------------------------------------------

  /**
   * "Make a document". The press carries an id that the kit makes for
   * the document; the text of the boxes of the row's form, each under
   * its box's name, several boxes of one name joined with a comma; the
   * ticked entries of the row's list, in the list's order; and the name
   * that the member picked in the form's list of layouts, when the form
   * holds one. The list of layouts is no box. With no title the line
   * asks for one, and with more ticked entries than one press takes it
   * says so: nothing is sent then.
   *
   * After the masterpod's yes every list of documents of the page is
   * filled again, the form is emptied and the ticks of the row's list
   * are taken off, unless the row keeps its form, and the wallet's box
   * opens with the new document, once this press's work has ended.
   *
   * A press that got no answer, or an answer with a status from 500 on,
   * may have made the document all the same. So its id is kept, and the
   * same boxes, entries and layout go out with it again at the member's
   * next tap. A press is not sent again by itself.
   */
  async function makeDocument(row) {
    const form = formOf(row.form);
    if (form === null) return failed('failed');
    const boxes = {};
    for (const [name, texts] of givenOf(own.all(form, BOXES).filter((box) => !own.matches(box, 'select[data-layouts]')))) boxes[name] = texts.join(', ');
    if (!Object.hasOwn(boxes, 'title')) return failed('titleFirst');
    const list = row.list === null ? undefined : lists.get(row.list);
    const worked = list === undefined ? [] : tickedRows(list);
    const entryIds = worked.map((one) => one.entryId);
    if (entryIds.length > PRESS_ENTRIES_MAX) return failed('tooManyTicked', { n: entryIds.length });
    if (worked.some((one) => notReached(row, one))) return failed('onlyYours');
    const pickedIn = own.all(form, 'select[data-layouts]')[0];
    const picked = pickedIn === undefined ? '' : pickedIn.value;
    const taken = picked === '' ? { boxes, entryIds } : { boxes, entryIds, layout: picked };
    const tried = `${row.name}\n${JSON.stringify(taken)}`;
    const documentId = unanswered.get(tried) ?? newId();
    const res = await send(row.name, { documentId, ...taken });
    outcome = asAnswer(res);
    if (res.own !== undefined) return refused(res);
    if (!res.ok) {
      if (res.status === 0 || res.status >= 500) unanswered.set(tried, documentId);
      else unanswered.delete(tried);
      return documentNotMade(res, worked);
    }
    unanswered.delete(tried);
    if (row.keeps_form !== true) {
      own.reset(form);
      // The masterpod deleted the typed words of the form and of the list with the press: the wallet's page is told that both were emptied here.
      if (list !== undefined) untick(list, null, true);
      typedSay('form', row.form, true);
    }
    wroteHere('documents', res);
    await fillAllDocuments();
    made = documentId;
    return done('documentMade');
  }

  /** After a press of "Make a document" that the masterpod refused. For a layout that the tool no longer has, the tool's layouts are read again and stand in the page's lists of layouts as they are now. When an entry is no longer there, the lists are read again. The sentence is the wallet's page's, by the call. */
  async function documentNotMade(res, worked) {
    const reason = errorOf(res);
    if (res.status === 404 && reason === 'layout not found') {
      const got = await call('layoutNames', {});
      if (got.ok && Array.isArray(got.names)) fillLayouts(got.names.filter((name) => typeof name === 'string'));
    } else if (notThere(res)) {
      if (cloud !== null && worked.length > 0) return (await goneFromList(worked)) ?? refused(res);
      await fillAgain();
    }
    return refused(res);
  }

  /** "List the documents": the list of documents that the button's row names is filled again, from its newest document on. */
  async function listDocuments(row) {
    const list = row.list === null ? undefined : lists.get(row.list);
    if (list === undefined || list.documents === null) return null;
    const res = await fillDocuments(list, 0);
    outcome = asAnswer(res);
    return res.ok ? null : refused(res);
  }

  /**
   * One press of list_documents for a list of documents, and its answer
   * written into the page: for each document what stands in the list's
   * template, once more, with the document's title in the places that
   * carry data-title, the day on which it was made in the places that
   * carry data-day, and in an anoCloudTool the username of whoever made
   * it in the places that carry data-saved-by, each as text. With
   * `offset` 0 the rows that stood in the list are taken out first; with
   * any other the new rows go under them. The kit's own "Show more"
   * stands under the list while documents are left.
   */
  async function fillDocuments(list, offset) {
    const res = await send(list.documents, { offset });
    if (!res.ok) return res;
    const found = bodyOf(res);
    if (offset === 0) {
      for (const paper of list.papers) for (const node of paper.nodes) node.remove();
      list.papers = [];
    }
    const stands = new Set(list.papers.map((paper) => paper.documentId));
    for (const one of foundIn(found, 'documents', 'documentId')) {
      if (stands.has(one.documentId)) continue;
      const paper = paperFor(list, one);
      list.element.append(...paper.nodes);
      list.papers.push(paper);
    }
    list.fills += 1;
    list.next = found.more === true ? offset + PAGE_DOCUMENTS : null;
    if (offset === 0) numbered(list, found);
    placeMore(list);
    emit('filled', list.name);
    return res;
  }

  /** One document as a row of a list of documents. The row is in no page yet. */
  function paperFor(list, one) {
    const copy = document.importNode(list.template.content, true);
    for (const place of Array.from(copy.querySelectorAll('[data-title]'))) place.textContent = typeof one.title === 'string' ? one.title : '';
    for (const place of Array.from(copy.querySelectorAll('[data-day]'))) place.textContent = savedDayShown(one.savedAt, tag);
    for (const place of Array.from(copy.querySelectorAll('[data-saved-by]'))) place.textContent = typeof one.savedBy === 'string' ? one.savedBy : '';
    const paper = { documentId: one.documentId, nodes: Array.from(copy.childNodes) };
    for (const node of paper.nodes) {
      if (isElement(node)) paperOf.set(node, paper);
    }
    showToolPictures(copy);
    return paper;
  }

  /** What an answer holds, as an object; empty for an answer with none. */
  const bodyOf = (res) => (res.body !== null && typeof res.body === 'object' ? res.body : {});

  /** The entries, or the documents, that the body of an answer holds under `name`: each that has an id under `id`. */
  const foundIn = (body, name, id) => (Array.isArray(body[name]) ? body[name].filter((one) => one !== null && typeof one === 'object' && typeof one[id] === 'string') : []);

  /** Every list of documents of the page, filled again from its newest document on: after a document was made or deleted. A fill that fails leaves its list as it stood. */
  async function fillAllDocuments() {
    for (const list of lists.values()) {
      if (list.documents === null) continue;
      try {
        await fillDocuments(list, 0);
      } catch {
        // The list stays as it stood.
      }
    }
  }

  /** The row of a list of documents that `element` stands in, or is; null for an element outside every such row. */
  function paperAround(element) {
    for (let at = element; at !== null; at = own.parent(at)) {
      const paper = paperOf.get(at);
      if (paper !== undefined) return paper;
    }
    return null;
  }

  /** Asks the wallet's page to open its own box for one document. The box reads the document, shows it, hands its Word file over and deletes it, all in the wallet's page; when it has closed, the wallet's page says how it ended (boxClosed). */
  function openDocument(documentId) {
    if (boxOpen) return;
    boxOpen = true;
    tell({ kind: 'show', what: 'document', id: documentId });
  }

  /** The wallet's box for one document has closed. When the document was deleted in it, or when the masterpod said that it is no longer there, every list of documents of the page is filled again, and after a delete the line says so. When the kit's last read of the tool's own pictures failed, they are asked for once more: the box may have read them meanwhile. */
  async function boxClosed(ended) {
    boxOpen = false;
    if (!picturesOk && showsOwnPictures()) void readPictures();
    if ((ended !== 'deleted' && ended !== 'gone') || busy) return;
    await work(async () => {
      await fillAllDocuments();
      return ended === 'deleted' ? done('documentDeleted') : null;
    });
  }

  /**
   * "Make a layout": the masterpod has the large AI model write a
   * layout from a description, and keeps it in the tool under a name.
   * The press carries the boxes description and name of the row's form,
   * and the names of the boxes and of the lists of the tool's buttons
   * that make documents, read from the page (documentNames). With no
   * description, or with no name, the line asks for it, and nothing is
   * sent. The answer comes line by line, as a question's does; it has
   * no line of text, and the ring turns until its last line. After that
   * line the line says that the layout is made, and the wallet's page
   * puts under it what the model wrote about a thing that it left out,
   * from the stream that it read itself; the name under which the
   * masterpod kept the layout is put into every list of layouts of the
   * page; and the form is emptied. A press is sent once.
   */
  async function makeLayout(row) {
    const form = formOf(row.form);
    if (form === null) return failed('failed');
    const typedIn = givenOf(own.all(form, BOXES));
    const description = typedIn.get('description')?.[0] ?? '';
    const name = typedIn.get('name')?.[0] ?? '';
    if (description === '') return failed('describeFirst');
    if (name === '') return failed('nameFirst');
    line({ kind: 'working' });
    const got = await layoutAsked(row, { description, name });
    outcome = got.answer;
    if (!got.res.ok) return refused(got.res);
    const ended = got.last;
    // A stream that broke off with no last line is an answer that was cut off.
    if (ended === null) return failed('answerCut');
    if ('error' in ended) return failed(ended.error === 'layout not made' ? 'layoutFailed' : ended.error === 'answer cut off' ? 'answerCut' : 'failed');
    own.reset(form);
    // The emptied form is sent as its typed words: the masterpod deletes the row that held the description.
    typedSay('form', row.form, false);
    return done('layoutMade', { call: got.res.call });
  }

  /** One press of "Make a layout", read to its end: the call's answer (`res`), its last line as it was read (`last`: { name }, { error }, or null when none came), and `answer`, the whole as a tool's script reads it. The new layout's name is put into the page's lists of layouts. */
  async function layoutAsked(row, values) {
    let last = null;
    const res = await call('ask', { button: row.name, taken: { values, names: documentNames() } }, (piece) => {
      if (typeof piece !== 'object' || piece === null) return;
      if (piece.done === true) last = { name: typeof piece.name === 'string' && piece.name !== '' ? piece.name : values.name };
      else if (typeof piece.error === 'string') last = { error: piece.error };
    });
    let answer;
    if (!res.ok) answer = asAnswer(res);
    else if (last === null) answer = { ok: false, error: 'answer cut off' };
    else if ('error' in last) answer = { ok: false, error: last.error };
    else {
      addLayout(last.name);
      answer = { ok: true, name: last.name };
    }
    return { res, last, answer };
  }

  /** The names that a press of "Make a layout" tells the masterpod, as the page has them: the names of the boxes of the forms of the tool's buttons that make documents, without the list of layouts, and the names of those buttons' lists, each name once. A layout names its parts by them. */
  function documentNames() {
    const boxes = new Set();
    const listNames = new Set();
    for (const row of tool.buttons) {
      if (row.skill !== 'make_document') continue;
      if (row.list !== null && lists.has(row.list)) listNames.add(row.list);
      const form = formOf(row.form);
      if (form === null) continue;
      for (const box of own.all(form, BOXES)) {
        const name = box.getAttribute('name') ?? '';
        if (name !== '' && isBox(box) && !own.matches(box, 'select[data-layouts]')) boxes.add(name);
      }
    }
    return { boxes: [...boxes], lists: [...listNames] };
  }

  /** Fills every list of layouts of the page with these names, each as an option; the name that was picked stays picked when it is still among them. */
  function fillLayouts(names) {
    for (const select of Array.from(document.querySelectorAll('select[data-layouts]'))) {
      const picked = select.value;
      select.replaceChildren(...names.map((name) => layoutOption(name)));
      if (names.includes(picked)) select.value = picked;
    }
  }

  /** Puts the name of a new layout into every list of layouts of the page that does not hold it, behind the names that stand there. */
  function addLayout(name) {
    for (const select of Array.from(document.querySelectorAll('select[data-layouts]'))) {
      if (!Array.from(select.options).some((option) => option.value === name)) select.append(layoutOption(name));
    }
  }

  /** One name of a layout as an option of a list of layouts: the name is the option's value and its words, as text. */
  function layoutOption(name) {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    return option;
  }

  /**
   * "Save a picture": the photo of the form's photo box becomes a
   * picture of the tool's own, under the name that the button's row
   * gives it. With no photo picked the line says so. The file goes with
   * the press, and the wallet's page draws it anew once, at 720 pixels,
   * and sends that drawing. After the masterpod's yes the drawing comes
   * back as bytes and shows wherever
   * the page names the picture, the form is emptied and sent as its
   * typed words, and the tool's pictures are asked for again. A press is
   * sent once: a second arrival would save the picture a second time.
   */
  async function savePicture(row) {
    const form = formOf(row.form);
    if (form === null) return failed('failed');
    const file = photoIn(form);
    if (file === null) return failed('pickPhoto');
    const res = await send(row.name, { photo: file });
    outcome = asAnswer(res);
    if (!res.ok) return refused(res);
    pictureSaved(row, res);
    own.reset(form);
    // The emptied form is sent as its typed words: the masterpod deletes the row that held what stood beside the photo.
    typedSay('form', row.form, false);
    // A read that fails now says nothing: the line says what the press did.
    await readPictures();
    return done('pictureSaved');
  }

  /** A picture of the tool's own was saved: the picture as the wallet's page drew it stands under the picture's name until the masterpod's own small picture comes. */
  function pictureSaved(row, res) {
    const said = res.body !== null && typeof res.body === 'object' ? res.body.name : undefined;
    const name = typeof said === 'string' && said !== '' ? said : row.picture;
    if (typeof name !== 'string' || !(res.small instanceof Blob)) return;
    const before = toolPictures.get(name) ?? null;
    toolPictures.set(name, URL.createObjectURL(res.small));
    showToolPictures(document);
    if (before !== null) URL.revokeObjectURL(before);
  }

  // --- the lists ----------------------------------------------------------------------------------------------------

  /** The filter of a button of find_entries as the page has it at this moment: the boxes of the form that its row names, or no filter for a row that names none. Null when the row names a form that the page does not have. */
  function filterFor(row) {
    if (row.form === null) return {};
    const form = formOf(row.form);
    return form === null ? null : filterOf(form, tool.fields);
  }

  /**
   * The first fill, when the tool opens: for each list the kit presses,
   * by itself, the first button of find_entries whose row names that
   * list, with that button's filter form as the page has it, and for a
   * list of documents the first button of list_documents whose row names
   * it. A list that no row names stays empty. When the page shows
   * pictures of the tool's own (showsOwnPictures), they are asked
   * for too. The line shows the sentence of a fill that failed, and
   * nothing when all are filled.
   */
  async function fillFirst() {
    let now = null;
    // The pictures of the tool's own are asked for beside the lists.
    const pictures = showsOwnPictures() ? readPictures() : null;
    for (const list of lists.values()) {
      if (list.documents !== null) {
        const res = await fillDocuments(list, 0);
        if (!res.ok) now = refused(res);
        if (res.own === 'nokey') break;
        continue;
      }
      const row = tool.buttons.find((one) => one.skill === 'find_entries' && one.list === list.name);
      const filter = row === undefined ? null : filterFor(row);
      if (row === undefined || filter === null) continue;
      list.last = { button: row.name, filter };
      const res = await fill(list, list.last, 0);
      if (!res.ok) now = refused(res);
      // Without the anoPod encryption key no press is sent: the other lists are not tried.
      if (res.own === 'nokey') break;
    }
    const lost = pictures === null ? null : await pictures;
    return now ?? lost;
  }

  /**
   * After a save, a change or a delete: every list is filled again with
   * the find that it was filled with last, from the first entry on. A
   * fill that fails now leaves its list as it stood; the line says what
   * the press itself did. A list that a search by a sentence filled is
   * not searched again: `sent` says what the press deleted or changed,
   * and the list is mended from it (mend). With `anew` in `sent`, in an
   * anoCloudTool, it is searched again too, and each list is read on as
   * far as it stood (readAsFar): somebody else has changed an entry, and
   * what they changed has to be seen before a press can change it once
   * more.
   */
  async function fillAgain(sent = {}) {
    for (const list of lists.values()) {
      if (list.last === null) continue;
      const sentence = bySentence(list.last.filter);
      if (sentence && sent.anew !== true) {
        mend(list, sent);
        continue;
      }
      try {
        if (sent.anew !== true || sentence) await fill(list, list.last);
        else {
          const read = await readAsFar(list);
          if (read !== null) inPlace(() => writeAgain(list, read));
        }
      } catch {
        // The list stays as it stood.
      }
    }
  }

  /** A list that a search by a sentence filled, after a press that deleted or changed entries: the deleted entries' rows are taken out of it, and the values that the press sent are written into the rows of the changed entries, whose tick boxes follow the ticks that are held for the list. Nothing is asked of the masterpod for it. The place for the list's count then says how many entries the list shows. */
  function mend(list, sent) {
    if (sent.deleted !== undefined) {
      const gone = new Set(sent.deleted);
      for (const row of list.rows) {
        if (gone.has(row.entryId)) for (const node of row.nodes) node.remove();
      }
      list.rows = list.rows.filter((row) => !gone.has(row.entryId));
    }
    if (sent.changed !== undefined && sent.values !== undefined) {
      const changed = new Set(sent.changed);
      for (const row of list.rows) {
        if (!changed.has(row.entryId)) continue;
        row.values = { ...row.values, ...sent.values };
        if (sent.number !== undefined) Object.assign(row, { changedBy: cloud.me, changedAt: new Date().toISOString(), change: sent.number });
        for (const node of row.nodes) {
          if (!isElement(node)) continue;
          writeWho(row, (selector) => within(node, selector));
          for (const place of within(node, '[data-field]')) place.textContent = valueShown(tool.fields, place.getAttribute('data-field') ?? '', row.values, tag);
          for (const tick of within(node, 'input[data-tick]')) tick.checked = list.ticked !== null && list.ticked.has(row.entryId);
        }
      }
    }
    writeCounts(list, null);
    emit('filled', list.name);
  }

  /**
   * One press of find_entries for a list, and its answer written into
   * the page. With `offset` 0 the rows that stood in the list are taken
   * out first; with any other the new rows go under them. An entry that
   * stands in the list already is not put in a second time. Then the
   * counts of the list are written, the kit's own "Show more" stands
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
  async function fill(list, found, offset = 0, more = null) {
    const search = bySentence(found.filter);
    const fresh = search ? more === null : offset === 0;
    const res = !search
      ? await send(found.button, { filter: found.filter, offset, kinds: kindsCounted(list) })
      : await sendAgain(found.button, more === null ? { filter: found.filter, today: ownDay(new Date()) } : { filter: found.filter, search: more }, searchAgain);
    if (!res.ok) return res;
    const body = bodyOf(res);
    const entries = foundIn(body, 'entries', 'entryId');
    numbersIn(entries);
    if (fresh) {
      for (const row of list.rows) for (const node of row.nodes) node.remove();
      list.rows = [];
    }
    const stands = new Set(list.rows.map((row) => row.entryId));
    for (const entry of entries) {
      if (stands.has(entry.entryId)) continue;
      const row = rowFor(list, entry);
      list.element.append(...row.nodes);
      list.rows.push(row);
    }
    widen(list.element);
    list.fills += 1;
    list.next = !search && body.more === true ? offset + PAGE_ENTRIES : null;
    list.search = search ? (body.search ?? null) : null;
    if (fresh) numbered(list, body);
    placeMore(list);
    writeCounts(list, search ? null : body);
    void askPictures();
    emit('filled', list.name);
    return res;
  }

  /** In an anoCloudTool, holds the number of the last change of each of these entries, as an answer handed them out. */
  function numbersIn(entries) {
    if (cloud === null) return;
    for (const entry of entries) if (typeof entry.change === 'number') changes.set(entry.entryId, entry.change);
  }

  /** A list was filled from its beginning. In an anoCloudTool the answer names the last change that the list now holds; a further page of it leaves that number, because what was changed between the two is not seen in the first page. */
  function numbered(list, body) {
    list.number = typeof body.lastChange === 'number' ? body.lastChange : 0;
    knows(kindOf(list), body);
  }

  /** In an anoCloudTool, the first that the page shows, or that the tool's script reads by itself, `of` the entries or the documents: the script is told of what comes after it. */
  function knows(of, body) {
    if (typeof body.lastChange === 'number') heard[of] ??= body.lastChange;
  }

  /** What a list shows, as `there` and `heard` name it. */
  const kindOf = (list) => (list.documents === null ? 'entries' : 'documents');

  /** In an anoCloudTool, writes into a row who saved its entry (data-saved-by), and who changed it last and on which day (data-changed-by, data-changed-day), each as text. A part that carries data-changed shows only for an entry that has been changed. `places` gives the elements of the row that fit a selector. */
  function writeWho(row, places) {
    if (cloud === null) return;
    for (const place of places('[data-saved-by]')) place.textContent = row.savedBy;
    for (const place of places('[data-changed-by]')) place.textContent = row.changedBy ?? '';
    for (const place of places('[data-changed-day]')) place.textContent = row.changedAt === null ? '' : savedDayShown(row.changedAt, tag);
    for (const place of places('[data-changed]')) place.hidden = row.changedAt === null;
  }

  /** One entry as a row of a list: what stands in the list's template, once more, with the entry's values written into its places, each as text, with the entry's small picture in its places for a photo when the kit holds it, with the tool's own pictures in their places, and with its tick boxes ticked when the member has ticked the entry in this list. In an anoCloudTool also with who saved and changed it (writeWho), and without the buttons that do not work on an entry of somebody else's. The row stands in no page yet. It is made as a part of this one all the same (importNode), so that the browser can open its picture before that. */
  function rowFor(list, entry) {
    const values = entry.values !== null && typeof entry.values === 'object' ? entry.values : {};
    const copy = document.importNode(list.template.content, true);
    for (const place of Array.from(copy.querySelectorAll('[data-field]'))) place.textContent = valueShown(tool.fields, place.getAttribute('data-field') ?? '', values, tag);
    for (const place of Array.from(copy.querySelectorAll('[data-day]'))) place.textContent = savedDayShown(entry.savedAt, tag);
    const row = { list, entryId: entry.entryId, savedAt: entry.savedAt, photo: entry.photo === true, values, nodes: [] };
    if (cloud !== null) {
      Object.assign(row, { savedBy: typeof entry.savedBy === 'string' ? entry.savedBy : '', changedBy: typeof entry.changedBy === 'string' ? entry.changedBy : null, changedAt: typeof entry.changedAt === 'string' ? entry.changedAt : null, change: typeof entry.change === 'number' ? entry.change : 0 });
      writeWho(row, (selector) => Array.from(copy.querySelectorAll(selector)));
      for (const button of Array.from(copy.querySelectorAll('[data-button]'))) {
        const named = tool.buttons.find((one) => one.name === button.getAttribute('data-button'));
        if (named !== undefined && notReached(named, row)) button.remove();
      }
    }
    row.nodes = Array.from(copy.childNodes);
    for (const node of row.nodes) {
      if (isElement(node)) rowOf.set(node, row);
    }
    // An entry that the member has ticked in this list is ticked again in its new row.
    if (list.ticked !== null && list.ticked.has(row.entryId)) {
      for (const tick of Array.from(copy.querySelectorAll('input[data-tick]'))) tick.checked = true;
    }
    showToolPictures(copy);
    const picture = row.photo ? small.get(row.entryId) : undefined;
    if (picture !== undefined) showSmall(row, picture);
    return row;
  }

  // --- the pictures -------------------------------------------------------------------------------------------------

  /** Puts a small picture into the places for a photo of one row: every img element of it that carries data-photo. */
  function showSmall(row, address) {
    for (const node of row.nodes) {
      if (!isElement(node)) continue;
      for (const image of within(node, 'img[data-photo]')) image.src = address;
    }
  }

  /** Puts an entry's small picture into every row of every list that shows that entry. */
  function showSmallOf(entryId, address) {
    for (const list of lists.values()) {
      for (const row of list.rows) {
        if (row.entryId === entryId) showSmall(row, address);
      }
    }
  }

  /**
   * Asks the wallet's page for the small pictures of the entries on the
   * page's lists that hold a photo and whose small picture the kit does
   * not hold, 30 in a request at the most, and shows each in every row
   * of every list that shows its entry. A picture comes as bytes, and
   * the address that shows it is made here, in the frame. It is no
   * press: no ring turns for it, and a tap works meanwhile. An entry that
   * is asked for at this moment is not asked for by a second call. After
   * a request that failed, its pictures stay empty and are asked for
   * again when a list is filled next, and the line says the sentence of
   * that failure; a press's own sentence is not painted over by it. A
   * picture that did not come, or did not open, stays empty while the
   * page stands. With `rows`, rows that stand in no list yet, it asks for
   * theirs. With `quiet`, for an update that nobody asked for, a request
   * that failed says nothing.
   */
  async function askPictures({ rows = null, quiet = false } = {}) {
    const wanted = new Set();
    for (const row of rows ?? Array.from(lists.values()).flatMap((list) => list.rows)) {
      if (row.photo && !small.has(row.entryId) && !asking.has(row.entryId) && !without.has(row.entryId)) wanted.add(row.entryId);
    }
    const ids = [...wanted];
    for (const id of ids) asking.add(id);
    for (let from = 0; from < ids.length; from += PICTURES_AT_A_TIME) {
      const some = ids.slice(from, from + PICTURES_AT_A_TIME);
      const got = await call('pictures', { entryIds: some, size: 'thumbnail' });
      for (const id of some) asking.delete(id);
      const now = Array.isArray(got.pictures) || quiet ? null : picturesRefused(got);
      if (now !== null) {
        // While a press is under way the sentence waits for its end (work); after a press that said something it is left out.
        if (busy) picturesLine = now;
        else if (!answered) line(now);
      }
      for (const one of Array.isArray(got.pictures) ? got.pictures : []) {
        if (one === null || typeof one !== 'object' || typeof one.entryId !== 'string') continue;
        if (!(one.picture instanceof Blob)) {
          without.add(one.entryId);
        } else {
          // A picture that a script's own request brought meanwhile is held already: the rows get that one.
          let address = small.get(one.entryId);
          if (address === undefined) {
            address = URL.createObjectURL(one.picture);
            small.set(one.entryId, address);
          }
          showSmallOf(one.entryId, address);
        }
      }
    }
  }

  /** The kit's own button "Show more" under a list: there while entries are left after the ones that stand in it, or, for a list that a search by a sentence filled, while the masterpod has entries left to answer. Under a list that is a part of a table it stands under the table. */
  function placeMore(list) {
    if (list.next === null && list.search === null) {
      if (list.more !== null) list.more.remove();
      list.more = null;
      return;
    }
    if (list.more !== null) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = words.showMore;
    listOfMore.set(button, list);
    const table = ['table', 'thead', 'tbody', 'tfoot', 'tr'].includes(list.element.localName) ? list.element.closest('table') : null;
    (table ?? list.element).after(button);
    list.more = button;
  }

  /** The counts of a list, written into their places outside every row: how many entries the find found, the sum of a number field over them, and how many different values a field has among them. With `found` null the list is one that a search by a sentence filled, which counts nothing: the place for the count says how many entries the list shows, and the places for a sum and for a count of kinds stay empty. */
  function writeCounts(list, found) {
    const places = (attribute, named) => Array.from(document.querySelectorAll(`[${attribute}]`)).filter((place) => place.getAttribute(named) === list.name && rowAround(place) === null);
    const sums = found !== null && found.sums !== null && typeof found.sums === 'object' ? found.sums : {};
    const kinds = found !== null && found.kinds !== null && typeof found.kinds === 'object' ? found.kinds : {};
    for (const place of places('data-count', 'data-count')) place.textContent = grouped(found !== null && typeof found.found === 'number' ? found.found : list.rows.length);
    for (const place of places('data-sum', 'data-of')) {
      const name = place.getAttribute('data-sum') ?? '';
      place.textContent = Object.hasOwn(sums, name) ? grouped(sums[name]) : '';
    }
    for (const place of places('data-kinds', 'data-of')) {
      const name = place.getAttribute('data-kinds') ?? '';
      place.textContent = Object.hasOwn(kinds, name) ? grouped(kinds[name]) : '';
    }
  }

  /** The fields whose different values the page counts for a list: the names in its places data-kinds, each once, and only fields of the tool. A press of find_entries names them. */
  function kindsCounted(list) {
    const names = new Set();
    for (const place of Array.from(document.querySelectorAll('[data-kinds]'))) {
      const name = place.getAttribute('data-kinds') ?? '';
      if (place.getAttribute('data-of') === list.name && rowAround(place) === null && tool.fields.some((one) => one.name === name)) names.add(name);
    }
    return [...names];
  }

  /** The rows of a list whose tick box is ticked, in the order of the list. */
  function tickedRows(list) {
    const isTicked = (box) => box.localName === 'input' && box.type === 'checkbox' && box.checked;
    return list.rows.filter((row) => row.nodes.some((node) => isElement(node) && ((node.hasAttribute('data-tick') && isTicked(node)) || Array.from(node.querySelectorAll('[data-tick]')).some(isTicked))));
  }

  /** Takes the member's ticks off a list: every tick (`entryIds` null), or the ticks of these entries. The tick boxes of the rows that stand in the list follow, and the wallet's page is told the list's ticks anew, as its typed words; `emptied` says that a press of "Make a document" took them off. */
  function untick(list, entryIds, emptied = false) {
    const held = list.ticked;
    if (held === null) return;
    const before = held.size;
    if (entryIds === null) held.clear();
    else for (const id of entryIds) held.delete(id);
    if (held.size !== before) {
      for (const row of list.rows) {
        if (held.has(row.entryId)) continue;
        for (const node of row.nodes) {
          if (isElement(node)) for (const tick of within(node, 'input[data-tick]')) tick.checked = false;
        }
      }
    }
    if (held.size !== before || emptied) typedSay('list', list.name, emptied);
  }

  // --- what others in an anoCloudTool have changed -----------------------------------------------------------------------

  /**
   * An anoCloudTool updates by itself. Every few seconds the wallet's page
   * says what the last change of an entry and of a document is that this
   * person can see (`there`). Each list that does not hold it yet is read
   * again (readAsFar), and the pictures of its new rows are waited for
   * (pictured). Then all of them are written at once (writeAgain), at a
   * moment in which the person touches and scrolls nothing (still), with
   * what they look at left where it is (inPlace). What they type and what
   * they have ticked stays. A list that a search by a sentence filled is
   * not searched again. At the end the tool's script is told, for what it
   * found by itself.
   *
   * Nothing shows of it: no ring turns, every button works meanwhile, and
   * a read that fails says nothing. While a press is under way no list is
   * written, because the press works on the rows that stand there, and a
   * list that was filled meanwhile holds something newer. Whatever is left
   * out here comes the next time that the wallet's page says something.
   * One sentence can come of it: that an entry which this person had
   * ticked does not stand in its list any more.
   */
  async function update() {
    const now = { ...there };
    const behind = Array.from(lists.values()).filter((list) => list.number < now[kindOf(list)] && (list.documents !== null || (list.last !== null && !bySentence(list.last.filter))));
    for (const of of Object.keys(heard)) heard[of] ??= now[of];
    const tells = listeners.news.length > 0 && Object.keys(heard).some((of) => heard[of] < now[of]);
    if (busy || updating || (behind.length === 0 && !tells) || performance.now() < restUntil) return;
    updating = true;
    try {
      const reads = [];
      for (const list of behind) {
        const { fills } = list;
        const read = await readAsFar(list);
        restUntil = Math.max(restUntil, performance.now()) + REST_MS * (read?.requests ?? 1);
        if (read !== null) reads.push({ list, fills, read });
      }
      await Promise.race([pictured(reads.flatMap(({ read }) => read.rows).filter((row) => row.photo && !row.nodes.some((node) => node.isConnected))), new Promise((resolve) => setTimeout(resolve, PICTURES_WAIT_MS))]);
      for (let looks = 0; looks < STILL_LOOKS && !still(); looks += 1) await new Promise((resolve) => setTimeout(resolve, STILL_MS));
      if (busy || !still()) return;
      let gone = 0;
      inPlace(() => {
        for (const { list, fills, read } of reads) if (list.fills === fills) gone += writeAgain(list, read);
      });
      if (gone > 0) line(failed('ticksGone', { n: gone }));
      if (tells) {
        Object.assign(heard, now);
        emit('news');
      }
    } finally {
      updating = false;
    }
  }

  /**
   * Reads a list of an anoCloudTool again because somebody else has
   * changed something: from its beginning, until there are as many rows
   * as stand in it and each ticked entry is among them, and to its end
   * when its end stands in the page, for two pages more than it has at
   * the most. A press works on the ticked rows that stand in the page,
   * and it was not this person who moved them.
   *
   * Nothing is written here. Returns what the list is to hold, or null
   * when a request failed: its rows in their order (`rows`), what the first
   * answer says of the whole list (`body`), where its next page begins
   * (`next`), and how many requests it took. The row of an entry that
   * nobody has changed is the one that stands in the page, and is not made
   * anew: so a part of it that the person has opened stays open, its
   * picture does not flicker, and what a script has written into it still
   * stands there. Every other row is new and in no page yet.
   */
  async function readAsFar(list) {
    const papers = list.documents !== null;
    const [name, id, page] = papers ? ['documents', 'documentId', PAGE_DOCUMENTS] : ['entries', 'entryId', PAGE_ENTRIES];
    const before = papers ? list.papers : list.rows;
    const whole = list.next === null;
    const most = Math.min(FILLED_PAGES_MAX, Math.ceil(before.length / page) + 2);
    const ticked = papers ? [] : tickedRows(list).map((row) => row.entryId);
    const found = new Map();
    let first = null;
    for (let requests = 1; ; requests += 1) {
      const offset = (requests - 1) * page;
      const res = await call('press', papers ? { button: list.documents, taken: { offset } } : { button: list.last.button, taken: { filter: list.last.filter, offset, kinds: kindsCounted(list) } });
      if (!res.ok) return null;
      const body = bodyOf(res);
      first ??= body;
      for (const one of foundIn(body, name, id)) if (!found.has(one[id])) found.set(one[id], one);
      const enough = !whole && found.size >= before.length && ticked.every((one) => found.has(one));
      if (body.more !== true || enough || requests >= most) {
        const same = (one) => before.find((row) => row[id] === one[id] && (papers || row.change === one.change));
        const rows = Array.from(found.values(), (one) => same(one) ?? (papers ? paperFor(list, one) : rowFor(list, one)));
        // A list with more rows than are read again keeps its end as it stood.
        const rest = body.more === true && found.size < before.length ? before.slice(before.findLastIndex((row) => found.has(row[id])) + 1) : [];
        return { rows: [...rows, ...rest], body: first, next: rest.length > 0 ? list.next : body.more === true ? offset + page : null, requests };
      }
    }
  }

  /** Gets the small pictures of these rows, which stand in no page yet, and puts each into its row. It resolves when they are there and the browser has opened them, so that the rows have their full height at once. */
  async function pictured(rows) {
    if (rows.length === 0) return;
    await askPictures({ rows, quiet: true });
    for (const row of rows) if (small.has(row.entryId)) showSmall(row, small.get(row.entryId));
    await Promise.all(rows.flatMap((row) => row.nodes.filter(isElement)).flatMap((node) => within(node, 'img')).map((image) => image.decode().catch(() => undefined)));
  }

  /** Writes into a list of an anoCloudTool what was read of it (readAsFar). A row that stands in the page already is not moved without need. Returns how many ticked entries do not stand in the list any more. */
  function writeAgain(list, { rows, body, next }) {
    const papers = list.documents !== null;
    const ticked = papers ? [] : tickedRows(list);
    for (const row of papers ? list.papers : list.rows) if (!rows.includes(row)) for (const node of row.nodes) node.remove();
    let after = null;
    for (const node of rows.flatMap((row) => row.nodes).reverse()) {
      if (node.parentNode !== list.element || node.nextSibling !== after) list.element.insertBefore(node, after);
      after = node;
    }
    if (papers) list.papers = rows;
    else list.rows = rows;
    list.fills += 1;
    list.next = next;
    numbered(list, body);
    placeMore(list);
    if (!papers) {
      for (const row of rows) {
        changes.set(row.entryId, row.change);
        // The person can have ticked the entry, or taken its tick off, since the row was made.
        for (const node of row.nodes) if (isElement(node)) for (const tick of within(node, 'input[data-tick]')) tick.checked = list.ticked !== null && list.ticked.has(row.entryId);
      }
      widen(list.element);
      writeCounts(list, body);
      void askPictures({ quiet: true });
    }
    emit('filled', list.name);
    return ticked.filter((one) => !rows.some((row) => row.entryId === one.entryId)).length;
  }

  /** A tap in the moment after an update, on something that stood somewhere else before it or was not there: the person meant what stood there. The tap is stopped before the tool's script and the kit hear of it. A press of a key is no such tap. */
  function tooSoon(event) {
    if (!event.isTrusted || event.detail === 0 || performance.now() - movedAt > MOVED_MS || !isElement(event.target)) return;
    const thing = event.target.closest(TAPPED) ?? (rowAround(event.target) ?? paperAround(event.target))?.nodes.find(isElement);
    if (thing === undefined || Math.abs(thing.getBoundingClientRect().top - (stood.get(thing) ?? Number.NEGATIVE_INFINITY)) <= 4) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  /** Notices the person's finger, or the button of their mouse, and what they scroll. */
  function watchHand() {
    addEventListener('click', tooSoon, true);
    const hand = (event) => {
      touching = event.type === 'mousedown' || (event.touches?.length ?? 0) > 0;
      touched = performance.now();
    };
    for (const what of ['touchstart', 'touchend', 'touchcancel', 'mousedown', 'mouseup']) document.addEventListener(what, hand, { capture: true, passive: true });
    document.addEventListener('scroll', () => { touched = performance.now(); }, { capture: true, passive: true });
  }

  /** True while the person touches nothing, nothing scrolls, and no words of the page are marked. Marked words, and a finger whose end the page was never told of, count for ten seconds. */
  function still() {
    const since = performance.now() - touched;
    return since > STILL_MS && (since > 10_000 || (!touching && (getSelection()?.isCollapsed ?? true)));
  }

  /** Does `write`, which changes the lists of the page although the person pressed nothing, and leaves what they look at where it is on the screen (staysIn): the page, or the part of it that scrolls, is scrolled by as much as the lists have moved it. Chrome, and Safari from iOS 27 on, do a part of this by themselves, right when the kit asks where things stand; the kit does what is left. */
  function inPlace(write) {
    const page = document.documentElement;
    const boxes = new Set();
    for (const list of lists.values()) for (let one = list.element; one !== null && one !== page; one = own.parent(one)) if (scrolls(one)) boxes.add(one);
    boxes.add(page);
    const stays = Array.from(boxes, (box) => [box, staysIn(box)]);
    const rows = Array.from(lists.values()).flatMap((list) => [...list.rows, ...list.papers]);
    stood = new Map();
    for (const thing of [...own.all(document.body, TAPPED), ...rows.flatMap((row) => row.nodes.filter(isElement).slice(0, 1))]) {
      const place = thing.getBoundingClientRect();
      if (place.height > 0 && place.bottom > 0 && place.top < innerHeight) stood.set(thing, place.top);
    }
    write();
    for (const [box, by] of stays) scrollOn(box, by());
    movedAt = performance.now();
  }

  /**
   * What stays where it is on the screen when the lists of the page change
   * by themselves, inside one part of the page that scrolls: the box that
   * the person types in, while it is in sight; else, at the end of that
   * part, its end, as in a chat; and else the first thing in sight that
   * still stands there afterwards. At the beginning of that part nothing
   * is held, so that a new entry comes into sight. Returns a function
   * that says afterwards, in pixels, how far the part has to be scrolled
   * for it.
   */
  function staysIn(box) {
    const inside = (one) => {
      for (let at = one; at !== null; at = own.parent(at)) {
        if (at === box) return true;
        if (['fixed', 'sticky'].includes(getComputedStyle(at).position)) return false;
      }
      return false;
    };
    const topOf = (one) => one.getBoundingClientRect().top;
    const place = box === document.documentElement ? { left: 0, right: pageWidth(), top: 0, bottom: innerHeight } : box.getBoundingClientRect();
    const cursor = typedSeen(innerHeight) ? typedIn() : null;
    if (cursor !== null && inside(cursor) && cursor.getBoundingClientRect().bottom > place.top && topOf(cursor) < place.bottom) {
      const top = topOf(cursor);
      return () => topOf(cursor) - top;
    }
    if (Math.abs(box.scrollTop) < 2) return () => 0;
    const toEnd = () => box.scrollHeight - box.clientHeight - box.scrollTop;
    if (toEnd() < 2) return toEnd;
    const seen = new Map();
    for (let y = Math.max(0, place.top) + 2; y < Math.min(innerHeight, place.bottom); y += 8) {
      const one = elementAt((place.left + place.right) / 2, y);
      if (one === null || seen.has(one) || !inside(one) || Array.from(lists.values()).some((list) => one.contains(list.element))) continue;
      seen.set(one, topOf(one));
    }
    return () => {
      for (const [one, top] of seen) if (one.isConnected) return topOf(one) - top;
      return 0;
    };
  }

  // --- the pictures of the tool's own -------------------------------------------------------------------------------

  /** The kit's last read of the tool's own pictures came: false until one did. */
  let picturesOk = false;

  /** Whether the tool has pictures of its own to show: a button of it saves one. In an anoCloudTool that button can be its owner's alone, so there a place for such a picture counts too, in the page or in a list's template. */
  const showsOwnPictures = () =>
    tool.buttons.some((one) => one.skill === 'save_picture') || (cloud !== null && [document, ...Array.from(lists.values(), (list) => list.template.content)].some((root) => root.querySelector('img[data-picture]') !== null));

  /** Asks the wallet's page for the pictures of the tool's own, holds each small picture under its name, as an address that this page makes from the bytes, and shows each wherever the page names it. A picture whose small size did not come keeps the small picture that stood under its name, which is the one that was drawn for an upload. Returns the sentence of a request that failed, or null. */
  async function readPictures() {
    const got = await call('ownPictures', {});
    if (!Array.isArray(got.pictures)) {
      picturesOk = false;
      return refused(got);
    }
    const replaced = [];
    for (const one of got.pictures) {
      if (one === null || typeof one !== 'object' || typeof one.name !== 'string') continue;
      const held = toolPictures.get(one.name) ?? null;
      if (one.picture instanceof Blob) {
        if (held !== null) replaced.push(held);
        toolPictures.set(one.name, URL.createObjectURL(one.picture));
      } else if (!toolPictures.has(one.name)) {
        toolPictures.set(one.name, null);
      }
    }
    picturesOk = true;
    showToolPictures(document);
    for (const address of replaced) URL.revokeObjectURL(address);
    return null;
  }

  /** Puts the small picture of each picture of the tool's own into its places under `root`: every img element that carries data-picture. A place whose picture the tool does not have shows nothing. */
  function showToolPictures(root) {
    for (const image of Array.from(root.querySelectorAll('img[data-picture]'))) {
      const address = toolPictures.get(image.getAttribute('data-picture') ?? '') ?? null;
      if (address === null) image.removeAttribute('src');
      else image.src = address;
    }
  }

  // --- typed words --------------------------------------------------------------------------------------------------

  /** What a form's boxes give at this moment, or which entries of a list are ticked, as the text that is saved; null for nothing. */
  function typedText(place, name) {
    if (place === 'list') {
      const list = lists.get(name);
      return list === undefined || list.ticked === null ? null : typedList(list.ticked);
    }
    const form = formOf(name);
    return form === null ? null : typedForm(givenOf(own.all(form, BOXES)));
  }

  /**
   * Tells the wallet's page what a form gives, or which entries of a
   * list are ticked, after a change: the wallet's page saves it at the
   * masterpod, encrypted, with its own timing, and sends once more what
   * is unsent when the tool's page is left. It can do that because it
   * holds what the kit said last: a frame that is taken away has no
   * time to say anything. `emptied` is true when the kit itself emptied
   * the form, or took the ticks off, after a press with which the
   * masterpod deleted those typed words.
   */
  function typedSay(place, name, emptied) {
    if (typeof name !== 'string' || !(place === 'form' ? typedForms : typedLists).has(name)) return;
    tell({ kind: 'typed', place, name, text: typedText(place, name), emptied: emptied === true });
  }

  /** Typing in a box of the tool's page, or a change of a choice or of a tick: the form around the box, or the list of the row whose tick box it is, gives something else now. For a tick box the list's held ticks follow the row first. */
  function typedEvent(event) {
    const target = event.target;
    if (!isElement(target)) return;
    if (own.matches(target, 'input[data-tick]')) {
      const row = rowAround(target);
      const held = row === null ? null : row.list.ticked;
      if (row === null || held === null) return;
      const isTicked = (box) => box.type === 'checkbox' && box.checked;
      if (row.nodes.some((node) => isElement(node) && within(node, 'input[data-tick]').some(isTicked))) held.add(row.entryId);
      else held.delete(row.entryId);
      typedSay('list', row.list.name, false);
      return;
    }
    const form = target.closest('form[data-form]');
    const name = form === null ? null : own.attribute(form, 'data-form');
    if (name !== null && formOf(name) === form) typedSay('form', name, false);
  }

  /** Puts the tool's typed words back, when the tool opens and before its lists are filled: the boxes of each saved form get what they held (typedPut), and the saved ticks of each list are held, so that an entry's row is ticked when it arrives (addRow). A row of a form or a list that the page does not have is left aside. */
  function typedBack(rows) {
    for (const row of Array.isArray(rows) ? rows : []) {
      if (row === null || typeof row !== 'object' || typeof row.name !== 'string') continue;
      if (row.kind === 'form') {
        const form = formOf(row.name);
        const saved = typedGiven(row.value);
        if (!typedForms.has(row.name) || form === null || saved === null) continue;
        typedPut(form, saved);
      } else if (row.kind === 'list') {
        const list = lists.get(row.name);
        if (!typedLists.has(row.name) || list === undefined || list.ticked === null || !Array.isArray(row.value)) continue;
        list.ticked = new Set(row.value.filter((id) => typeof id === 'string' && ID.test(id)));
      }
    }
  }

  /** Puts the saved typed words of a form back into its boxes. A check box and a radio input are ticked when their value is among the texts that were saved under their name, and unticked otherwise; a text box and a textarea get the next text of their name, and a select picks the option of that value; each saved text goes to one box. A box whose name has no text left is emptied or unticked, as the member left it. A text goes in as a box's value, never as HTML. */
  function typedPut(form, saved) {
    const left = new Map([...saved].map(([name, texts]) => [name, [...texts]]));
    for (const box of own.all(form, BOXES)) {
      const name = box.getAttribute('name') ?? '';
      if (name === '' || !isBox(box)) continue;
      const texts = left.get(name) ?? [];
      if (box.localName === 'input' && (box.type === 'checkbox' || box.type === 'radio')) {
        const at = texts.indexOf(box.value.replace(LONE_HALF, '').trim());
        box.checked = at !== -1;
        if (at !== -1) texts.splice(at, 1);
        continue;
      }
      const text = texts.shift() ?? '';
      if (box.localName === 'select') {
        const option = own.all(box, 'option').find((one) => one.value.replace(LONE_HALF, '').trim() === text);
        if (option !== undefined) option.selected = true;
      } else {
        box.value = text;
      }
    }
  }

  // --- what a tool's script is given --------------------------------------------------------------------------------

  /** A number that a script calculated, as a text in the masterpod's form: at most six digits after the point, and no exponent. What is no number that can be written so goes out as its own text, and the masterpod refuses it. */
  function numberText(value) {
    if (!Number.isFinite(value)) return String(value);
    const text = value.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
    return text === '-0' ? '0' : text;
  }

  /** The values that a script hands over for a save or a change, as a form's boxes would give them: a number as a text in the masterpod's form, tags as a list of texts, and any other text with the spaces cut off its ends. An empty text, and tags of which none is left, are left out, as a box that a member leaves empty gives nothing. A value under a name that is no field goes out as it is, and the masterpod refuses it. */
  function shapedValues(sent) {
    if (sent === null || typeof sent !== 'object' || Array.isArray(sent)) return sent;
    const values = {};
    for (const [name, value] of Object.entries(sent)) {
      const field = tool.fields.find((one) => one.name === name);
      let shaped;
      if (field === undefined) shaped = value;
      else if (field.kind === 'number') shaped = typeof value === 'number' ? numberText(value) : typeof value === 'string' ? numberOnWire(value.trim()) : value;
      else if (field.kind === 'tags') shaped = typeof value === 'string' ? [...new Set(value.split(/[,\r\n]/).map((one) => one.trim()).filter((one) => one !== ''))] : value;
      else shaped = typeof value === 'string' ? value.trim() : value;
      if (field !== undefined && (shaped === '' || (Array.isArray(shaped) && shaped.length === 0))) continue;
      values[name] = shaped;
    }
    return values;
  }

  /** What a save or a document of a script's is told apart by, for the id of one that got no answer (unanswered): the row and what the press carries. Null for something that cannot be written as JSON, which is not kept. */
  function triedBy(row, carried, photo) {
    try {
      return `${row.name}\n${JSON.stringify(carried)}${photo === undefined ? '' : `\n${typeof photo.name === 'string' ? photo.name : ''}\n${photo.size}\n${typeof photo.lastModified === 'number' ? photo.lastModified : ''}`}`;
    } catch {
      return null;
    }
  }

  /** After a script's save or document: the id of one that got no answer is kept for the script's next try of the same thing, as at a tap, and forgotten once the masterpod answered. */
  function triedAfter(tried, id, res) {
    if (tried === null || res.own !== undefined) return;
    if (!res.ok && (res.status === 0 || res.status >= 500)) unanswered.set(tried, id);
    else unanswered.delete(tried);
  }

  /** The filter that a script hands over, as the boxes of a filter form would give it: a text for each box, an empty one left out, the two day boxes as moments and a number in the masterpod's form. */
  function shapedFilter(sent) {
    const filter = {};
    for (const [name, value] of Object.entries(sent !== null && typeof sent === 'object' && !Array.isArray(sent) ? sent : {})) {
      const text = typeof value === 'number' ? String(value) : value;
      if (typeof text !== 'string' || text.trim() === '') continue;
      filter[name] = filterText(name, text.trim(), tool.fields);
    }
    return filter;
  }

  /** The texts that a script hands over for a question to an AI model or for a document's boxes, each as a text under its name; a number becomes its digits, and anything else that is no text is left out. */
  function shapedTexts(sent) {
    const texts = {};
    for (const [name, value] of Object.entries(sent !== null && typeof sent === 'object' && !Array.isArray(sent) ? sent : {})) {
      if (typeof value === 'string') texts[name] = value;
      else if (typeof value === 'number') texts[name] = String(value);
    }
    return texts;
  }

  /** The ids that a script hands over, as a list. */
  const shapedIds = (sent) => (Array.isArray(sent) ? sent.filter((id) => typeof id === 'string') : []);

  /** A script's presses under way: the ring turns while there is one, and goes when the last has ended, unless a sentence stands in the line. Before a press that the wallet's own box asks about first (`asks`) the kit names no ring: the wallet's page starts it after the member's yes. */
  let under = 0;
  const begun = (asks) => {
    under += 1;
    if (!asks && !busy && (shown === null || shown.kind === 'working')) line({ kind: 'working' });
  };
  const ended = () => {
    under -= 1;
    if (under === 0 && !busy && shown !== null && shown.kind === 'working') line(null);
  };

  /**
   * One press that a tool's script makes by itself, with what it handed
   * over in `sent`. The kit completes the press before it sends it,
   * because the masterpod refuses a press that lacks what a tap's press
   * carries: it adds the id of a new entry and of a new document, where
   * a find begins and which kinds it counts, the member's date to a
   * search by a sentence, and what a new layout is told; and it brings
   * a day, a number and tags into the form in which the masterpod takes
   * them. A photo goes with the press as a file. After a press that
   * saved, changed or deleted, the lists are filled again; after one
   * that made a document, the lists of documents are filled again and
   * the wallet's box opens with the document, as after a tap. Returns
   * the answer as a script reads it. No sentence is named for it: the
   * script has the answer.
   */
  async function scriptPress(row, sent, onText) {
    const taken = sent !== null && typeof sent === 'object' && !Array.isArray(sent) ? sent : {};
    const photo = taken.photo instanceof Blob ? taken.photo : undefined;
    switch (row.skill) {
      case 'save_entry': {
        const values = shapedValues(taken.values === undefined ? {} : taken.values);
        const tried = triedBy(row, values, photo);
        const entryId = typeof taken.entryId === 'string' && ID.test(taken.entryId) ? taken.entryId : (tried === null ? undefined : unanswered.get(tried)) ?? newId();
        const res = await sendQuietly(row.name, photo === undefined ? { entryId, values } : { entryId, values, photo }, saveAgain);
        triedAfter(tried, entryId, res);
        if (res.ok) {
          keepSmall(entryId, res.small);
          changedHere([entryId], res);
          await fillAgain();
        }
        return asAnswer(res);
      }
      case 'find_entries': {
        const filter = shapedFilter(taken.filter);
        let carried;
        if (bySentence(filter)) carried = taken.search !== null && typeof taken.search === 'object' ? { filter, search: taken.search } : { filter, today: ownDay(new Date()) };
        else carried = { filter, offset: Number.isSafeInteger(taken.offset) && taken.offset >= 0 ? taken.offset : 0, kinds: Array.isArray(taken.kinds) ? taken.kinds : [] };
        const res = await call('press', { button: row.name, taken: carried });
        if (res.ok) {
          numbersIn(foundIn(bodyOf(res), 'entries', 'entryId'));
          knows('entries', bodyOf(res));
        }
        return asAnswer(res);
      }
      case 'change_entries': {
        const entryIds = shapedIds(taken.entryIds);
        // In an anoCloudTool the script can say itself what it was shown of each entry. What it does not say is the number that this page was handed last.
        const shownAt = cloud === null ? {} : { shown: entryIds.map((id, n) => (Array.isArray(taken.shown) && Number.isSafeInteger(taken.shown[n]) ? taken.shown[n] : (changes.get(id) ?? 0))) };
        if (row.delete) {
          const res = await call('press', { button: row.name, taken: { entryIds, ...shownAt } });
          if (res.ok) {
            wroteHere('entries', res);
            afterDelete(entryIds, undefined);
            await fillAgain({ deleted: entryIds });
          } else if (changedBefore(res)) await fillAgain({ anew: true });
          return asAnswer(res);
        }
        const values = shapedValues(taken.values === undefined ? {} : taken.values);
        const carried = { entryIds, values, ...shownAt };
        const tried = cloud === null ? null : triedBy(row, carried, undefined);
        const changeId = (tried === null ? undefined : unanswered.get(tried)) ?? newId();
        const res = await call('press', { button: row.name, taken: cloud === null ? carried : { ...carried, changeId } });
        triedAfter(tried, changeId, res);
        if (res.ok) {
          changedHere(entryIds, res);
          await fillAgain({ changed: entryIds, values: values !== null && typeof values === 'object' ? values : {}, number: changeOf(res) });
        } else if (changedBefore(res) || notThere(res)) await fillAgain(cloud === null ? {} : { anew: true });
        return asAnswer(res);
      }
      case 'make_keeper': {
        const res = await call('press', { button: row.name, taken: { entryId: taken.entryId } });
        return asAnswer(res);
      }
      case 'make_document': {
        const carried = { boxes: shapedTexts(taken.boxes), entryIds: shapedIds(taken.entryIds) };
        if (typeof taken.layout === 'string' && taken.layout !== '') carried.layout = taken.layout;
        const tried = triedBy(row, carried, undefined);
        const documentId = typeof taken.documentId === 'string' && ID.test(taken.documentId) ? taken.documentId : (tried === null ? undefined : unanswered.get(tried)) ?? newId();
        const res = await call('press', { button: row.name, taken: { documentId, ...carried } });
        triedAfter(tried, documentId, res);
        if (res.ok) {
          wroteHere('documents', res);
          await fillAllDocuments();
          openDocument(documentId);
        }
        return asAnswer(res);
      }
      case 'list_documents': {
        const res = await call('press', { button: row.name, taken: { offset: Number.isSafeInteger(taken.offset) && taken.offset >= 0 ? taken.offset : 0 } });
        if (res.ok) knows('documents', bodyOf(res));
        return asAnswer(res);
      }
      case 'save_picture': {
        const res = await call('press', { button: row.name, taken: photo === undefined ? {} : { photo } });
        if (res.ok) {
          pictureSaved(row, res);
          await readPictures();
        }
        return asAnswer(res);
      }
      case 'make_layout': {
        const values = shapedTexts(taken.values);
        return (await layoutAsked(row, { description: values.description ?? '', name: values.name ?? '' })).answer;
      }
      default: {
        const question = { values: shapedTexts(taken.values) };
        if (typeof taken.entryId === 'string') question.entryId = taken.entryId;
        else if (photo !== undefined) question.photo = photo;
        return (await asked(row, question, onText)).answer;
      }
    }
  }

  /** Sends one press of a script's, and sends it again as a tap's save is sent again, with no word in the line. */
  async function sendQuietly(button, taken, again) {
    for (let sent = 0; ; sent += 1) {
      const res = await call('press', { button, taken });
      if (res.ok || res.own !== undefined || sent >= RESENDS || !again(res)) return res;
      await new Promise((resolve) => setTimeout(resolve, RESEND_WAIT_MS));
    }
  }

  /** A script's presses go out one after the other: each waits for the one before it. */
  let queue = Promise.resolve();
  function queued(button, sent, onText, askOnly) {
    const run = async () => {
      const row = tool.buttons.find((one) => one.name === button);
      if (row === undefined || !SKILLS.has(row.skill) || (askOnly && !ASKS.has(row.skill))) return { ok: false, error: 'no such button' };
      begun(row.skill === 'make_keeper' || (row.skill === 'change_entries' && row.delete === true));
      try {
        const answer = await scriptPress(row, sent, typeof onText === 'function' ? onText : null);
        emit('pressed', row.name, answer);
        return answer;
      } catch {
        return { ok: false, error: 'failed' };
      } finally {
        ended();
      }
    };
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  }

  /** What a tool's script is handed, as one object with these six functions. */
  const functions = {
    /** The entries that a list of the page shows at this moment, in its order: for each its id, the moment of its save, its values, whether it has a photo, and its element in the page. In an anoCloudTool also the username of who saved it, of who changed it last and the moment of that, both null for an entry that nobody has changed, and the number of its last change. */
    entries: (name) => {
      const list = lists.get(String(name));
      const who = (row) => (cloud === null ? {} : { savedBy: row.savedBy, changedBy: row.changedBy, changedAt: row.changedAt, change: row.change });
      return list === undefined ? [] : list.rows.map((row) => ({ entryId: row.entryId, savedAt: row.savedAt, values: row.values, photo: row.photo, ...who(row), row: row.nodes.find(isElement) ?? null }));
    },
    /** The kit calls `fn` after it has filled a list or changed its rows ('filled', with the list's name), after the work of a button has ended ('pressed', with the button's name and what it answered), and in an anoCloudTool after somebody else has changed something ('news'): the lists show it by then, and a script finds again what it found by itself. */
    on: (what, fn) => {
      if (Object.hasOwn(listeners, what) && typeof fn === 'function') listeners[what].push(fn);
    },
    /** Presses a row of the tool by its name, with what its anoSkill takes, and gives the answer as an object with `ok`. It never throws. */
    press: (button, taken) => queued(button, taken, null, false),
    /** Presses a row that asks an AI model, or a row that has a layout made. `onText` is called with the answer's text so far, while it arrives. */
    ask: (button, taken, onText) => queued(button, taken, onText, true),
    /** The picture of an entry's photo as an address for an img element: the small picture, or with "large" the picture of 720 pixels. Null when the entry has none. */
    picture: async (entryId, size) => {
      const held = size === 'large' ? large : small;
      const before = held.get(entryId);
      if (before !== undefined) return before;
      if (typeof entryId !== 'string' || !ID.test(entryId)) return null;
      const got = await call('pictures', { entryIds: [entryId], size: size === 'large' ? 'medium' : 'thumbnail' });
      const one = Array.isArray(got.pictures) ? got.pictures.find((picture) => picture !== null && typeof picture === 'object' && picture.entryId === entryId) : undefined;
      if (one === undefined || !(one.picture instanceof Blob)) return null;
      const first = held.get(entryId);
      if (first !== undefined) return first;
      const address = URL.createObjectURL(one.picture);
      held.set(entryId, address);
      // The small picture is the one that the lists show: the rows of this entry get it too.
      if (held === small) showSmallOf(entryId, address);
      return address;
    },
    /** The member's own day, as 2026-12-31. */
    today: () => ownDay(new Date()),
  };

  /** What the script of an anoCloudTool is handed beside them, in the same object. */
  const cloudFunctions = {
    /** The username of the person who has the tool open. */
    me: () => cloud.me,
    /** Whether the tool is that person's own. */
    isOwner: () => cloud.mine,
    /** The usernames of everybody in the tool, the owner's first. */
    people: () => [...cloud.people],
  };

  /**
   * Starts the tool's one script, once, when the tool's page stands and
   * its lists are filled. The script's text becomes the body of a
   * function that is handed `anotool`, exactly as the masterpod's check
   * read it when Joy handed the tool over: the words `(async (anotool)
   * => {`, a line break, the script, a line break, and the closing
   * bracket; in an ordinary script, not a module, and with no strict
   * mode put around it, so that a script which the check took is read
   * the same way here. The browser loads it from a blob: address, an
   * address that it gives to a text which this page holds, and which
   * the frame's policy lets run. A script can close the function that
   * stands around it: nothing here counts on the script staying inside.
   *
   * The wallet's page is told how the start went. `ran`: the function
   * ran to its end. `failed`: it ended with a fault of its own, or the
   * browser did not run the script at all. A fault that comes later,
   * in a timer or at a tap, says nothing.
   */
  /**
   * Runs one library that the tool's script uses, before the script. The
   * library's text is a file of the wallet's own, which the wallet's page
   * fetched from the wallet's server and handed in with the tool. The
   * browser loads it from a blob: address, as the tool's script is
   * loaded, as an ordinary script of this page: so the library puts its
   * one name into the page, such as Chart, where the script finds it.
   * Resolves when the browser has run it, with false when the browser
   * could not load it.
   */
  function runLibrary(text) {
    return new Promise((done) => {
      const script = document.createElement('script');
      script.addEventListener('load', () => done(true));
      script.addEventListener('error', () => done(false));
      script.src = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
      document.head.append(script);
    });
  }

  function startScript(code) {
    let said = false;
    const say = (state) => {
      if (said) return;
      said = true;
      tell({ kind: 'script', state });
      // The wallet's page shows its own sentence of a script with a fault now, and that sentence stays until the member's next press: for the script's own presses a sentence stands in the line from here on.
      if (state === 'failed' && !busy) shown = { kind: 'failed' };
    };
    let began = false;
    self.anotool = Object.freeze(cloud === null ? functions : { ...functions, ...cloudFunctions });
    self.anotoolScriptBegan = () => {
      began = true;
    };
    self.anotoolScriptEnded = (fault) => say(fault === true ? 'failed' : 'ran');
    const script = document.createElement('script');
    // The browser ran what it could of the file: when the function never began, the browser could not read the script.
    script.addEventListener('load', () => {
      if (!began) say('failed');
    });
    script.addEventListener('error', () => say('failed'));
    script.src = URL.createObjectURL(new Blob([`self.anotoolScriptBegan();\n(async (anotool) => {\n${code}\n})(self.anotool).then(() => self.anotoolScriptEnded(false), () => self.anotoolScriptEnded(true));\n`], { type: 'text/javascript' }));
    document.head.append(script);
  }

  // --- what the wallet's page says ----------------------------------------------------------------------------------

  /** The tool as the wallet's page handed it in: the page is built, the typed words go back into the boxes, the lists are filled, and then the libraries that the tool's script uses are run, in their order, and the script is started. The wallet's page is told when the page stands, or that it could not be built. */
  async function opened(message) {
    tool = message.tool;
    cloud = message.cloud !== null && typeof message.cloud === 'object' ? message.cloud : null;
    layouts = Array.isArray(message.layouts) ? message.layouts.filter((name) => typeof name === 'string') : [];
    if (message.words !== null && typeof message.words === 'object' && typeof message.words.showMore === 'string') words = { showMore: message.words.showMore };
    if (typeof message.tag === 'string') tag = message.tag;
    try {
      build();
    } catch {
      tell({ kind: 'built', ok: false });
      return;
    }
    look();
    tell({ kind: 'stands' });
    // The typed words go back into the boxes before the lists are filled, and no button works until both are done.
    await work(async () => {
      typedBack(message.typed);
      return fillFirst();
    });
    tell({ kind: 'built', ok: true });
    if (message.run === true && typeof tool.script === 'string' && tool.script !== '') {
      // The libraries come with the tool, each as the text of its file, in the order in which the tool names them. Each has run before the next one starts, and all of them before the script.
      for (const text of Array.isArray(message.libraries) ? message.libraries : []) if (typeof text === 'string') await runLibrary(text);
      startScript(tool.script);
    } else tell({ kind: 'script', state: 'none' });
  }

  addEventListener('message', (event) => {
    if (event.source !== around) return;
    const message = event.data;
    if (typeof message !== 'object' || message === null) return;
    if (message.kind === 'answer') {
      const one = waiting.get(message.id);
      if (one === undefined) return;
      waiting.delete(message.id);
      const res = message.res !== null && typeof message.res === 'object' ? message.res : { ok: false, status: 0, body: null };
      one.done({ ...res, ok: res.ok === true, status: typeof res.status === 'number' ? res.status : 0, call: message.id });
    } else if (message.kind === 'line') {
      const one = waiting.get(message.id);
      if (one !== undefined && typeof one.onLine === 'function') one.onLine(message.line);
    } else if (message.kind === 'document') {
      void boxClosed(message.ended);
    } else if (message.kind === 'news' && tool !== null && cloud !== null) {
      for (const of of Object.keys(there)) if (typeof message[of] === 'number') there[of] = message[of];
      void update();
    } else if (message.kind === 'room') {
      roomOf(message);
    } else if (message.kind === 'wheel' && typeof message.px === 'number') {
      wheeled(message.px);
    } else if (message.kind === 'tool' && tool === null && message.tool !== null && typeof message.tool === 'object') {
      void opened(message);
    }
  });

  // The kit has started: the wallet's page hands the tool in now. The frame's file is read first, so that its body is there.
  const ready = () => tell({ kind: 'ready' });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true });
  else ready();
})();
