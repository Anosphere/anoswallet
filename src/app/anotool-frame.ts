import type { Words } from './i18n/en';
import type { OpenedTyped, OwnPicture } from './services/anotools.service';
import type { ApiResponse, LinesRead } from './services/log.service';
import type { AnoTool, AnoToolButton, AnoToolDocument, AnoToolDocuments, AnoToolEntry, AnoToolField, AnoToolFound, AnoToolPhoto, AnoToolPhotoSize, AnoToolSearchMore, AnoToolValue } from './services/masterpod-api.service';

/**
 * An anoTool's page inside the wallet: the frame that shows it, the press
 * of one of its buttons, its lists and its typed words; and the frame
 * that shows one of the tool's documents (DocumentFrame, at this file's
 * end). This file holds no Angular: the page of one tool
 * (pages/anotool.page.ts) hands it a place to put the frame, the tool,
 * the names of the tool's layouts, and what needs the wallet's services
 * (ToolOwner).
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
 * srcdoc, innerHTML or document.write. A document's layout is HTML and
 * CSS of the same kind, which an AI model wrote, and it gets into a
 * frame of its own by the same four steps (DocumentFrame).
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
 *                                 saved with the form's entry, goes to
 *                                 an AI model with a question, or is
 *                                 saved as a picture of the tool's own
 *   <select name="layout"         the list of layouts, inside the form of
 *     data-layouts>               a button that makes documents: it is
 *                                 filled with the names of the tool's
 *                                 layouts when the tool opens, and a new
 *                                 layout's name is put into it when one
 *                                 is made
 *   <img data-picture="NAME">     a picture of the tool's own, such as a
 *                                 logo that the member uploaded: it shows
 *                                 the tool's picture of that name as a
 *                                 small picture, and nothing while the
 *                                 tool has none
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
 *   in the template of a list     data-title shows a document's title and
 *   of documents                  data-day the day on which it was made;
 *                                 a tap anywhere on a document's row
 *                                 opens the wallet's box for it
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
 * with a save, with a question to an AI model, or as a picture of the
 * tool's own. A button whose anoSkill is none of the ten that this file
 * makes work does nothing: they are the three for entries, "Make it a
 * keeper", the two that ask an AI model, and the four for documents,
 * which are "Make a document", "List the documents", "Make a layout" and
 * "Save a picture".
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
 * form, each under its box's name, but for the list of layouts, which
 * is no box of a question, and for a row whose with_photo is true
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
 * A document. A button can make a document: its press carries an id that
 * the wallet makes for the document, the text of the boxes of the row's
 * form, each under its box's name, the box title among them, the ticked
 * entries of the row's list, in the list's order, and the name that the
 * member picked in the form's list of layouts, when the form holds one.
 * The masterpod saves the document, encrypted with the tool's key. A
 * list that a button of "List the documents" names is a list of
 * documents: it is filled once when the tool opens, 30 documents at a
 * time, and again after a document was made or deleted. A tap on a
 * document's row, and the making of a document, open the wallet's own
 * box for one document, which this file hands everything that it needs
 * (DocumentBox): the read of the document, the frame that shows it
 * (DocumentFrame), the small pictures of its photos, its Word file, and
 * its delete.
 *
 * A layout says what a document looks like, as HTML and CSS under a
 * name; it is part of the tool. A button can have one made: its press
 * carries a description and a name, from the boxes description and name
 * of the row's form, and the names of the boxes and of the lists of the
 * tool's buttons that make documents, read from the page. The masterpod
 * has the large AI model write the layout and keeps it, and its answer
 * comes as a stream of lines, as a question's does, with one last line.
 * The new name is put into every list of layouts of the page.
 *
 * A picture of the tool's own. A button can save one: its press carries
 * the photo of the form's photo box, drawn anew as the small picture and
 * as the picture of 720 pixels, and no tool's key; the button's row
 * gives the picture its name. When a tool opens whose rows hold such a
 * button, the tool's pictures are asked for once; each small picture is
 * shown wherever the page names it, and wherever a document's layout
 * does. The head of each picture's 720-pixel size is held, and the key
 * of that size is worked out from it at a download of a document, never
 * before. While the page does not hold the tool's pictures as the
 * masterpod has them, they are asked for again before a document whose
 * layout names one is shown, and before its download: a Word file is
 * not asked for without the pictures that its layout names.
 *
 * Typed words are what stands in the boxes of a form, and which entries
 * of a list are ticked, before a button was pressed. The wallet saves
 * them at the masterpod while a member types, so that they are there
 * after the wallet was closed and on another device. They are saved for
 * each form that stands outside every list's row and that a button
 * names, other than a form that only buttons of find_entries name, and
 * for each list whose template holds a tick box. The frame's page has
 * two listeners for it, one for typing and one for a change. Three
 * seconds after the last change of a form or a list that one is sent,
 * and while changes keep coming, at the latest 15 seconds after the
 * first change that is not sent: the whole form, or all of the list's
 * ticks, and only when it differs from what was sent last. A form whose
 * boxes give nothing, and a list with no tick, is sent as nothing, and
 * the masterpod deletes its row. When the tool's page is left with
 * something unsent, it is sent once more, and no answer is waited for.
 * The rows come back with the tool: the boxes are filled before the
 * lists are, and the saved entries are ticked in every list as its rows
 * arrive. When the masterpod saves an entry or makes a document, it
 * deletes the typed words of that button's form, and of a document's
 * list, unless the button's row keeps its form: the wallet then takes
 * them as sent, and sends nothing for them until the member types
 * again. A press that the masterpod had taken at an earlier arrival
 * deletes nothing there, so the wallet sends nothing for the emptied
 * form and for the list itself. No save of typed words of a form or a
 * list is under way while such a press of it goes out, and none goes
 * out while the press is under way: the masterpod takes the two in the
 * order in which they arrive, and a save of typed words that arrived
 * after the press would bring the old words back. What a member typed
 * is encrypted before it leaves the wallet, with a key that the
 * masterpod is never handed.
 *
 * Which row of a list belongs to which entry or to which document, and
 * which buttons are the wallet's own "Show more", is kept in this file's
 * memory and never in an attribute of the page: a tool's page cannot
 * name an entry or a document, or pose as one of the wallet's buttons.
 */

/** The line at the bottom of the screen, which is the wallet's own: the moving bar while a press is under way, with a sentence under it while that press has one to say ("Searching the web…"); a sentence that says what was done, with a note under it when there is more to read, which is what an AI model wrote about a thing that it left out of a new layout; or a sentence that says what went wrong. */
export type ToolLine = { kind: 'working'; text?: string } | { kind: 'done'; text: string; note?: string } | { kind: 'failed'; text: string };

/** How the wallet's box for one document ended, for the tool's page behind it: the document was deleted in it, the masterpod said that the document is no longer there, or neither. */
export type DocumentClosed = 'deleted' | 'gone' | null;

/**
 * What the wallet's box for one document is handed (ToolOwner.showDocument,
 * components/document-dialog.component.ts): everything that the box does
 * with that document, each as a call into this file or into the page of
 * the tool behind the box. The box itself reads nothing of a tool.
 */
export interface DocumentBox {
  /** Reads the document: the masterpod's answer, or null when the anoPod encryption key is not in the wallet's memory, so that nothing was sent. */
  read(): Promise<ApiResponse<AnoToolDocument> | null>;
  /** Makes the frame that shows the document, in `place`. Its open() builds and fills it. */
  frame(place: HTMLElement, document: AnoToolDocument): DocumentFrame;
  /** Puts the small picture of each photo of the document into the frame: the ones that the tool's page holds at once, and the others as they come. False when a picture did not come or did not open. */
  pictures(document: AnoToolDocument, frame: DocumentFrame): Promise<boolean>;
  /** The Word file of the document: the answer to the request and the file, or no file when none came. Null when the anoPod encryption key is not in the wallet's memory. */
  download(document: AnoToolDocument): Promise<{ res: ApiResponse<unknown>; file: File | null } | null>;
  /** Deletes the document. */
  remove(): Promise<ApiResponse<unknown>>;
}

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
  /** Sends one press of the button `button` that saves a picture of the tool's own, with the picture's two sizes in `taken`. Such a press carries no tool's key. */
  savePicture(button: string, taken: Record<string, unknown>): Promise<ApiResponse<unknown>>;
  /** Makes the photo of a form's photo box ready to be saved as a picture of the tool's own: the small picture and the picture of 720 pixels, each drawn anew, as base64. `small` is the small picture as it was drawn. Null when the browser cannot draw the file. */
  ownPicture(file: Blob): Promise<{ thumbnail: string; medium: string; small: Blob } | null>;
  /** The pictures of the tool's own, read and opened: `res` is the answer to the request, and `pictures` holds for each picture its name, the small picture as an address of the browser's own, which this file hands back to the browser, or null when it did not come or did not open, and the head of its 720-pixel size. `pictures` is null when the request failed. */
  ownPictures(): Promise<{ res: ApiResponse<unknown>; pictures: OwnPicture[] | null }>;
  /** The names of the tool's layouts as the masterpod has them now: the tool is read again. Null when that read failed. */
  layoutNames(): Promise<string[] | null>;
  /** A new id for a document, 32 random bytes as hex. */
  newDocumentId(): string;
  /** Reads one document of this tool: the masterpod's answer, or null when the anoPod encryption key is not in the wallet's memory, so that nothing was sent. */
  document(documentId: string): Promise<ApiResponse<AnoToolDocument> | null>;
  /** The Word file of one document. `entryIds` names the entries of the document that have a photo, and `pictures` the pictures of the tool's own that the document's layout names, each with the head of its 720-pixel size: the keys of those sizes are worked out and go with the request. `res` is the answer, and `file` is null when no file came. Null when the anoPod encryption key is not in the wallet's memory. */
  download(documentId: string, entryIds: string[], pictures: { name: string; head: Uint8Array }[]): Promise<{ res: ApiResponse<unknown>; file: File | null } | null>;
  /** Deletes one document of this tool. */
  deleteDocument(documentId: string): Promise<ApiResponse<unknown>>;
  /** Opens the wallet's own box for one document, and resolves when the box has closed, with how it ended. */
  showDocument(box: DocumentBox): Promise<DocumentClosed>;
  /** The tool's rows of typed words, as they came with the tool, opened. A row that does not open is not among them. */
  typed(): Promise<OpenedTyped[]>;
  /** Saves the typed words of one form, or the ticks of one list, at the masterpod: `text` is what they are, as JSON, which is encrypted before it is sent; null has the masterpod delete the row. Null when the anoPod encryption key is not in the wallet's memory, so that nothing was sent. */
  saveTyped(kind: 'form' | 'list', name: string, text: string | null): Promise<ApiResponse<unknown> | null>;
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
const SKILLS = new Set(['save_entry', 'find_entries', 'change_entries', 'make_keeper', 'ask_small_model', 'ask_large_model', 'make_document', 'list_documents', 'make_layout', 'save_picture']);

/** How many entries one answer of find_entries holds: the masterpod's number. The next page begins that many entries further on. */
const PAGE_ENTRIES = 30;

/** How many documents one answer of list_documents holds: the masterpod's number. The next page begins that many documents further on. */
const PAGE_DOCUMENTS = 30;

/** How many documents, layouts and pictures of its own one tool holds at the most, each for its sentence of a full tool: the masterpod's setting as production has it, and its two numbers. The masterpod's refusals name no number. */
const TOOL_DOCUMENTS_MAX = 200;
const TOOL_LAYOUTS_MAX = 20;
const TOOL_PICTURES_MAX = 5;

/** How many characters the description of a layout has at the most: the masterpod's number. A press that the masterpod refused for its two texts says that the description is too long when it is longer than this. */
const DESCRIPTION_MAX_CHARS = 4_000;

/** Typed words: a form, or the ticks of a list, are sent this long after their last change, and while changes keep coming at the latest this long after the first change that is not sent. */
const TYPED_WAIT_MS = 3_000;
const TYPED_LONGEST_MS = 15_000;

/** The boxes of a form: every input, textarea and select that carries a name. Which of them give a value is `given`'s matter. */
const BOXES = 'input[name], textarea[name], select[name]';

/**
 * A browser's own rules for headings and paragraphs, said as CSS. They
 * stand in front of a layout's CSS in a document's frame, as they stand
 * in front of it when the masterpod's AI server builds the Word file:
 * the package that writes a Word file does not copy a browser's own
 * margins, so both programs say them. It is the text of BASE_CSS in
 * that program's documents/build.js, letter for letter.
 */
const BASE_CSS = 'h1{font-size:2em;font-weight:bold;margin:0.67em 0}h2{font-size:1.5em;font-weight:bold;margin:0.83em 0}h3{font-size:1.17em;font-weight:bold;margin:1em 0}h4{font-weight:bold;margin:1.33em 0}p{margin:1em 0}th{font-weight:bold}';

/** The wallet's own rules in a document's frame, in front of BASE_CSS and the layout's CSS: a white sheet with black letters of 12 points, as a Word file has them unless the layout's CSS says otherwise; letters whose size a phone does not change by itself; and a part that is marked hidden stays hidden. */
const SHEET_CSS = 'html{background:#fff;color:#000;font-size:12pt;-webkit-text-size-adjust:100%;text-size-adjust:100%}[hidden]{display:none!important}';

/** A4 in centimetres, and a browser's pixels in one centimetre. */
const A4_SHORT_CM = 21;
const A4_LONG_CM = 29.7;
const PX_PER_CM = 96 / 2.54;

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
  /** For a list of documents: the name of the button of list_documents that fills it. Null for a list of entries. `next` is then where the next page of documents begins. */
  documents: string | null;
  /** The rows of a list of documents, in their order. */
  papers: PaperRow[];
  /** The ids of the entries that the member has ticked in this list, for a list whose template holds a tick box: the tick boxes of a row follow it when the row arrives, and it is what the wallet saves as the list's typed words. Null for a list without a tick box. */
  ticked: Set<string> | null;
}

/** One row of a list: the list that it stands in, the entry that it shows, whether that entry holds a photo, its values as the row shows them, and the nodes that the wallet put into the page for it. */
interface ToolRow {
  list: ToolList;
  entryId: string;
  photo: boolean;
  values: Record<string, AnoToolValue>;
  nodes: ChildNode[];
}

/** One row of a list of documents: the document that it shows, and the nodes that the wallet put into the page for it. */
interface PaperRow {
  documentId: string;
  nodes: ChildNode[];
}

/**
 * One form, or one list, whose typed words the wallet saves at the
 * masterpod: what the masterpod holds for it as far as the wallet
 * knows, and the state of its sending.
 */
interface TypedPlace {
  kind: 'form' | 'list';
  name: string;
  /** What the masterpod holds for it: the text that was sent last and taken, or that came with the tool; null for nothing. */
  sent: string | null;
  /** The moment of the first change that is not sent yet; null when nothing is unsent. */
  since: number | null;
  /** What sends it after TYPED_WAIT_MS; null while nothing waits. */
  timer: ReturnType<typeof setTimeout> | null;
  /** The text that waits to be sent behind a save that is under way; `undefined` when none waits. Only the newest waits: an older one that waited is dropped. */
  next: { text: string | null } | undefined;
  /** True while a save of it is under way; `idle` resolves when none is. */
  sending: boolean;
  idle: Promise<void>;
  /** A press that saves this form's work, or makes a document of it, is under way: no save of typed words goes out for it until the press has ended. */
  held: boolean;
  /** For a form or a list whose press was under way when the tool's page was left: what it gave at that moment (typedLeave). typedRelease sends it when the press did not empty the form. */
  left: string | null;
}

/** What a press did with the typed words of its form and of its list (typedRelease). `stands`: the form stands as it was. `deleted`: the masterpod said yes and deleted the typed words with the press, and the form is emptied. `emptied`: the masterpod said yes to a press that it had taken at an earlier arrival, so it deleted nothing this time, and the form is emptied. */
type TypedAfter = 'stands' | 'deleted' | 'emptied';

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
  attribute(element: Element, name: string): string | null;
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
    attribute: (one, name) => element.getAttribute.call(one, name),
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

/** True for an element that is a box of a form: a text, number, date or search input, a radio input, a check box, a textarea or a select. An input of any other kind, a file box among them, is no box. */
function isBox(box: Element): boolean {
  if (box.localName !== 'input') return box.localName === 'textarea' || box.localName === 'select';
  const type = (box as HTMLInputElement).type;
  return type === 'checkbox' || type === 'radio' || TEXT_INPUTS.has(type);
}

/** What a row of a form's typed words says, as it was read from the row's JSON: for each box's name the texts that its boxes gave. Null when the row is not in that form. */
function typedGiven(value: unknown): Map<string, string[]> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const given = new Map<string, string[]>();
  for (const [name, texts] of Object.entries(value)) {
    if (!Array.isArray(texts) || !texts.every((text) => typeof text === 'string')) return null;
    given.set(name, texts as string[]);
  }
  return given;
}

/** A form's typed words as the text that is saved: what its boxes give, by the box's name, the names in one fixed order, as JSON. Null for a form whose boxes give nothing. */
function typedForm(given: Map<string, string[]>): string | null {
  const sorted = [...given].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return sorted.length === 0 ? null : JSON.stringify(Object.fromEntries(sorted));
}

/** A list's typed words as the text that is saved: the ids of its ticked entries, in one fixed order, as JSON. Null for a list with no tick. */
function typedList(ticked: Set<string>): string | null {
  return ticked.size === 0 ? null : JSON.stringify([...ticked].sort());
}

/** What boxes give, by the box's name, each name with the values of its boxes in the order in which they came. */
function givenOf(boxes: Element[]): Map<string, string[]> {
  const byName = new Map<string, string[]>();
  for (const box of boxes) {
    const name = box.getAttribute('name') ?? '';
    const value = given(box);
    if (name === '' || value === null) continue;
    byName.set(name, [...(byName.get(name) ?? []), value]);
  }
  return byName;
}

/** What the boxes of a form give, by the box's name, each name with the values of its boxes in the order of the page. */
function givenByName(form: HTMLFormElement): Map<string, string[]> {
  return givenOf(Array.from(form.querySelectorAll(BOXES)));
}

/** A text as nodes of `page`: its lines, with a <br> between them. A value of a document goes in so, as text and never as HTML. */
function linesOf(page: Document, value: string): Node[] {
  const nodes: Node[] = [];
  value.replace(/\r\n?/g, '\n').split('\n').forEach((line, n) => {
    if (n > 0) nodes.push(page.createElement('br'));
    if (line !== '') nodes.push(page.createTextNode(line));
  });
  return nodes;
}

/** A text as paragraphs of `page`: an empty line ends a paragraph, a paragraph that holds nothing is left out, and a line break inside one stays a line break. */
function paragraphsOf(page: Document, value: string): Node[] {
  return value
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((piece) => piece.trim())
    .filter((piece) => piece !== '')
    .map((piece) => {
      const paragraph = page.createElement('p');
      paragraph.append(...linesOf(page, piece));
      return paragraph;
    });
}

/** A field's value of an entry as a list of a tool's page shows it, and as a document shows it: a text and a choice as they were saved, a number with its digits grouped, a day as the wallet writes every date, tags with a comma and a space between them. Nothing for a field that the entry has no value for, and for a name that is no field of the tool. */
function valueShown(fields: AnoToolField[], name: string, values: Record<string, AnoToolValue>, tag: string): string {
  const field = fields.find((one) => one.name === name);
  if (field === undefined || !Object.hasOwn(values, name)) return '';
  const value = values[name];
  if (field.kind === 'tags') return Array.isArray(value) ? value.join(', ') : '';
  if (typeof value !== 'string') return '';
  return field.kind === 'number' ? grouped(value) : field.kind === 'day' ? dayShown(value, tag) : value;
}

/** The index after the string of a CSS text that begins at `start`: after its closing quote, or after the end of a line that it does not close. */
function endOfString(css: string, start: number): number {
  const quote = css[start];
  let at = start + 1;
  while (at < css.length && css[at] !== quote && css[at] !== '\n') at += 1;
  return Math.min(at + 1, css.length);
}

/** A CSS text with every comment written over with spaces, so that every other character keeps its place. A comment in a string is part of the string. */
function withoutComments(css: string): string {
  let out = '';
  let at = 0;
  while (at < css.length) {
    const c = css[at];
    if (c === '/' && css[at + 1] === '*') {
      const close = css.indexOf('*/', at + 2);
      const end = close === -1 ? css.length : close + 2;
      out += css.slice(at, end).replace(/[^\n]/g, ' ');
      at = end;
    } else if (c === '"' || c === "'") {
      const end = endOfString(css, at);
      out += css.slice(at, end);
      at = end;
    } else {
      out += c;
      at += 1;
    }
  }
  return out;
}

/**
 * The page that a layout's CSS asks for: whether it lies on its side,
 * and its margin in centimetres, the same on every side. The page is
 * A4, upright, with 2 cm on every side, unless the CSS holds one rule
 * `@page { size: A4 landscape; margin: 1.5cm; }`: the size is A4, A4
 * portrait or A4 landscape, and the margin is one length in cm, from 1
 * to 5. The rule is read as the masterpod's AI server reads it when it
 * builds the Word file (pageOf in its documents/check.js), so that the
 * screen and the file have the same page: the characters "@page" stand
 * in the CSS once, as a rule of its own outside every other rule, string
 * and comment, with size and margin alone. A CSS that holds them in any
 * other way gets the plain page here; the check of a layout refuses
 * such a layout before it is kept. Only the capitals from A to Z are
 * made small for the search, so that every character keeps its place.
 */
export function pageOf(css: string): { landscape: boolean; marginCm: number } {
  const plain = { landscape: false, marginCm: 2 };
  const text = withoutComments(css);
  const lower = css.replace(/[A-Z]+/g, (capitals) => capitals.toLowerCase());
  const first = lower.indexOf('@page');
  if (first === -1) return plain;
  if (lower.indexOf('@page', first + 1) !== -1) return plain;
  let depth = 0;
  for (let at = 0; at < first; ) {
    const c = text[at];
    if (c === '"' || c === "'") {
      at = endOfString(text, at);
      if (at > first) return plain;
      continue;
    }
    if (c === '{') depth += 1;
    else if (c === '}') depth = Math.max(0, depth - 1);
    at += 1;
  }
  if (text.slice(first, first + 5).toLowerCase() !== '@page' || depth > 0) return plain;
  const open = text.indexOf('{', first);
  const close = text.indexOf('}', first);
  if (open === -1 || close === -1 || close < open || text.slice(first + 5, open).trim() !== '') return plain;
  const said = new Map<string, string>();
  for (const piece of text.slice(open + 1, close).split(';')) {
    if (piece.trim() === '') continue;
    const colon = piece.indexOf(':');
    const property = (colon === -1 ? piece : piece.slice(0, colon)).trim().toLowerCase();
    const value = colon === -1 ? '' : piece.slice(colon + 1).trim().toLowerCase().replace(/[ \t\n\f\r]+/g, ' ');
    if ((property !== 'size' && property !== 'margin') || said.has(property)) return plain;
    said.set(property, value);
  }
  const size = said.get('size');
  if (size !== undefined && size !== 'a4' && size !== 'a4 portrait' && size !== 'a4 landscape') return plain;
  let marginCm = plain.marginCm;
  const margin = said.get('margin');
  if (margin !== undefined) {
    const found = /^([0-9]{1,4}(?:\.[0-9]{1,4})?)cm$/.exec(margin);
    const number = found === null ? Number.NaN : Number(found[1]);
    if (!(number >= 1 && number <= 5)) return plain;
    marginCm = number;
  }
  return { landscape: size === 'a4 landscape', marginCm };
}

/** The names of the pictures of the tool's own that a layout names: of every <img data-picture="NAME"> of its HTML, inside a <template> too, each name once. The HTML is read into a document that is shown nowhere. */
function picturesNamed(html: string): string[] {
  const names = new Set<string>();
  const look = (root: ParentNode): void => {
    for (const image of Array.from(root.querySelectorAll('img[data-picture]'))) names.add(image.getAttribute('data-picture') ?? '');
    for (const template of Array.from(root.querySelectorAll('template'))) look(template.content);
  };
  look(new DOMParser().parseFromString(html, 'text/html'));
  names.delete('');
  return [...names];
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
 * The sentence for a request of the wallet's box for one document that
 * the masterpod refused, that got no answer, or that was not sent
 * because the anoPod encryption key is not in the wallet's memory
 * (`res` null). `asked` says which request it was: the read of the
 * document, the download of its Word file, or its delete. A document
 * that is no longer there, and a tool that is no longer in the pod, say
 * so. A read that did not come says that the document could not be
 * loaded. A download says that the photos are too large for one Word
 * file when the masterpod says so, and for a Word file that could not
 * be made at that moment its own sentence: the masterpod has no address
 * for its AI server, that server is busy or gave nothing usable, a read
 * from a bucket failed, or no answer came. Every other refusal says
 * that this did not work.
 */
export function documentRefused(res: ApiResponse<unknown> | null, words: Words, asked: 'read' | 'download' | 'delete'): string {
  if (res === null) return words.common.noKeyInRamSentence;
  const reason = errorOf(res);
  if (res.status === 404 && reason === 'document not found') return words.anotools.documentGone;
  if (res.status === 404 && reason === 'tool not found') return words.anotools.notYours;
  if (asked === 'download' && res.status === 409 && reason === 'photos too large') return words.anotools.photosLarge;
  // A request in a wrong shape, a pod that may not ask, a key that does not open, and a tool's photos that are switched off.
  if (res.status === 400 || res.status === 403 || res.status === 409 || (res.status === 503 && reason === 'photos are off')) return words.anotools.failed;
  return asked === 'read' ? words.anotools.documentFailed : asked === 'download' ? words.anotools.wordFailed : words.anotools.failed;
}

/** True for the answer of a request of the box for one document that says the document is no longer there. */
export function documentIsGone(res: ApiResponse<unknown> | null): boolean {
  return res !== null && res.status === 404 && errorOf(res) === 'document not found';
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
 * many lines came, and none of its words; the download of a document's
 * Word file and the saves of typed words are not in the log.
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
  /** The pictures of the tool's own, by their names: the small picture as an address of the browser's own, or null while it is not there, and the head of the 720-pixel size, from which the key of that size is worked out at a download. */
  private readonly toolPictures = new Map<string, { small: string | null; head: Uint8Array | null }>();
  /** The page holds the tool's pictures as the masterpod has them: false until a read of them came, and from the save of a picture until the read behind it came. */
  private picturesRead = false;
  /** For each element that the wallet put right into a list of documents for a document: that document's row. */
  private readonly paperOf = new WeakMap<Element, PaperRow>();
  /** The forms whose typed words the wallet saves, by their names, and the lists, by theirs. */
  private readonly typedForms = new Map<string, TypedPlace>();
  private readonly typedLists = new Map<string, TypedPlace>();
  /** The document that a press of "Make a document" made: its box opens when that press's work has ended. */
  private made: string | null = null;
  /** The wallet's box for one document is open: a tap on a document's row does nothing. */
  private boxOpen = false;
  /** A press of this tool is under way: another tap on a button does nothing. A tap on a small picture opens its box all the same. */
  private busy = false;
  /** The page of the tool was left: an answer that comes now changes nothing. */
  private closed = false;
  /** Ends the wait of `open` for the frame's own page, which never loads once the frame is taken away. */
  private left: (() => void) | null = null;

  /** `layouts` holds the names of the tool's layouts, as they came with the tool. */
  constructor(
    private readonly place: HTMLElement,
    private readonly tool: AnoTool,
    private readonly owner: ToolOwner,
    private readonly layouts: string[] = [],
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

  /** Puts the frame into its place, builds the tool's page in it, puts the tool's typed words back into its boxes, and fills each list once. It resolves when the lists are filled, or when the page of the tool was left meanwhile. */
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
    // The typed words go back into the boxes before the lists are filled, and no button works until both are done.
    await this.work(async () => {
      await this.typedBack();
      return this.closed ? null : this.fillFirst();
    });
  }

  /** Takes the frame away, and hands the address of every picture that was opened back to the browser. Typed words that are not sent yet are sent once more, and no answer is waited for. An answer that is still on its way changes nothing afterwards. */
  close(): void {
    if (!this.closed) this.typedLeave();
    this.closed = true;
    this.left?.();
    this.watcher?.disconnect();
    this.frame.remove();
    for (const address of [...this.small.values(), ...this.medium.values()]) URL.revokeObjectURL(address);
    for (const picture of this.toolPictures.values()) if (picture.small !== null) URL.revokeObjectURL(picture.small);
    this.small.clear();
    this.medium.clear();
    this.toolPictures.clear();
  }

  // --- the page ----------------------------------------------------------------

  /** Builds the tool's page in the frame's own, empty page: steps 2 to 4 of this file's head, the four listeners, the lists, the lists of layouts, the forms and lists whose typed words are saved, the text boxes' letters and the frame's height. */
  private build(page: Document): void {
    const read = new DOMParser().parseFromString(this.tool.html, 'text/html');
    takeOut(read);
    for (const css of [OWN_CSS, this.tool.css]) {
      const style = page.createElement('style');
      style.textContent = css;
      page.head.append(style);
    }
    // The wallet's four listeners, on the frame's page before anything of the tool is in it: every tap on a button, a form that would be sent somewhere when a member presses Enter in a box, and, for the typed words, typing in a box and a change of a choice or of a tick.
    page.addEventListener('click', (event) => this.tapped(event));
    page.addEventListener('submit', (event) => event.preventDefault());
    page.addEventListener('input', (event) => this.typedEvent(event));
    page.addEventListener('change', (event) => this.typedEvent(event));
    for (const node of Array.from(read.body.childNodes)) page.body.append(page.importNode(node, true));

    for (const element of Array.from(page.querySelectorAll('[data-list]'))) {
      const name = element.getAttribute('data-list') ?? '';
      const template = Array.from(element.children).find((child) => child.localName === 'template' && 'content' in child) as HTMLTemplateElement | undefined;
      if (name === '' || template === undefined || this.lists.has(name)) continue;
      // A list that a button of list_documents names is a list of documents. Any other list is one of entries, and the member's ticks are kept for it when its template holds a tick box.
      const documents = this.tool.buttons.find((one) => one.skill === 'list_documents' && one.list === name)?.name ?? null;
      const ticks = documents === null && template.content.querySelector('input[data-tick]') !== null;
      this.lists.set(name, { name, element, template, rows: [], last: null, next: null, search: null, more: null, documents, papers: [], ticked: ticks ? new Set() : null });
      if (ticks) this.typedLists.set(name, this.typedPlace('list', name));
    }
    // The forms whose typed words are saved: each form outside every list's row that a button names, other than one that only buttons of find_entries name. Of two forms of one name the first is the form (formOf).
    for (const form of Array.from(page.querySelectorAll('form[data-form]'))) {
      const name = this.own?.attribute(form, 'data-form') ?? '';
      if (name === '' || this.typedForms.has(name) || !this.tool.buttons.some((one) => one.form === name && one.skill !== 'find_entries')) continue;
      this.typedForms.set(name, this.typedPlace('form', name));
    }
    this.fillLayouts(this.layouts);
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

  /** A tap anywhere in the frame's page: on one of the wallet's own "Show more" buttons, on a button of the tool's, on the small picture of an entry's photo, on the row of a document, or on something else, which is the browser's own matter. */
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
    if (row !== null && row.photo) {
      event.preventDefault();
      this.owner.showPhoto(this.mediumOf(row.entryId));
      return;
    }
    // A tap anywhere on a document's row opens the wallet's box for that document. While a press is under way it does nothing, as a tap on a button.
    const paper = this.paperAround(target);
    if (paper === null || this.busy) return;
    event.preventDefault();
    void this.openDocument(paper.documentId);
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
    await this.work(() => {
      switch (row.skill) {
        case 'save_entry':
          return this.save(row);
        case 'find_entries':
          return this.find(row);
        case 'change_entries':
          return this.change(row, button);
        case 'make_keeper':
          return this.keep(row, button);
        case 'make_document':
          return this.makeDocument(row);
        case 'list_documents':
          return this.listDocuments(row);
        case 'make_layout':
          return this.makeLayout(row);
        case 'save_picture':
          return this.savePicture(row);
        default:
          return this.ask(row, button);
      }
    });
    // The box of a document that this press made opens once the press's work has ended.
    const made = this.made;
    this.made = null;
    if (made !== null) void this.openDocument(made);
  }

  /** "Show more" under a list: the next entries of the find that filled it, put under the ones that stand there. Under a list that a search by a sentence filled, it sends back what the last answer handed out, and the masterpod looks through the next entries. */
  private async showMore(list: ToolList): Promise<void> {
    const { last, next, search } = list;
    if (list.documents !== null) {
      // Under a list of documents: the next 30 documents.
      if (this.busy || next === null) return;
      await this.work(async () => {
        const res = await this.fillDocuments(list, next);
        return res !== null && res.ok ? null : this.refused(res);
      });
      return;
    }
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

  // --- the six anoSkills of entries, of a keeper and of a question -----------------------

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
   *
   * A row whose keeps_form is true leaves its form as it is after the
   * save; any other empties it. The masterpod deletes the typed words of
   * an emptied form in the save's own transaction, so no save of that
   * form's typed words is under way while the press goes out, and none
   * goes out during it (typedHold, typedRelease). When the masterpod
   * answers that it had the entry already, it deleted nothing at this
   * arrival, and the wallet sends nothing for the emptied form itself.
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
    const typed = this.typedOf(row.form, null);
    await this.typedHold(typed);
    const after: { typed: TypedAfter } = { typed: 'stands' };
    try {
      if (this.closed) return null;
      return await this.saveHeld(row, form, own, values, file, after);
    } finally {
      this.typedRelease(typed, after.typed);
    }
  }

  /** The rest of a save, while the typed words of its form are held: the photo is made ready, the press is sent, and after the masterpod's yes the form is emptied, unless its row keeps it, and the lists are filled again. `after.typed` is set to what the press did with the form's typed words. */
  private async saveHeld(row: AnoToolButton, form: HTMLFormElement, own: OwnAnswers, values: Record<string, AnoToolValue>, file: File | null, after: { typed: TypedAfter }): Promise<ToolLine | null> {
    const words = this.owner.words();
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
    // With a 201 the masterpod deleted the form's typed words in the save's own transaction. A 200 is its answer for an entry that an earlier arrival of this press saved: it deleted nothing this time.
    if (res !== null && res.ok && row.keeps_form !== true) after.typed = res.status === 201 ? 'deleted' : 'emptied';
    if (this.closed) return null;
    if (res === null) return this.refused(res);
    if (!res.ok) {
      if (res.status === 0 || res.status >= 500) this.unanswered.set(tried, entryId);
      else this.unanswered.delete(tried);
      return this.refused(res);
    }
    this.unanswered.delete(tried);
    if (made !== null && !this.small.has(entryId)) this.small.set(entryId, URL.createObjectURL(made.small));
    if (row.keeps_form !== true) {
      own.reset(form);
      this.typedEmptied(this.typedOf(row.form, null));
    }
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
      // A deleted entry is ticked in no list any more, and a press that worked on a list's ticked entries takes the ticks of that list off.
      for (const one of this.lists.values()) this.untick(one, own === null && one === list ? null : entryIds);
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
    // A press that worked on a list's ticked entries takes the ticks of that list off, as a list that was filled again had none before the member's ticks were kept.
    if (own === null && list !== undefined) this.untick(list, null);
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
   * name, such as ticked check boxes, are joined with a comma. The list
   * of layouts, which a form of a button that makes a document can hold,
   * is left out: it is no box of a question. The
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
    const own = this.own;
    if (form === null || own === null) return this.failed(words.anotools.failed);
    const around = this.rowAround(button);
    const fills = row.fills.length > 0;
    const values: Record<string, string> = {};
    // The list of layouts is no box of a question: a button that asks a model can share its form with the button that makes a document, and the name of the picked layout is no text for a model.
    for (const [name, texts] of givenOf(own.all(form, BOXES).filter((box) => !own.matches(box, 'select[data-layouts]')))) values[name] = texts.join(', ');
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
    // What the answer put into the boxes stands there as the member's own typing does: it is saved with the form's typed words.
    if (given) this.typedTouch(this.typedForms.get(row.form ?? ''));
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

  /** The sentence for a question, or for a press of "Make a layout", that the masterpod refused or that got no answer: a model that is switched off, a question that is too long, a picture that the masterpod could not read as one, and the day's questions, with the limit and with the phone's own time of the moment at which the masterpod's day ends. A new layout counts as a question to the large model. Everything else as every press (refused). */
  private questionRefused(res: ApiResponse<unknown>, row: AnoToolButton): ToolLine {
    const words = this.owner.words();
    const reason = errorOf(res);
    if (res.status === 503 && (reason === 'small model is off' || reason === 'large model is off')) return this.failed(words.anotools.modelOff);
    if (res.status === 400 && reason === 'question too long') return this.failed(words.anotools.questionTooLong);
    if (res.status === 400 && reason === 'invalid picture') return this.failed(words.camera.unreadable);
    if (res.status === 429 && reason === 'too many questions today') {
      const { nextAt, perDay } = res.body as { nextAt?: unknown; perDay?: unknown };
      const limit = typeof perDay === 'number' ? perDay : row.skill === 'ask_small_model' ? SMALL_QUESTIONS_PER_DAY : LARGE_QUESTIONS_PER_DAY;
      // The masterpod's day is a day of UTC: when the refusal names no moment, it ends at the next midnight of UTC.
      const now = new Date();
      const named = typeof nextAt === 'string' ? new Date(nextAt) : new Date(Number.NaN);
      const end = Number.isNaN(named.getTime()) ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)) : named;
      return this.failed(words.anotools.questionsLimit(limit, end.toLocaleTimeString(this.owner.tag(), { hour: 'numeric', minute: '2-digit' })));
    }
    return this.refused(res);
  }

  // --- the four anoSkills of documents -----------------------------------------------------

  /**
   * "Make a document". The press carries an id that the wallet makes for
   * the document; the text of the boxes of the row's form, each under
   * its box's name, several boxes of one name joined with a comma; the
   * ticked entries of the row's list, in the list's order; and the name
   * that the member picked in the form's list of layouts, when the form
   * holds one. The list of layouts is no box. With no title the line
   * asks for one, and with more ticked entries than one press takes it
   * says so: nothing is sent then. The browser is not asked whether the
   * boxes are filled in as the page asks.
   *
   * After the masterpod's yes every list of documents of the page is
   * filled again, the form is emptied and the ticks of the row's list
   * are taken off, unless the row keeps its form, and the wallet's box
   * opens with the new document, once this press's work has ended.
   *
   * A press that got no answer, or an answer with a status from 500 on,
   * may have made the document all the same. So its id is kept, and the
   * same boxes, entries and layout go out with it again at the member's
   * next tap: the masterpod then answers that it has the document, and
   * none is made twice. A press is not sent again by itself.
   *
   * The masterpod deletes the typed words of an emptied form and of its
   * list in the press's own transaction, so no save of their typed words
   * is under way while the press goes out, and none goes out during it
   * (typedHold, typedRelease). When the masterpod answers that it had
   * the document already, it deleted nothing at this arrival, and the
   * wallet sends nothing for the emptied form and for the list itself.
   */
  private async makeDocument(row: AnoToolButton): Promise<ToolLine | null> {
    const words = this.owner.words().anotools;
    const form = this.formOf(row.form);
    const own = this.own;
    if (form === null || own === null) return this.failed(words.failed);
    const boxes: Record<string, string> = {};
    for (const [name, texts] of givenOf(own.all(form, BOXES).filter((box) => !own.matches(box, 'select[data-layouts]')))) boxes[name] = texts.join(', ');
    if (!Object.hasOwn(boxes, 'title')) return this.failed(words.titleFirst);
    const list = row.list === null ? undefined : this.lists.get(row.list);
    const entryIds = list === undefined ? [] : this.ticked(list);
    if (entryIds.length > PRESS_ENTRIES_MAX) return this.failed(words.tooManyTicked(grouped(entryIds.length), grouped(PRESS_ENTRIES_MAX)));
    const picked = (own.all(form, 'select[data-layouts]')[0] as HTMLSelectElement | undefined)?.value ?? '';
    const taken: Record<string, unknown> = picked === '' ? { boxes, entryIds } : { boxes, entryIds, layout: picked };
    const tried = `${row.name}\n${JSON.stringify(taken)}`;
    const documentId = this.unanswered.get(tried) ?? this.owner.newDocumentId();
    const typed = this.typedOf(row.form, row.list);
    await this.typedHold(typed);
    let after: TypedAfter = 'stands';
    try {
      if (this.closed) return null;
      const res = await this.send(row.name, { documentId, ...taken });
      // With a 201 the masterpod deleted the typed words of the form and of the list in the press's own transaction. A 200 is its answer for a document that an earlier arrival of this press made: it deleted nothing this time.
      if (res !== null && res.ok && row.keeps_form !== true) after = res.status === 201 ? 'deleted' : 'emptied';
      if (this.closed) return null;
      if (res === null) return this.refused(res);
      if (!res.ok) {
        if (res.status === 0 || res.status >= 500) this.unanswered.set(tried, documentId);
        else this.unanswered.delete(tried);
        return await this.documentNotMade(res);
      }
      this.unanswered.delete(tried);
      if (row.keeps_form !== true) {
        own.reset(form);
        if (list !== undefined) this.untick(list, null);
        this.typedEmptied(typed);
      }
      await this.fillAllDocuments();
      this.made = documentId;
      return { kind: 'done', text: words.documentMade };
    } finally {
      this.typedRelease(typed, after);
    }
  }

  /** The sentence for a press of "Make a document" that the masterpod refused: a title that is too long (the wallet asks for a title itself, so a refused title is a long one), a text that is too long for one document, a tool that holds its documents, and a layout that the tool no longer has, after which the tool's layouts are read again and stand in the page's lists of layouts as they are now. When an entry is no longer there, the lists are read again. Everything else as every press (refused). */
  private async documentNotMade(res: ApiResponse<unknown>): Promise<ToolLine> {
    const words = this.owner.words().anotools;
    const reason = errorOf(res);
    if (res.status === 400 && reason === 'invalid title') return this.failed(words.titleLong);
    if (res.status === 400 && reason === 'document too long') return this.failed(words.textLong);
    if (res.status === 409 && reason === 'too many documents') return this.failed(words.documentsFull(TOOL_DOCUMENTS_MAX));
    if (res.status === 404 && reason === 'layout not found') {
      let names: string[] | null = null;
      try {
        names = await this.owner.layoutNames();
      } catch {
        names = null;
      }
      if (names !== null && !this.closed) this.fillLayouts(names);
      return this.failed(words.layoutGone);
    }
    if (res.status === 404 && reason === 'entry not found') await this.fillAgain();
    return this.refused(res);
  }

  /** "List the documents": the list of documents that the button's row names is filled again, from its newest document on. */
  private async listDocuments(row: AnoToolButton): Promise<ToolLine | null> {
    const list = row.list === null ? undefined : this.lists.get(row.list);
    if (list === undefined || list.documents === null) return null;
    const res = await this.fillDocuments(list, 0);
    return res !== null && res.ok ? null : this.refused(res);
  }

  /**
   * One press of list_documents for a list of documents, and its answer
   * written into the page: for each document what stands in the list's
   * template, once more, with the document's title in the places that
   * carry data-title and the day on which it was made in the places that
   * carry data-day, each as text. With `offset` 0 the rows that stood in
   * the list are taken out first; with any other the new rows go under
   * them. The wallet's own "Show more" stands under the list while
   * documents are left.
   */
  private async fillDocuments(list: ToolList, offset: number): Promise<ApiResponse<unknown> | null> {
    if (list.documents === null) return null;
    const res = await this.send(list.documents, { offset });
    if (res === null || !res.ok || this.closed || this.page === null) return res;
    const found = res.body as AnoToolDocuments | null;
    if (offset === 0) {
      for (const paper of list.papers) for (const node of paper.nodes) node.remove();
      list.papers = [];
    }
    const tag = this.owner.tag();
    const held = new Set(list.papers.map((paper) => paper.documentId));
    for (const one of Array.isArray(found?.documents) ? found.documents : []) {
      if (typeof one?.documentId !== 'string' || held.has(one.documentId)) continue;
      const copy = list.template.content.cloneNode(true) as DocumentFragment;
      for (const place of Array.from(copy.querySelectorAll('[data-title]'))) place.textContent = typeof one.title === 'string' ? one.title : '';
      for (const place of Array.from(copy.querySelectorAll('[data-day]'))) place.textContent = savedDayShown(one.savedAt, tag);
      const paper: PaperRow = { documentId: one.documentId, nodes: Array.from(copy.childNodes) };
      for (const node of paper.nodes) {
        if (isElement(node)) this.paperOf.set(node, paper);
      }
      this.showToolPictures(copy);
      list.element.append(copy);
      list.papers.push(paper);
    }
    list.next = found?.more === true ? offset + PAGE_DOCUMENTS : null;
    this.placeMore(this.page, list);
    return res;
  }

  /** Every list of documents of the page, filled again from its newest document on: after a document was made or deleted. A fill that fails leaves its list as it stood. */
  private async fillAllDocuments(): Promise<void> {
    for (const list of this.lists.values()) {
      if (list.documents === null || this.closed) continue;
      try {
        await this.fillDocuments(list, 0);
      } catch {
        // The list stays as it stood.
      }
    }
  }

  /** The row of a list of documents that `element` stands in, or is; null for an element outside every such row. */
  private paperAround(element: Element): PaperRow | null {
    const own = this.own;
    if (own === null) return null;
    for (let at: Element | null = element; at !== null; at = own.parent(at)) {
      const paper = this.paperOf.get(at);
      if (paper !== undefined) return paper;
    }
    return null;
  }

  /**
   * "Make a layout": the masterpod has the large AI model write a
   * layout from a description, and keeps it in the tool under a name.
   * The press carries the boxes description and name of the row's form,
   * and the names of the boxes and of the lists of the tool's buttons
   * that make documents, read from the page (documentNames). With no
   * description, or with no name, the line asks for it, and nothing is
   * sent. The answer is read line by line, as a question's is; it has
   * no line of text, and the bar moves until its last line. After that
   * line the line says that the layout is made, with what the model
   * wrote about a thing that it left out under it, as text; the name
   * under which the masterpod kept the layout is put into every list of
   * layouts of the page; and the form is emptied. A press is sent once.
   */
  private async makeLayout(row: AnoToolButton): Promise<ToolLine | null> {
    const words = this.owner.words().anotools;
    const form = this.formOf(row.form);
    const own = this.own;
    if (form === null || own === null) return this.failed(words.failed);
    const given = givenOf(own.all(form, BOXES));
    const description = given.get('description')?.[0] ?? '';
    const name = given.get('name')?.[0] ?? '';
    if (description === '') return this.failed(words.describeFirst);
    if (name === '') return this.failed(words.nameFirst);
    let last: { name: string; note: string } | { error: string } | null = null;
    this.owner.line({ kind: 'working' });
    const res = await this.owner.ask(row.name, { values: { description, name }, names: this.documentNames() }, (line) => {
      if (typeof line !== 'object' || line === null) return;
      const piece = line as { done?: unknown; name?: unknown; note?: unknown; error?: unknown };
      if (piece.done === true) last = { name: typeof piece.name === 'string' && piece.name !== '' ? piece.name : name, note: typeof piece.note === 'string' ? piece.note : '' };
      else if (typeof piece.error === 'string') last = { error: piece.error };
    });
    if (this.closed) return null;
    if (!res.ok) {
      const reason = errorOf(res);
      // The masterpod refuses the two texts together: with a description that is longer than it takes, that is the reason.
      if (res.status === 400 && reason === 'invalid values' && Array.from(description).length > DESCRIPTION_MAX_CHARS) return this.failed(words.descriptionLong);
      if (res.status === 409 && reason === 'too many layouts') return this.failed(words.layoutsFull(TOOL_LAYOUTS_MAX));
      return this.questionRefused(res, row);
    }
    const ended = last as { name: string; note: string } | { error: string } | null;
    // A stream that broke off with no last line is an answer that was cut off.
    if (ended === null) return this.failed(words.answerCut);
    if ('error' in ended) return this.failed(ended.error === 'layout not made' ? words.layoutFailed : ended.error === 'answer cut off' ? words.answerCut : words.failed);
    this.addLayout(ended.name);
    own.reset(form);
    // The emptied form is sent as its typed words: the masterpod deletes the row that held the description.
    this.typedTouch(this.typedForms.get(row.form ?? ''));
    const note = ended.note.trim();
    return note === '' ? { kind: 'done', text: words.layoutMade } : { kind: 'done', text: words.layoutMade, note };
  }

  /** The names that a press of "Make a layout" tells the masterpod, as the page has them: the names of the boxes of the forms of the tool's buttons that make documents, without the list of layouts, and the names of those buttons' lists, each name once. A layout names its parts by them. */
  private documentNames(): { boxes: string[]; lists: string[] } {
    const own = this.own;
    const boxes = new Set<string>();
    const lists = new Set<string>();
    for (const row of this.tool.buttons) {
      if (row.skill !== 'make_document') continue;
      if (row.list !== null && this.lists.has(row.list)) lists.add(row.list);
      const form = this.formOf(row.form);
      if (form === null || own === null) continue;
      for (const box of own.all(form, BOXES)) {
        const name = box.getAttribute('name') ?? '';
        if (name !== '' && isBox(box) && !own.matches(box, 'select[data-layouts]')) boxes.add(name);
      }
    }
    return { boxes: [...boxes], lists: [...lists] };
  }

  /** Fills every list of layouts of the page with these names, each as an option; the name that was picked stays picked when it is still among them. */
  private fillLayouts(names: string[]): void {
    if (this.page === null) return;
    for (const one of Array.from(this.page.querySelectorAll('select[data-layouts]'))) {
      const select = one as HTMLSelectElement;
      const picked = select.value;
      select.replaceChildren(...names.map((name) => this.layoutOption(name)));
      if (names.includes(picked)) select.value = picked;
    }
  }

  /** Puts the name of a new layout into every list of layouts of the page that does not hold it, behind the names that stand there. */
  private addLayout(name: string): void {
    if (this.page === null) return;
    for (const one of Array.from(this.page.querySelectorAll('select[data-layouts]'))) {
      const select = one as HTMLSelectElement;
      if (!Array.from(select.options).some((option) => option.value === name)) select.append(this.layoutOption(name));
    }
  }

  /** One name of a layout as an option of a list of layouts: the name is the option's value and its words, as text. */
  private layoutOption(name: string): HTMLOptionElement {
    const option = (this.page as Document).createElement('option');
    option.value = name;
    option.textContent = name;
    return option;
  }

  /**
   * "Save a picture": the photo of the form's photo box becomes a
   * picture of the tool's own, under the name that the button's row
   * gives it. With no photo picked the line says so, and a file that the
   * browser cannot draw is not sent. The picture is drawn anew as the
   * small picture and as the picture of 720 pixels, and the press
   * carries those two and no tool's key. After the masterpod's yes the
   * small picture that was drawn shows wherever the page names the
   * picture, the form is emptied and sent as its typed words, and the
   * tool's pictures are asked for again: that answer brings the head of
   * the new picture's 720-pixel size, which a download of a document
   * needs. A press is sent once: a second arrival would save the picture
   * a second time.
   */
  private async savePicture(row: AnoToolButton): Promise<ToolLine | null> {
    const words = this.owner.words();
    const form = this.formOf(row.form);
    const own = this.own;
    if (form === null || own === null) return this.failed(words.anotools.failed);
    const file = photoIn(form);
    if (file === null) return this.failed(words.anotools.pickPhoto);
    // Drawing a photo takes a moment on a phone: the bar moves from here on.
    this.owner.line({ kind: 'working' });
    let made: { thumbnail: string; medium: string; small: Blob } | null;
    try {
      made = await this.owner.ownPicture(file);
    } catch {
      made = null;
    }
    if (this.closed) return null;
    if (made === null) return this.failed(words.camera.unreadable);
    const res = await this.owner.savePicture(row.name, { thumbnail: made.thumbnail, medium: made.medium });
    if (this.closed) return null;
    if (!res.ok) return res.status === 409 && errorOf(res) === 'too many pictures' ? this.failed(words.anotools.picturesFull(TOOL_PICTURES_MAX)) : this.refused(res);
    // The masterpod has a picture now whose head this page does not hold.
    this.picturesRead = false;
    const answered = (res.body as { name?: unknown } | null)?.name;
    const name = typeof answered === 'string' && answered !== '' ? answered : row.picture;
    if (name !== null) {
      // The small picture as it was drawn stands under the picture's name until the masterpod's own comes; the head of the picture before is of no use any more.
      const before = this.toolPictures.get(name)?.small ?? null;
      this.toolPictures.set(name, { small: URL.createObjectURL(made.small), head: null });
      this.showToolPictures(this.page);
      if (before !== null) URL.revokeObjectURL(before);
    }
    own.reset(form);
    // The emptied form is sent as its typed words: the masterpod deletes the row that held what stood beside the photo.
    this.typedTouch(this.typedForms.get(row.form ?? ''));
    // A read that fails now says nothing: the line says what the press did, and the pictures are asked for again before a document that names one is shown or downloaded.
    await this.readPictures();
    if (this.closed) return null;
    return { kind: 'done', text: words.anotools.pictureSaved };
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
   * that list, with that button's filter form as the page has it, and
   * for a list of documents the first button of list_documents whose
   * row names it. A list that no row names stays empty. When a row of
   * the tool saves a picture of the tool's own, the tool's pictures are
   * asked for too. The line shows the sentence of a fill that failed,
   * and nothing when all are filled.
   */
  private async fillFirst(): Promise<ToolLine | null> {
    let line: ToolLine | null = null;
    // The pictures of the tool's own are asked for beside the lists, when a row of the tool saves one.
    const pictures = this.tool.buttons.some((one) => one.skill === 'save_picture') ? this.readPictures() : null;
    for (const list of this.lists.values()) {
      if (list.documents !== null) {
        const res = await this.fillDocuments(list, 0);
        if (this.closed) return null;
        if (res === null || !res.ok) line = this.refused(res);
        if (res === null) break;
        continue;
      }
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
    const lost = pictures === null ? null : await pictures;
    if (this.closed) return null;
    return line ?? lost;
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
   * changed entries, whose tick boxes follow the ticks that are held for
   * the list, as in a list that is filled again. Nothing is asked of the
   * masterpod for it. The place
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
          // In a list that is filled again a changed entry's row is a new one, which is ticked when the member's tick of that entry is still held: here the row's tick boxes are set the same way.
          for (const tick of this.within(node, 'input[data-tick]')) (tick as HTMLInputElement).checked = list.ticked?.has(row.entryId) === true;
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

  /** One entry as a row of a list: what stands in the list's template, once more, with the entry's values written into its places, each as text, with the entry's small picture in its places for a photo when this file holds it, with the tool's own pictures in their places, and with its tick boxes ticked when the member has ticked the entry in this list. */
  private addRow(list: ToolList, entry: AnoToolEntry): void {
    const tag = this.owner.tag();
    const copy = list.template.content.cloneNode(true) as DocumentFragment;
    for (const place of Array.from(copy.querySelectorAll('[data-field]'))) place.textContent = this.shown(place.getAttribute('data-field') ?? '', entry.values, tag);
    for (const place of Array.from(copy.querySelectorAll('[data-day]'))) place.textContent = savedDayShown(entry.savedAt, tag);
    const row: ToolRow = { list, entryId: entry.entryId, photo: entry.photo === true, values: entry.values, nodes: Array.from(copy.childNodes) };
    for (const node of row.nodes) {
      if (isElement(node)) this.rowOf.set(node, row);
    }
    // An entry that the member has ticked in this list is ticked again in its new row.
    if (list.ticked?.has(row.entryId) === true) {
      for (const tick of Array.from(copy.querySelectorAll('input[data-tick]'))) (tick as HTMLInputElement).checked = true;
    }
    this.showToolPictures(copy);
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
    return valueShown(this.tool.fields, name, values, tag);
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

  /** Takes the member's ticks off a list: every tick (`entryIds` null), or the ticks of these entries. The tick boxes of the rows that stand in the list follow, and the list's ticks are sent anew as its typed words. */
  private untick(list: ToolList, entryIds: string[] | null): void {
    const ticked = list.ticked;
    if (ticked === null || ticked.size === 0) return;
    const before = ticked.size;
    if (entryIds === null) ticked.clear();
    else for (const id of entryIds) ticked.delete(id);
    if (ticked.size === before) return;
    for (const row of list.rows) {
      if (ticked.has(row.entryId)) continue;
      for (const node of row.nodes) {
        if (isElement(node)) for (const tick of this.within(node, 'input[data-tick]')) (tick as HTMLInputElement).checked = false;
      }
    }
    this.typedTouch(this.typedLists.get(list.name));
  }

  // --- the pictures of the tool's own -----------------------------------------------------

  /**
   * Asks for the pictures of the tool's own, holds each under its name,
   * and shows each small picture wherever the page names it. A picture
   * whose small size did not come or did not open keeps the small
   * picture that stood under its name, which is the one that was drawn
   * for an upload. Returns the sentence of a request that failed, or
   * null.
   */
  private async readPictures(): Promise<ToolLine | null> {
    let got: { res: ApiResponse<unknown>; pictures: OwnPicture[] | null };
    try {
      got = await this.owner.ownPictures();
    } catch {
      return this.failed(this.owner.words().anotools.failed);
    }
    if (this.closed) {
      // The page was left meanwhile: the opened pictures go back to the browser.
      for (const one of got.pictures ?? []) if (one.small !== null) URL.revokeObjectURL(one.small);
      return null;
    }
    if (got.pictures === null) return this.refused(got.res);
    const replaced: string[] = [];
    for (const one of got.pictures) {
      const held = this.toolPictures.get(one.name);
      if (one.small !== null && held !== undefined && held.small !== null) replaced.push(held.small);
      this.toolPictures.set(one.name, { small: one.small ?? held?.small ?? null, head: one.head });
    }
    this.picturesRead = true;
    this.showToolPictures(this.page);
    for (const address of replaced) URL.revokeObjectURL(address);
    return null;
  }

  /** Puts the small picture of each picture of the tool's own into its places under `root`: every <img data-picture="NAME">. A place whose picture the tool does not have shows nothing. */
  private showToolPictures(root: ParentNode | null): void {
    if (root === null) return;
    for (const image of Array.from(root.querySelectorAll('img[data-picture]'))) {
      const small = this.toolPictures.get(image.getAttribute('data-picture') ?? '')?.small ?? null;
      if (small === null) image.removeAttribute('src');
      else (image as HTMLImageElement).src = small;
    }
  }

  // --- typed words ----------------------------------------------------------------------

  /** One form or list whose typed words are saved, as it stands when the tool opens: the masterpod holds nothing for it, and nothing is unsent. */
  private typedPlace(kind: 'form' | 'list', name: string): TypedPlace {
    return { kind, name, sent: null, since: null, timer: null, next: undefined, sending: false, idle: Promise.resolve(), held: false, left: null };
  }

  /** The typed words of a button's form and, for a button that makes documents, of its list: the ones that are saved. */
  private typedOf(form: string | null, list: string | null): TypedPlace[] {
    return [form === null ? undefined : this.typedForms.get(form), list === null ? undefined : this.typedLists.get(list)].filter((place): place is TypedPlace => place !== undefined);
  }

  /** What a form's boxes give at this moment, or which entries of a list are ticked, as the text that is saved; null for nothing. */
  private typedText(place: TypedPlace): string | null {
    if (place.kind === 'list') {
      const ticked = this.lists.get(place.name)?.ticked ?? null;
      return ticked === null ? null : typedList(ticked);
    }
    const form = this.formOf(place.name);
    return form === null || this.own === null ? null : typedForm(givenOf(this.own.all(form, BOXES)));
  }

  /**
   * Typing in a box of the tool's page, or a change of a choice or of a
   * tick: the form around the box, or the list of the row whose tick box
   * it is, has typed words that are not sent yet. For a tick box the
   * list's held ticks follow the row first.
   */
  private typedEvent(event: Event): void {
    const target = event.target;
    const own = this.own;
    if (!isElement(target) || own === null || this.closed) return;
    if (own.matches(target, 'input[data-tick]')) {
      const row = this.rowAround(target);
      const ticked = row?.list.ticked ?? null;
      if (row === null || ticked === null) return;
      const isTicked = (box: Element) => (box as HTMLInputElement).type === 'checkbox' && (box as HTMLInputElement).checked;
      if (row.nodes.some((node) => isElement(node) && this.within(node, 'input[data-tick]').some(isTicked))) ticked.add(row.entryId);
      else ticked.delete(row.entryId);
      this.typedTouch(this.typedLists.get(row.list.name));
      return;
    }
    const form = target.closest('form[data-form]');
    const name = form === null ? null : own.attribute(form, 'data-form');
    if (name !== null && this.formOf(name) === form) this.typedTouch(this.typedForms.get(name));
  }

  /** A form or a list has typed words that are not sent: it is sent TYPED_WAIT_MS after this change, and at the latest TYPED_LONGEST_MS after the first change that is not sent. */
  private typedTouch(place: TypedPlace | undefined): void {
    if (place === undefined || this.closed) return;
    place.since ??= Date.now();
    if (place.timer !== null) clearTimeout(place.timer);
    const wait = Math.max(0, Math.min(TYPED_WAIT_MS, place.since + TYPED_LONGEST_MS - Date.now()));
    place.timer = setTimeout(() => {
      place.timer = null;
      // While a press of this form's work is under way nothing is sent: typedRelease looks again when the press has ended.
      if (this.closed || place.held || place.since === null) return;
      place.since = null;
      this.typedSend(place, this.typedText(place));
    }, wait);
  }

  /**
   * Sends the typed words of a form or a list, one save after the
   * other: while a save is under way the newest text waits behind it,
   * and an older one that waited is dropped. A text that is what the
   * masterpod holds already is not sent. A save that the masterpod did
   * not take, or that got no answer, says nothing: the words stay
   * unsent, and the next change sends them again, as the leaving of the
   * tool's page does.
   */
  private typedSend(place: TypedPlace, text: string | null): void {
    place.next = { text };
    if (place.sending) return;
    place.sending = true;
    place.idle = (async () => {
      while (place.next !== undefined) {
        const now = place.next.text;
        place.next = undefined;
        if (now === place.sent) continue;
        let res: ApiResponse<unknown> | null;
        try {
          res = await this.owner.saveTyped(place.kind, place.name, now);
        } catch {
          res = null;
        }
        if (res !== null && res.ok) place.sent = now;
        else if (!this.closed) place.since ??= Date.now();
      }
      place.sending = false;
    })();
  }

  /**
   * Before a press that has the masterpod save a form's work, or make a
   * document of it: nothing more is sent of the typed words of that
   * form and of that list until the press has ended, a text that waited
   * to be sent is dropped, and a save that is under way is waited for.
   * The masterpod deletes those typed words with such a press, and it
   * takes a press and a save in the order in which they arrive: a save
   * that arrived after the press would write the old words again.
   */
  private async typedHold(places: TypedPlace[]): Promise<void> {
    for (const place of places) {
      place.held = true;
      if (place.timer !== null) clearTimeout(place.timer);
      place.timer = null;
      place.next = undefined;
    }
    await Promise.all(places.map((place) => place.idle));
  }

  /**
   * The press emptied its form and took the ticks off its list: what
   * was unsent of them is no longer there. A change that comes from now
   * on is the member's typing into the emptied form, and typedRelease
   * sends it.
   */
  private typedEmptied(places: TypedPlace[]): void {
    for (const place of places) {
      if (place.timer !== null) clearTimeout(place.timer);
      place.timer = null;
      place.since = null;
    }
  }

  /**
   * After such a press.
   *
   * `deleted`: the masterpod said yes and deleted the typed words with
   * the press, and the form was emptied. The wallet takes them as sent,
   * so nothing is sent for them until the member types again; what the
   * member typed into the emptied form while the lists were still read
   * again is sent as after a change.
   *
   * `emptied`: the masterpod said yes to a press that it had taken at
   * an earlier arrival, so it deleted nothing this time, and the form
   * was emptied. The wallet sends nothing for the form, at once, so
   * that the masterpod deletes what it holds; or, when the member has
   * typed into the emptied form already, the form as after a change.
   *
   * `stands`: the form stands as it was, and what differs from what the
   * masterpod holds is sent as after a change.
   *
   * When the tool's page was left while the press was under way,
   * typedLeave left the form to the press: what it gave at the leaving
   * is sent now, once, or nothing for a form that the press emptied. A
   * form whose typed words the masterpod deleted with the press gets
   * nothing sent.
   */
  private typedRelease(places: TypedPlace[], after: TypedAfter): void {
    for (const place of places) {
      place.held = false;
      if (after === 'deleted') place.sent = null;
      if (this.closed) {
        if (after !== 'deleted') this.typedSend(place, after === 'emptied' ? null : place.left);
        continue;
      }
      if (after === 'emptied' && place.since === null) this.typedSend(place, null);
      else if (place.since !== null || (after === 'stands' && this.typedText(place) !== place.sent)) this.typedTouch(place);
    }
  }

  /** The tool's page is left: what is unsent of its typed words is sent once more, and no answer is waited for. A form or a list whose press is under way is left to that press, with what it gives at this moment (typedRelease). */
  private typedLeave(): void {
    for (const place of [...this.typedForms.values(), ...this.typedLists.values()]) {
      if (place.timer !== null) clearTimeout(place.timer);
      place.timer = null;
      if (place.held) {
        place.left = this.typedText(place);
        continue;
      }
      if (place.since === null) continue;
      place.since = null;
      this.typedSend(place, this.typedText(place));
    }
  }

  /**
   * Puts the tool's typed words back, when the tool opens and before
   * its lists are filled: the rows that came with the tool are opened,
   * the boxes of each saved form get what they held (typedPut), and the
   * saved ticks of each list are held, so that an entry's row is ticked
   * when it arrives (addRow). A row that did not open, and a row of a
   * form or a list that the page does not have, is left aside.
   */
  private async typedBack(): Promise<void> {
    let rows: OpenedTyped[];
    try {
      rows = await this.owner.typed();
    } catch {
      rows = [];
    }
    if (this.closed) return;
    for (const row of rows) {
      if (row.kind === 'form') {
        const place = this.typedForms.get(row.name);
        const form = this.formOf(row.name);
        const given = typedGiven(row.value);
        if (place === undefined || form === null || given === null) continue;
        this.typedPut(form, given);
        place.sent = typedForm(given);
      } else {
        const place = this.typedLists.get(row.name);
        const list = this.lists.get(row.name);
        if (place === undefined || list === undefined || list.ticked === null || !Array.isArray(row.value)) continue;
        list.ticked = new Set(row.value.filter((id): id is string => typeof id === 'string' && /^[0-9a-f]{64}$/.test(id)));
        place.sent = typedList(list.ticked);
      }
    }
  }

  /**
   * Puts the saved typed words of a form back into its boxes. A check
   * box and a radio input are ticked when their value is among the
   * texts that were saved under their name, and unticked otherwise; a
   * text box and a textarea get the next text of their name, and a
   * select picks the option of that value; each saved text goes to one
   * box. A box whose name has no text left is emptied or unticked, as
   * the member left it. The browser itself is asked for the form's
   * boxes (ownAnswers), and a text goes in as a box's value, never as
   * HTML.
   */
  private typedPut(form: HTMLFormElement, given: Map<string, string[]>): void {
    const own = this.own;
    if (own === null) return;
    const left = new Map([...given].map(([name, texts]): [string, string[]] => [name, [...texts]]));
    for (const box of own.all(form, BOXES)) {
      const name = box.getAttribute('name') ?? '';
      if (name === '' || !isBox(box)) continue;
      const texts = left.get(name) ?? [];
      if (box.localName === 'input' && ((box as HTMLInputElement).type === 'checkbox' || (box as HTMLInputElement).type === 'radio')) {
        const at = texts.indexOf((box as HTMLInputElement).value.replace(LONE_HALF, '').trim());
        (box as HTMLInputElement).checked = at !== -1;
        if (at !== -1) texts.splice(at, 1);
        continue;
      }
      const text = texts.shift() ?? '';
      if (box.localName === 'select') {
        const option = (own.all(box, 'option') as HTMLOptionElement[]).find((one) => one.value.replace(LONE_HALF, '').trim() === text);
        if (option !== undefined) option.selected = true;
      } else {
        (box as HTMLInputElement | HTMLTextAreaElement).value = text;
      }
    }
  }

  // --- the box for one document --------------------------------------------------------------

  /**
   * Opens the wallet's own box for one document, and waits until it has
   * closed. The box is handed what it does with the document
   * (DocumentBox). When the document was deleted in it, or when the
   * masterpod said that it is no longer there, every list of documents
   * of the page is filled again, and after a delete the line says so.
   *
   * A layout that names a picture of the tool's own needs the tool's
   * pictures. While the page does not hold them as the masterpod has
   * them (picturesRead), they are asked for before the document is
   * shown, and again before a download; a download whose pictures did
   * not come is not asked for, and the box says that the Word file
   * could not be made.
   */
  private async openDocument(documentId: string): Promise<void> {
    if (this.boxOpen || this.closed) return;
    this.boxOpen = true;
    let ended: DocumentClosed = null;
    try {
      ended = await this.owner.showDocument({
        read: async () => {
          const res = await this.owner.document(documentId);
          if (res !== null && res.ok && !this.closed && !this.picturesRead && picturesNamed(typeof res.body?.layout?.html === 'string' ? res.body.layout.html : '').length > 0) await this.readPictures();
          return res;
        },
        frame: (place, document) => new DocumentFrame(place, document, this.tool.fields, new Map([...this.toolPictures].flatMap(([name, picture]): [string, string][] => (picture.small === null ? [] : [[name, picture.small]]))), this.owner.tag()),
        pictures: (document, frame) => this.documentPictures(document, frame),
        download: async (document) => {
          if (!this.picturesRead && picturesNamed(document.layout.html).length > 0) {
            await this.readPictures();
            if (!this.picturesRead) return { res: { ok: false, status: 0, body: null }, file: null };
          }
          return this.owner.download(documentId, [...new Set(document.entries.filter((entry) => entry.photo === true).map((entry) => entry.entryId))], this.headsNamed(document.layout.html));
        },
        remove: () => this.owner.deleteDocument(documentId),
      });
    } catch {
      ended = null;
    }
    this.boxOpen = false;
    if (this.closed || ended === null || this.busy) return;
    await this.work(async () => {
      await this.fillAllDocuments();
      return ended === 'deleted' ? { kind: 'done', text: this.owner.words().anotools.documentDeleted } : null;
    });
  }

  /** The pictures of the tool's own that a layout names and whose head this file holds, each with that head: a download works the key of each picture's 720-pixel size out from it. */
  private headsNamed(html: string): { name: string; head: Uint8Array }[] {
    return picturesNamed(html).flatMap((name) => {
      const head = this.toolPictures.get(name)?.head ?? null;
      return head === null ? [] : [{ name, head }];
    });
  }

  /**
   * The small pictures of a document's photos, put into the document's
   * frame as they come for a list: the ones that this file holds at
   * once, and the others asked for, 30 in a request at the most, opened
   * and held from then on, so that the rows of the page's lists show
   * them too. False when a picture did not come or did not open, or a
   * request failed, and when the layout names a picture of the tool's
   * own while the tool's pictures did not come: the box then says so.
   */
  private async documentPictures(document: AnoToolDocument, frame: DocumentFrame): Promise<boolean> {
    let all = this.picturesRead || picturesNamed(typeof document.layout?.html === 'string' ? document.layout.html : '').length === 0;
    const wanted: string[] = [];
    for (const entryId of new Set(document.entries.filter((entry) => entry.photo === true).map((entry) => entry.entryId))) {
      const held = this.small.get(entryId);
      if (held !== undefined) frame.photo(entryId, held);
      else if (this.without.has(entryId)) all = false;
      else wanted.push(entryId);
    }
    for (let from = 0; from < wanted.length; from += PICTURES_AT_A_TIME) {
      let opened: { entryId: string; picture: string | null }[] | null = null;
      try {
        if (!this.closed) opened = (await this.owner.pictures(wanted.slice(from, from + PICTURES_AT_A_TIME), 'thumbnail')).opened;
      } catch {
        opened = null;
      }
      if (opened === null) all = false;
      for (const one of opened ?? []) {
        if (one.picture === null) {
          this.without.add(one.entryId);
          all = false;
          continue;
        }
        const first = this.small.get(one.entryId);
        if (this.closed || first !== undefined) {
          // The page was left meanwhile, or a list's own request was the faster one: this one goes back to the browser.
          URL.revokeObjectURL(one.picture);
          if (first !== undefined) frame.photo(one.entryId, first);
          continue;
        }
        this.small.set(one.entryId, one.picture);
        frame.photo(one.entryId, one.picture);
        for (const list of this.lists.values()) {
          for (const row of list.rows) {
            if (row.entryId === one.entryId) this.showSmall(row, one.picture);
          }
        }
      }
    }
    return all;
  }
}

/**
 * One document in a frame of the wallet's own, for the wallet's box for
 * a document. A document's layout is HTML and CSS that an AI model wrote
 * and that the masterpod hands out; it gets into its frame by the four
 * steps of this file's head, as a tool's page does, and nothing of the
 * layout or of the masterpod's answer is ever written as HTML: every
 * text and every value goes in as text.
 *
 * The layout is filled with the document by the rules by which the
 * masterpod's AI server fills it when it builds the Word file
 * (documents/fill.js of that program), so that the screen shows what
 * the file holds:
 *
 *   data-box="NAME"                  what the member typed into the box
 *                                    NAME. In a div: one <p> for each
 *                                    paragraph, where an empty line ends
 *                                    a paragraph and a line break inside
 *                                    one is a <br>. In any other
 *                                    element: the text, with a <br> for
 *                                    each line break.
 *   data-list="NAME" with one        what stands in the template, once
 *   <template> right inside it       for each entry of the document, in
 *                                    the document's order, behind what
 *                                    else the element holds. The
 *                                    template is taken out.
 *     with data-across="N"           the entries' cells in rows of N: a
 *                                    new <tr> after every Nth entry, and
 *                                    the last row filled up with empty
 *                                    cells. In a table the rows stand in
 *                                    a <tbody>, where the reader of the
 *                                    Word file's package puts them
 *     data-field="FIELD"             the entry's value, as a list of the
 *                                    tool's page shows it, with a <br>
 *                                    for each line break
 *     data-day                       the day on which the entry was
 *                                    saved, by the phone's own clock
 *     <img data-photo>               the entry's photo, as its small
 *                                    picture (photo); taken out for an
 *                                    entry without a photo
 *   data-sum="FIELD" data-of="NAME"  the sum of a number field over the
 *                                    document's entries
 *   data-count="NAME"                how many entries the document has
 *   <img data-picture="NAME">        a picture of the tool's own, as its
 *                                    small picture, inside a template
 *                                    too; taken out when the tool has
 *                                    none of that name
 *   data-page-top, data-page-bottom  on an element right inside the
 *                                    layout: what a Word file repeats at
 *                                    the top and at the bottom of every
 *                                    page stands once on the screen, the
 *                                    top above the document and the
 *                                    bottom under it
 *   data-page-number,                inside either: the page's number
 *   data-page-count                  and the number of pages, which both
 *                                    read 1 on the screen
 *
 * A part that names something the document does not have gets nothing:
 * a box, a field or a sum of another name is left empty, and a list of
 * another name than the document's gets no entry, no sum and no count.
 * data-field, data-day and data-photo are filled inside a list's
 * template, and the other parts outside every template.
 *
 * The frame is as wide as the page of the layout, A4 upright or on its
 * side with the page's margin around the text (pageOf), and is drawn as
 * small as its place is wide, never larger than it is. In front of the
 * layout's CSS stand the wallet's own rules for a sheet and a browser's
 * own rules for headings and paragraphs (SHEET_CSS, BASE_CSS). The
 * frame is as tall as its page, and scrolls with the box around it. The
 * page's height is measured in a frame of no height: a Word file has no
 * window, and a layout whose CSS ties a height to its window would
 * otherwise grow with the frame, or never show.
 *
 * The small pictures that it shows belong to the page of the tool, which
 * hands them back to the browser when it is left.
 */
export class DocumentFrame {
  /** What takes the room of the frame as it is drawn: the frame itself keeps the size of the page. */
  private readonly holder: HTMLDivElement;
  private readonly frame: HTMLIFrameElement;
  /** The page of the layout: whether it lies on its side, its margin, and its width in the browser's pixels. */
  private readonly sheet: { landscape: boolean; marginCm: number };
  private readonly width: number;
  /** The frame's own page, once it is loaded. */
  private page: Document | null = null;
  /** What follows the height of the frame's page and the width of the frame's place. */
  private watcher: ResizeObserver | null = null;
  /** The places for an entry's photo, by the entry's id. */
  private readonly photos = new Map<string, HTMLImageElement[]>();
  /** The box was closed: a picture that comes now changes nothing. */
  private closed = false;
  /** Ends the wait of `open` for the frame's own page, which never loads once the frame is taken away. */
  private left: (() => void) | null = null;

  /** `fields` are the tool's fields, `pictures` the small pictures of the tool's own by their names, each as an address of the browser's own, and `tag` the locale tag of the language on screen. */
  constructor(
    private readonly place: HTMLElement,
    private readonly paper: AnoToolDocument,
    private readonly fields: AnoToolField[],
    private readonly pictures: ReadonlyMap<string, string>,
    private readonly tag: string,
  ) {
    this.sheet = pageOf(typeof paper.layout?.css === 'string' ? paper.layout.css : '');
    this.width = (this.sheet.landscape ? A4_LONG_CM : A4_SHORT_CM) * PX_PER_CM;
    const holder = document.createElement('div');
    holder.style.overflow = 'hidden';
    holder.style.margin = '0 auto';
    holder.style.background = '#fff';
    holder.style.boxShadow = '0 0 0 1px rgba(0, 0, 0, 0.16)';
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin allow-scripts');
    frame.setAttribute('scrolling', 'no');
    frame.setAttribute('srcdoc', EMPTY_PAGE);
    frame.title = typeof paper.title === 'string' ? paper.title : '';
    frame.style.display = 'block';
    frame.style.width = `${this.width}px`;
    frame.style.height = '0';
    frame.style.border = '0';
    frame.style.transformOrigin = '0 0';
    holder.append(frame);
    this.holder = holder;
    this.frame = frame;
  }

  /** Puts the frame into its place, builds the layout in it and fills it with the document. It resolves when the document stands in the frame, or when the box was closed meanwhile. */
  async open(): Promise<void> {
    const loaded = new Promise<void>((done) => {
      this.frame.addEventListener('load', () => done(), { once: true });
      this.left = done;
    });
    this.place.append(this.holder);
    await loaded;
    const page = this.frame.contentDocument;
    if (this.closed || page === null) return;
    this.page = page;
    this.build(page);
  }

  /** Takes the frame away. */
  close(): void {
    this.closed = true;
    this.left?.();
    this.watcher?.disconnect();
    this.holder.remove();
  }

  /** Puts the small picture of one entry's photo into its places. */
  photo(entryId: string, address: string): void {
    if (this.closed) return;
    for (const image of this.photos.get(entryId) ?? []) image.src = address;
  }

  /** Builds the layout in the frame's own, empty page, by steps 2 to 4 of this file's head, fills it, and keeps the frame as large as its page. */
  private build(page: Document): void {
    const layout = this.paper.layout;
    const read = new DOMParser().parseFromString(typeof layout?.html === 'string' ? layout.html : '', 'text/html');
    takeOut(read);
    for (const css of [SHEET_CSS, BASE_CSS, typeof layout?.css === 'string' ? layout.css : '']) {
      const style = page.createElement('style');
      style.textContent = css;
      page.head.append(style);
    }
    for (const node of Array.from(read.body.childNodes)) page.body.append(page.importNode(node, true));
    // The page's margin stands around the text, whatever the layout's CSS says of the body, and no picture is wider than the text on the page, as in the Word file.
    page.body.style.setProperty('margin', '0', 'important');
    page.body.style.setProperty('padding', `${this.sheet.marginCm}cm`, 'important');
    const widest = page.createElement('style');
    widest.textContent = `img{max-width:${(this.sheet.landscape ? A4_LONG_CM : A4_SHORT_CM) - 2 * this.sheet.marginCm}cm}`;
    page.head.prepend(widest);
    this.fill(page);
    this.watcher = new ResizeObserver(() => this.fit());
    this.watcher.observe(page.documentElement);
    this.watcher.observe(this.place);
    this.fit();
  }

  /** Makes the frame as tall as its page is now, and draws it as small as its place is wide: the holder takes the room of the drawn frame. The page is measured while the frame has no height, and the holder keeps its room meanwhile. */
  private fit(): void {
    if (this.page === null || this.closed) return;
    const root = this.page.documentElement;
    this.frame.style.height = '0';
    const height = Math.max(Math.ceil(root.getBoundingClientRect().height), root.scrollHeight);
    const room = this.place.clientWidth;
    const scale = room > 0 ? Math.min(1, room / this.width) : 1;
    this.frame.style.height = `${height}px`;
    this.frame.style.transform = scale === 1 ? '' : `scale(${scale})`;
    this.holder.style.width = `${this.width * scale}px`;
    this.holder.style.height = `${height * scale}px`;
  }

  /** Fills the layout that stands in the page with the document: this class's comment has the rules. Every element of the layout is looked at once, in the order of the HTML, as it stood before anything was filled. */
  private fill(page: Document): void {
    const read = this.paper;
    const list = typeof read.list === 'string' ? read.list : null;
    const boxes = typeof read.boxes === 'object' && read.boxes !== null ? read.boxes : {};
    const sums = typeof read.sums === 'object' && read.sums !== null ? read.sums : {};
    const entries = Array.isArray(read.entries) ? read.entries : [];
    const text = (from: Record<string, unknown>, name: string): string => {
      const value = Object.hasOwn(from, name) ? from[name] : '';
      return typeof value === 'string' ? value : '';
    };
    for (const element of Array.from(page.body.querySelectorAll('*'))) {
      const listName = element.getAttribute('data-list');
      if (listName !== null) {
        const template = Array.from(element.children).find((child) => child.localName === 'template' && 'content' in child) as HTMLTemplateElement | undefined;
        if (template === undefined) continue;
        const made = (list !== null && listName === list ? entries : []).map((entry) => this.entryNodes(page, template, entry));
        template.remove();
        const across = Number(element.getAttribute('data-across') ?? 0);
        if (across >= 1) {
          // Rows of `across` entries; the last row is filled up with empty cells. A table's rows go into a tbody, as the reader of the Word file's package has them, so that a rule of the CSS fits the screen as it fits the file.
          const into = element.localName === 'table' && made.length > 0 ? element.appendChild(page.createElement('tbody')) : element;
          for (let from = 0; from < made.length; from += across) {
            const row = page.createElement('tr');
            for (let n = from; n < from + across; n += 1) {
              for (const cell of made[n] ?? [page.createElement('td')]) if (isElement(cell)) row.append(cell);
            }
            into.append(row);
          }
        } else {
          for (const nodes of made) element.append(...nodes);
        }
        continue;
      }
      const box = element.getAttribute('data-box');
      if (box !== null) element.replaceChildren(...(element.localName === 'div' ? paragraphsOf(page, text(boxes, box)) : linesOf(page, text(boxes, box))));
      const sum = element.getAttribute('data-sum');
      if (sum !== null) element.replaceChildren(...linesOf(page, list !== null && element.getAttribute('data-of') === list ? grouped(text(sums, sum)) : ''));
      const counted = element.getAttribute('data-count');
      if (counted !== null) element.replaceChildren(...linesOf(page, list !== null && counted === list ? grouped(entries.length) : ''));
      if (element.localName === 'img' && element.hasAttribute('data-picture')) this.putPicture(element as HTMLImageElement);
    }
    // The top and the bottom of every page: each stands right inside the layout. On the screen the top stands once above the document and the bottom once under it, and the page's number and the number of pages read 1.
    const top = Array.from(page.body.children).find((child) => child.hasAttribute('data-page-top'));
    const bottom = Array.from(page.body.children).find((child) => child !== top && child.hasAttribute('data-page-bottom'));
    for (const edge of [top, bottom]) {
      for (const mark of Array.from(edge?.querySelectorAll('[data-page-number], [data-page-count]') ?? [])) mark.textContent = '1';
    }
    if (top !== undefined) page.body.prepend(top);
    if (bottom !== undefined) page.body.append(bottom);
  }

  /** What stands in a list's template, once more, with one entry's values in its places. */
  private entryNodes(page: Document, template: HTMLTemplateElement, entry: AnoToolEntry): ChildNode[] {
    const copy = template.content.cloneNode(true) as DocumentFragment;
    const made = Array.from(copy.childNodes);
    const out = new Set<ChildNode>();
    const values = typeof entry?.values === 'object' && entry.values !== null ? entry.values : {};
    for (const node of Array.from(copy.querySelectorAll('*'))) {
      const field = node.getAttribute('data-field');
      if (field !== null) node.replaceChildren(...linesOf(page, valueShown(this.fields, field, values, this.tag)));
      if (node.hasAttribute('data-day')) node.replaceChildren(...linesOf(page, savedDayShown(entry.savedAt, this.tag)));
      if (node.localName !== 'img') continue;
      if (node.hasAttribute('data-photo')) {
        if (entry.photo === true && typeof entry.entryId === 'string') {
          this.photos.set(entry.entryId, [...(this.photos.get(entry.entryId) ?? []), node as HTMLImageElement]);
        } else {
          out.add(node);
          node.remove();
        }
      } else if (node.hasAttribute('data-picture') && !this.putPicture(node as HTMLImageElement)) {
        out.add(node);
      }
    }
    return made.filter((node) => !out.has(node));
  }

  /** Puts a picture of the tool's own into its place, as its small picture, or takes the place out when the tool has no picture of that name. False when it was taken out. */
  private putPicture(image: HTMLImageElement): boolean {
    const address = this.pictures.get(image.getAttribute('data-picture') ?? '');
    if (address === undefined) {
      image.remove();
      return false;
    }
    image.src = address;
    return true;
  }
}
