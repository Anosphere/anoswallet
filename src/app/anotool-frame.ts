import type { Words } from './i18n/en';
import type { OpenedTyped, OwnPicture, PictureRefused } from './services/anotools.service';
import type { ApiResponse, LinesRead } from './services/log.service';
import type { AnoCloudToolNews, AnoTool, AnoToolButton, AnoToolDocument, AnoToolEntry, AnoToolField, AnoToolPhoto, AnoToolPhotoSize, AnoToolValue } from './services/masterpod-api.service';

/**
 * An anoTool's page inside the wallet, as far as it is the wallet's
 * page's own matter: the frame that shows a tool and everything that a
 * tool's page needs the wallet for (ToolFrame, the wallet's side); and
 * the frame that shows one of the tool's documents (DocumentFrame, at
 * this file's end). This file holds no Angular: the page of one tool
 * (pages/anotool.page.ts) and the tool maker's page for the tool that
 * waits there (pages/tool-maker.page.ts) hand it a place to put the
 * frame, the tool with its id, the names of the tool's layouts, and
 * what needs the wallet's services (ToolOwner).
 *
 * A tool's page is HTML and CSS that the masterpod hands out, and it
 * can come with one script, JavaScript that Joy wrote for it; the
 * wallet wrote neither. So a tool is shown as a stranger:
 *
 * - The frame is <iframe sandbox="allow-scripts" src="/anotool-frame.html">.
 *   Without allow-same-origin the page in it belongs to no address: it
 *   reaches neither the wallet's page nor its memory, its keys, its
 *   cookies or what the browser keeps for the wallet's address.
 * - The file that the frame loads is the wallet's own, sent by the
 *   wallet's server program with a policy of its own (server/app.js,
 *   framePolicy), which names no address for a request, a picture, a
 *   form, a further frame or a worker. It holds the kit and an empty
 *   body.
 * - The kit (src/anotool-kit.js) is the wallet's own code that makes a
 *   tool's page work, and it runs inside the frame: it builds the page,
 *   fills the lists, reads the forms, does the press of a button and
 *   starts the tool's script. Its head says what it does.
 * - Nothing passes between the frame and the wallet's page but
 *   messages (postMessage), each one object with a `kind`. No message
 *   carries a key, in either direction, and none carries the tool's
 *   id: this file uses the id of the tool that the wallet's page read
 *   itself.
 *
 * How a tool's page gets into its frame is the kit's four steps, and a
 * document's layout, which is HTML and CSS of the same kind that an AI
 * model wrote, gets into a frame by the same four, here (DocumentFrame):
 *
 * 1. The frame is made with the browser's own calls, with a fixed page
 *    of the wallet's own in it: for a tool the file above, and for a
 *    document an empty page in srcdoc, in a frame of the wallet's own
 *    address, <iframe sandbox="allow-same-origin allow-scripts">.
 *    Safari calls no listener of the wallet's inside a frame that may
 *    not run scripts, so that frame allows them; what keeps a script
 *    out of it is the wallet's page policy, which holds inside it and
 *    runs a script from the wallet's own files alone, and step 3. A
 *    layout has no script.
 * 2. The browser reads the HTML into a document of its own, which is
 *    shown nowhere (DOMParser).
 * 3. Every script, iframe, frame, object, embed, link, meta and base
 *    element is taken out of that document, inside every <template>
 *    too. A script element could name a script file of the wallet's own
 *    address; the next four can hold a page of their own with such an
 *    element in it. A link element can make Chrome open a connection
 *    to another address (preconnect), or fetch a page from it
 *    (prerender), although the policy names no other address; a meta
 *    element can send the frame to another page after a time
 *    (refresh); and a base element changes what every address in the
 *    page means. What stands in a list's <template> is put into the
 *    page once for each entry: a link element there would tell another
 *    address that the list holds an entry.
 * 4. What is left in that document's body is brought into the frame's
 *    page node by node, and the CSS goes into a <style> element as that
 *    element's text, after a few rules of the wallet's own. What the
 *    browser put into that document's head is left out. Nothing of a
 *    tool or of a layout is ever handed to the browser as a page to
 *    read, and nothing that the masterpod answers is ever written as
 *    HTML: every value goes in as text.
 *
 * Nothing here or in the kit may weaken one of the four. A tool's text
 * never goes into srcdoc, innerHTML or document.write.
 *
 * A tool's script runs beside the kit, in the same frame, and can
 * change it. So nothing that comes out of the frame counts as the
 * kit's word, and this file takes every message as a stranger's
 * (heard):
 *
 * - It hears a message only from the window of the frame that it made,
 *   and sends only to that window.
 * - A message is an object whose `kind` is one of twelve: ready,
 *   stands, built, call, typed, line, show, colours, typing, corner,
 *   foot and script. Anything else is dropped.
 * - A call's `id` is a whole number. Its `button` has the form of a
 *   row's name and is a row of the tool as the wallet's page read it:
 *   the anoSkill and its settings are that row's, never the message's.
 * - What a press or a question carries is a plain object of at most
 *   200,000 characters as JSON, with a photo beside it as a file. The
 *   request to the masterpod is built from the named keys that the
 *   row's anoSkill takes, and from nothing else of the message. An id
 *   of an entry or of a document is 64 hex characters, a list of ids
 *   has at most 100, and a request for pictures names at most 30.
 * - A name of a form or of a list is one that a row of the tool names,
 *   and a text of typed words has at most 100,000 bytes.
 * - A colour is written rgb(r, g, b), with three whole numbers.
 * - A sentence that the wallet says of a press is named by its key,
 *   from a fixed list, and its only parameters are a whole number and
 *   the name of a field; the words are the wallet's dictionary's
 *   (worded). The sentence for a request that the masterpod refused is
 *   picked here, from the answer that this file received itself.
 * - Nothing of a message is ever written into the wallet's page as
 *   HTML.
 * - Before a press of a row that deletes entries, and before a press
 *   of "Make it a keeper", the wallet's own box asks the member,
 *   whatever the frame says, and nothing is sent when the member says
 *   no. One box of the wallet's own is open for a tool at a time: a
 *   press that needs one while another is open is answered as
 *   cancelled, and a second box for a photo or a document is not
 *   opened.
 * - The frame's requests are counted (counted): a press, a question, a
 *   read of pictures, of the tool's own pictures and of the layouts'
 *   names, and the opening of the box for a photo and for a document.
 *   300 in one minute of the clock are sent on. One beyond that waits
 *   until the next minute begins, and the line says so while requests
 *   wait. At most 300 wait; one beyond those is answered at once as
 *   refused. The saves of typed words go by this file's own timing and
 *   are not counted.
 *
 * The messages. From the frame: `ready`, the kit has started, taken
 * once; `stands`, the tool's page stands, with its lists still empty;
 * `built` { ok }, its lists are filled too, or the page could not be
 * built; `call` { id, what, ... }, the kit asks for something that
 * needs the wallet, and one `answer` with the same id comes back;
 * `typed` { place, name, text, emptied }, what a form gives or which
 * entries of a list are ticked, after a change; `line` { line }, what
 * the wallet is to say of a press (ToolLine); `show` { what, id }, open
 * the wallet's box for one photo or for one document; `colours`,
 * `typing`, `corner` and `foot`, for the screen around the frame
 * (ToolScreen); and `script` { state }, how the start of the tool's
 * script went. To the frame: `tool`, the answer to `ready`, sent once,
 * with the tool (title, HTML, CSS, script, fields, rows), the names of
 * its layouts, its typed words as the wallet opened them, the words
 * "Show more" in the member's language, the language's tag, whether the
 * script is to run, the texts of the libraries that the script uses,
 * and for an anoCloudTool who is in it; `answer` {
 * id, res }; `line` { id, line }, one line of an AI model's answer
 * while the answer of the call `id` arrives; `document` { documentId,
 * ended }, the box for a document has closed; `room`, what stands over
 * the frame (FrameRoom); `wheel` { px }, the wheel of a mouse turned
 * beside it; and `news` { entries, documents }, for an anoCloudTool the
 * numbers of the last change of an entry and of a document that there
 * are.
 *
 * The frame fills the screen, and the tool's page scrolls inside it, so
 * a part that the tool pins to an edge stays there. Two things stand
 * over the frame, the wallet's pill in the top right corner and the
 * phone's keyboard. The screen around the frame (ToolScreen) says how
 * much room they take, and the kit keeps what a person reads or taps
 * clear of them. The kit tells the screen the colours of the page, for
 * what lies around the frame, and whether somebody types.
 *
 * A call is one of five (`what`). `press` and `ask` name a row
 * (`button`) and what its anoSkill takes (`taken`): `press` for the
 * seven anoSkills that are answered as JSON, `ask` for the two that
 * ask an AI model and for "Make a layout", whose answers come as a
 * stream of lines. `pictures` names up to 30 entries (`entryIds`) and
 * a size; `ownPictures` and `layoutNames` name nothing. An answer is
 * what the masterpod answered, { ok, status, body }, and with it what
 * only this file can add: `own`, a word for an outcome that this file
 * made itself with nothing sent to the masterpod's anoSkill (cancelled,
 * nokey, unreadable, nokeys, toofast, shape); `small`, a small picture
 * as bytes; `pictures`, pictures as bytes; and `names`, the names of
 * the tool's layouts.
 *
 * The parts of a tool's page that the kit makes work:
 *
 *   <form data-form="NAME">       a form: its boxes are read at a press
 *   a box                         an input that a member types into or
 *                                 picks in (text, number, date, search,
 *                                 tel, email, url, time, datetime-local,
 *                                 month, week), a slider (range), a
 *                                 colour, a hidden input, a textarea, a
 *                                 select, radio inputs or check boxes,
 *                                 each with a name, inside a form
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
 * tool's own. A button whose anoSkill is none of the ten that the kit
 * makes work does nothing: they are the three for entries, "Make it a
 * keeper", the two that ask an AI model, and the four for documents,
 * which are "Make a document", "List the documents", "Make a layout" and
 * "Save a picture". A tool with a script can have a button that carries
 * no data-button, which the script handles, and a row that no button of
 * the page carries, which the script presses: the script is handed two
 * functions that press a row by its name, and they reach all ten.
 *
 * A photo. An entry can hold one photo. The answer that fills a list
 * holds no picture: it says of each entry whether it has a photo. The
 * kit asks for the small pictures after the list is filled, 30 at a
 * time, and only for those that it does not hold. This file sends that
 * request for the pictures that it does not hold itself, opens each
 * with the pod's own key, in an anoCloudTool with the tool's own key
 * pair, holds the opened pictures by the entry's id while the tool's
 * page stands, and hands them into the frame as bytes: an address that
 * the wallet's page made does not load in the frame, so the kit makes
 * the address that shows a picture. A photo that stands in two lists is
 * asked for once, and after a save the picture that the wallet drew for
 * the save, one of 720 pixels, goes back with the answer and is held
 * under the new entry's id, so nothing is asked for. A tool that keeps
 * the full photo is sent the file as it is: nothing is drawn, and the
 * small picture is asked for as any other. A tap on a small picture has
 * this file open the wallet's own box with the picture of 720 pixels,
 * which goes into the frame only when the tool's script asks for it.
 * The full photo is never handed to the wallet.
 *
 * A filter form can hold a box named sentence. When the member has typed
 * into it, the press of that form's button is a search of the tool's
 * photos by that sentence. Its answer has no count, no sum and no count
 * of kinds, and "Show more" sends back what the last answer handed out.
 *
 * A question. A button can ask an AI model: the small one or the large
 * one, by its row. Its press carries the text of the boxes of the row's
 * form, each under its box's name, and for a row whose with_photo is
 * true one photo: the file that the member picked in the form's photo
 * box, which this file draws anew as one picture, or the photo of a
 * list's row, which is saved already. Of a saved photo the kit names
 * the entry, and this file reads the heads of the photo's sizes, works
 * out the key of the 720-pixel size and puts it into the press. Such a
 * press carries no tool's key. The masterpod's answer comes as a stream
 * of lines, which this file reads while it arrives and hands into the
 * frame line by line. Nothing is saved by a question.
 *
 * A document. A button can make a document: its press carries an id
 * that the kit makes for the document, the text of the boxes of the
 * row's form, the ticked entries of the row's list, and the name of the
 * picked layout. The masterpod saves the document, encrypted with the
 * tool's key. A tap on a document's row, and the making of a document,
 * have the kit ask for the wallet's own box for one document (`show`).
 * The box is this file's matter alone (openDocument): the read of the
 * document, the frame that shows it (DocumentFrame), the small pictures
 * of its photos and the tool's own pictures from what this file holds
 * or asks for, the download of its Word file with the keys that are
 * worked out here, and its delete. When the box has closed, the kit is
 * told how it ended, and fills its lists of documents again.
 *
 * A layout says what a document looks like, as HTML and CSS under a
 * name; it is part of the tool, and it has no script. A button can have
 * one made: its press carries a description and a name, and the names
 * of the boxes and of the lists of the tool's buttons that make
 * documents, which the kit reads from the page. The answer comes as a
 * stream of lines, as a question's does, with one last line. What the
 * AI model wrote about a thing that it left out of the layout is shown
 * under the sentence that the layout is made, by this file, from the
 * stream that it read itself: no text from the frame is shown there.
 *
 * A picture of the tool's own. A button can save one: its press carries
 * the file of the form's photo box, drawn anew once, at 720 pixels, as
 * bytes beside the signed request, and no tool's key.
 * The kit asks for the tool's pictures when a tool opens whose rows
 * hold such a button, and gets each small picture as bytes, under its
 * name. The head of each picture's 720-pixel size, from which the key
 * of that size is worked out at a download of a document, stays here.
 * While this file does not hold the tool's pictures as the masterpod
 * has them, they are asked for again before a document whose layout
 * names one is shown, and before its download: a Word file is not
 * asked for without the pictures that its layout names.
 *
 * Typed words are what stands in the boxes of a form, and which entries
 * of a list are ticked, before a button was pressed. The wallet saves
 * them at the masterpod while a member types, so that they are there
 * after the wallet was closed and on another device. They are saved for
 * each form that stands outside every list's row and that a button
 * names, other than a form that only buttons of find_entries name, and
 * for each list whose template holds a tick box. When the tool opens,
 * this file opens the rows that came with the tool and hands them into
 * the frame, and the kit puts them back into the boxes and holds the
 * ticks. At each change the kit says what the form gives, or which
 * entries are ticked, and this file does the rest. Three seconds after
 * the last change of a form or a list that one is sent, and while
 * changes keep coming, at the latest 15 seconds after the first change
 * that is not sent: the whole form, or all of the list's ticks, and
 * only when it differs from what was sent last. A form whose boxes give
 * nothing, and a list with no tick, is sent as nothing, and the
 * masterpod deletes its row. When the tool's page is left with
 * something unsent, it is sent once more, and no answer is waited for:
 * this file can do that because it holds what the kit said last, and a
 * frame that is taken away has no time to say anything. When the
 * masterpod saves an entry or makes a document, it deletes the typed
 * words of that button's form, and of a document's list, unless the
 * button's row keeps its form: this file then takes them as sent, and
 * sends nothing for them until the member types again. A press that the
 * masterpod had taken at an earlier arrival deletes nothing there, so
 * this file sends nothing for the emptied form and for the list itself.
 * No save of typed words of a form or a list is under way while such a
 * press of it goes out, and none goes out while the press is under way:
 * the masterpod takes the two in the order in which they arrive, and a
 * save of typed words that arrived after the press would bring the old
 * words back. What a member typed is encrypted before it leaves the
 * wallet, with a key that the masterpod is never handed.
 *
 * An anoCloudTool is a tool that its owner uses together with the members
 * whom they invite. Its page can have these parts beside those above:
 *
 *   data-owner                    a part for the owner alone: the kit
 *                                 takes it out of everybody else's page
 *   <select name="FIELD"          a list of the people in the tool, which
 *     data-people>                the kit fills with their usernames, for
 *                                 a field of the kind person; named
 *                                 saved_by in a filter form, it asks who
 *                                 saved an entry
 *   in a list's template          data-saved-by shows the username of who
 *                                 saved the entry, or made the document,
 *                                 data-changed-by and data-changed-day who
 *                                 changed the entry last and on which day,
 *                                 and a part that carries data-changed
 *                                 shows only for an entry that has been
 *                                 changed
 *
 * The tool is handed into the frame with the fields that this person may
 * see and the buttons that they may press. The masterpod holds every
 * request to the tool's settings, so what the page shows or hides is not
 * what keeps a value from somebody.
 *
 * Others change what stands in its lists at any time. A press of "Change
 * or delete entries" names the number of each entry's last change as the
 * page shows it, and the masterpod refuses the press when somebody has
 * changed the entry since. And the page updates by itself: the wallet's
 * request of every few seconds brings the numbers of the last change of
 * an entry and of a document that this person can see (told), this file
 * hands them into the frame, and the kit holds them against what each
 * list of the page shows and reads again what is behind (update, in the
 * kit). When the owner has changed the tool itself, every press of the
 * page is refused, and the wallet offers to open the tool again.
 *
 * A script that never stops. On a phone the frame's page runs in the
 * browser process of the wallet's page, so a tool's script that never
 * stops freezes the wallet, and the browser says nothing. The wallet
 * cannot stop the script; it can tell afterwards that it happened, and
 * hold the script back (the functions after ToolFrame). While a tool
 * with a script is open and in front, a mark stands in the browser's
 * storage for the wallet's address: the tool's id and a short hash of
 * the script's text. This file writes it when it hands such a tool
 * into the frame, takes it out when the tool's page is left, when the
 * wallet goes to the back and when the page is left, and writes it
 * again when the wallet comes to the front with the tool still open. A
 * page that a script holds can do none of that, so the mark of a frozen
 * tool stays. A mark that is found when a tool opens means that the
 * wallet ended while that tool was open and in front: its tool and
 * script go onto a list of stopped scripts in the same storage, and a
 * tool that is on that list with the script that it has is opened
 * without its script until Joy has changed the script, or until the
 * member has it run again.
 *
 * What both halves need is written twice, here in TypeScript and in the
 * kit in JavaScript: how a value is shown, which a document needs here,
 * and the form of typed words. A comment at each names its twin.
 */

/** The wallet's line, which is what the wallet itself says of a press, in its pill over the tool (components/anotool-screen.component.ts): a turning ring while the press is under way, with a sentence beside it while that press has one to say ("Searching the web…"); a sentence that says what was done, with a note under it when there is more to read, which is what an AI model wrote about a thing that it left out of a new layout; or a sentence that says what went wrong. */
export type ToolLine = { kind: 'working'; text?: string } | { kind: 'done'; text: string; note?: string } | { kind: 'failed'; text: string };

/** What this file is told of an anoCloudTool: whether it is this person's own (`mine`), their username (`me`), its owner's, and the usernames of everybody in it, the owner's first. Null stands for an ordinary anoTool. */
export interface CloudFacts {
  mine: boolean;
  me: string;
  owner: string;
  people: string[];
}

/** The colours of a tool's page, each as rgb(r, g, b): its ground, and what stands at its upper and at its lower edge from one side to the other, such as a header or a menu. */
export interface FrameColours {
  ground: string;
  top: string;
  bottom: string;
}

/** What stands over the frame, in pixels: how much of its height the phone's keyboard covers, how much of its end lies under the line at the phone's lower edge, and the top right corner of it that the wallet's pill covers. */
export interface FrameRoom {
  covered: number;
  foot: number;
  corner: { width: number; height: number };
}

/**
 * The screen that shows the frame (components/anotool-screen.component.ts):
 * the place for it, and what the frame tells of its page, so that the
 * screen around it fits.
 */
export interface ToolScreen {
  /** Where the frame goes: an empty element of the screen's own. */
  place(): HTMLElement;
  /** The frame that stands there from now on, or null when it was taken away. The screen tells it how much room there is (ToolFrame.room). */
  holds(frame: ToolFrame | null): void;
  /** The tool's page stands. Its lists are being filled. */
  stands(): void;
  /** The colours of the page have changed. */
  coloured(colours: FrameColours): void;
  /** Somebody types in a box of the page. `keeps` says that the frame keeps its height meanwhile, because the tool's page scrolls: the keyboard then covers the end of it. Null when nobody types any more. */
  typing(typing: { keeps: boolean } | null): void;
  /** Something of the page stands under the pill and cannot be moved inside the page: the frame is to begin under the pill. */
  cornerTaken(): void;
  /** The page may run on under the line at the phone's lower edge, because it scrolls and has nothing pinned there; or the frame is to end above that line. */
  runsOn(runs: boolean): void;
}

/** The name of a tool's type, as the wallet's sentences say it in every language. */
export function typeName(cloud: boolean): string {
  return cloud ? 'anoCloudTool' : 'anoTool';
}

/** How the wallet's box for one document ended, for the tool's page behind it: the document was deleted in it, the masterpod said that the document is no longer there, or neither. */
export type DocumentClosed = 'deleted' | 'gone' | null;

/**
 * What the wallet's box for one document is handed (ToolOwner.showDocument,
 * components/document-dialog.component.ts): everything that the box does
 * with that document, each as a call into this file or into the page of
 * the tool behind the box. The box itself reads nothing of a tool.
 */
export interface DocumentBox {
  /** The name of the tool's type, for the box's sentences (typeName). */
  typeName: string;
  /** Reads the document: the masterpod's answer, or null when the anoPod encryption key is not in the wallet's memory, so that nothing was sent. */
  read(): Promise<ApiResponse<AnoToolDocument> | null>;
  /** Makes the frame that shows the document, in `place`. Its open() builds and fills it. */
  frame(place: HTMLElement, document: AnoToolDocument): DocumentFrame;
  /** Puts the small picture of each photo of the document into the frame: the ones that this file holds at once, and the others as they come. False when a picture did not come or did not open. */
  pictures(document: AnoToolDocument, frame: DocumentFrame): Promise<boolean>;
  /** The Word file of the document: the answer to the request and the file, or no file when none came. Null when the anoPod encryption key is not in the wallet's memory. */
  download(document: AnoToolDocument): Promise<{ res: ApiResponse<unknown>; file: File | null } | null>;
  /** Whether this person can delete the document: in an anoCloudTool whoever made it can, and the tool's owner. */
  mayDelete(document: AnoToolDocument): boolean;
  /** Deletes the document. */
  remove(): Promise<ApiResponse<unknown>>;
}

/** What the page of one tool gives this file: everything that needs one of the wallet's services. */
export interface ToolOwner {
  /** Sends one press of the button `button` of this tool, with what its anoSkill takes. `picture`, when given, is the entry's photo as it travels, as bytes beside the signed request. Null when the anoPod encryption key is not in the wallet's memory, so that nothing was sent. */
  press(button: string, taken: Record<string, unknown>, picture?: Blob): Promise<ApiResponse<unknown> | null>;
  /** Sends one press of the button `button` whose anoSkill asks an AI model, with the boxes' text in `taken` and, when given, the photo `picture`, as bytes beside the signed request, and hands each line of the answer to `onLine` while the answer arrives. Such a press carries no tool's key. */
  ask(button: string, taken: Record<string, unknown>, onLine: (line: unknown) => void, picture?: Blob): Promise<ApiResponse<LinesRead>>;
  /** Makes the photo of a form's photo box ready for a question to an AI model: one picture, drawn anew, as bytes; or why the file does not travel. */
  picture(file: Blob): Promise<{ picture: Blob } | { refused: PictureRefused }>;
  /** The wallet's own box before a delete of `count` entries: true when the member chose Delete. */
  confirmDelete(count: number): Promise<boolean>;
  /** Makes the photo of a form's photo box ready for a save: `photo`, the day, the time and the place that the file names; `picture`, what travels, which is the file as it is for a tool that keeps the full photo and one drawing of 720 pixels for every other tool; and `small`, the picture that the tool's lists show for the new entry, or null when the page is to ask the masterpod for it. Or why the file does not travel. */
  photo(file: Blob): Promise<{ photo: AnoToolPhoto; picture: Blob; small: Blob | null } | { refused: PictureRefused }>;
  /** The masterpod's two limits for a photo's file, as it named them with the tool: the most bytes and the most pixels, width times height; 0 for one that it did not name. The sentence of a photo that is too large says both. */
  maxPhoto(): { bytes: number; pixels: number };
  /** One size of the photos of some entries of this tool, at most 30, opened: `res` is the answer to the request, and `opened` holds for each entry the picture as bytes, or null for an entry whose picture did not come or did not open. `opened` is null when the request failed. `documentId` names the document whose photos they are, and is null for the photos of a list. */
  pictures(entryIds: string[], size: AnoToolPhotoSize, documentId: string | null): Promise<{ res: ApiResponse<unknown>; opened: { entryId: string; picture: Blob | null }[] | null }>;
  /** The keys of the sizes of one entry's photo, for a press of "Make it a keeper" and for a question about that photo: `res` is the answer to the request for the heads of the sizes, and `keys` holds one key for each size, as hex, the small picture's first and the 720-pixel picture's second, or is null when they could not be worked out. */
  photoKeys(entryId: string): Promise<{ res: ApiResponse<unknown>; keys: string[] | null }>;
  /** The wallet's own box before a photo is made a keeper: true when the member chose "Make it a keeper". */
  confirmKeeper(): Promise<boolean>;
  /** A photo of this tool was made a keeper: the wallet's list of keepers is of before it. */
  keeperMade(): void;
  /** Opens the wallet's own box for one photo, and resolves when the box has closed. The box shows the picture once `picture` hands out its address, and says that the photo could not be loaded when it hands out null. */
  showPhoto(picture: Promise<string | null>): Promise<void>;
  /** Sends one press of the button `button` that saves a picture of the tool's own, with the picture as bytes beside the signed request. Such a press carries no tool's key. */
  savePicture(button: string, picture: Blob): Promise<ApiResponse<unknown>>;
  /** Makes the photo of a form's photo box ready to be saved as a picture of the tool's own: one drawing of 720 pixels, as bytes, which is also what the tool's page shows once the picture is saved; or why the file does not travel. */
  ownPicture(file: Blob): Promise<{ picture: Blob } | { refused: PictureRefused }>;
  /** The pictures of the tool's own, read and opened: `res` is the answer to the request, and `pictures` holds for each picture its name, the small picture as bytes, or null when it did not come or did not open, and the head of its 720-pixel size. `pictures` is null when the request failed. */
  ownPictures(): Promise<{ res: ApiResponse<unknown>; pictures: OwnPicture[] | null }>;
  /** The names of the tool's layouts as the masterpod has them now: the tool is read again. Null when that read failed. */
  layoutNames(): Promise<string[] | null>;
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
  /** Shows what the wallet says of a press; null takes it away. */
  line(line: ToolLine | null): void;
  /** The owner of an anoCloudTool has changed the tool itself since this page opened it. Called once, and never for an ordinary anoTool. */
  changed(): void;
  /** The wallet's words in the language on screen. */
  words(): Words;
  /** The locale tag of the language on screen, for a day. */
  tag(): string;
}

/** The address of the file that a tool's frame loads: the wallet's server program sends it, with the kit in it and a policy of its own (server/app.js). */
const FRAME_FILE = '/anotool-frame.html';

/**
 * The ready-made libraries that a tool's script can use, by the names
 * under which a tool names them, each with its file in the wallet's
 * build: public/anotool-libraries/, which the wallet's server program
 * hands out under /anotool-libraries/. A file's name holds the
 * library's version, and a file never changes under its name, so a
 * browser keeps it. The names are the masterpod's (LIBRARIES in
 * masterpodsoftware, src/anotools/anotools.check.js), and Joy's guide
 * tells her each one (joy/anotools.md): a library that is added, or a
 * new version of one, is a new file there, a line here and a line in
 * each of those two.
 */
const LIBRARY_FILES: Record<string, string> = {
  three: 'three-0.188.0.js',
  chart: 'chart-4.6.3.js',
  matter: 'matter-0.20.0.js',
  tone: 'tone-15.1.22.js',
  lucide: 'lucide-1.94.0.js',
  confetti: 'confetti-1.9.4.js',
};

/** One library's file as text, fetched from the wallet's own address; null when the wallet has no library of that name, when the file did not come, and when what came is no script, as a page that a server sends in the place of a missing file. */
async function libraryText(name: string): Promise<string | null> {
  const file = Object.hasOwn(LIBRARY_FILES, name) ? LIBRARY_FILES[name] : undefined;
  if (file === undefined) return null;
  try {
    const res = await fetch(`/anotool-libraries/${file}`);
    return res.ok && /javascript/.test(res.headers.get('content-type') ?? '') ? await res.text() : null;
  } catch {
    return null;
  }
}

/** A frame that has not said `ready` this long after it was made is a tool that could not be loaded. */
const READY_WAIT_MS = 10_000;

/** How many requests of one open tool's frame are sent on in one minute of the clock, and how many more wait for the next minute at the most. */
const REQUESTS_PER_MINUTE = 300;

/** How many characters, as JSON, a press or a question of the frame carries at the most, beside a photo. */
const TAKEN_MAX_CHARS = 200_000;

/** How many bytes a text of typed words has at the most: the masterpod's own bound. */
const TYPED_MAX_BYTES = 100_000;

/** The form in which the kit names a colour. */
const COLOUR = /^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/;

/** The form of a row's name, and of the name of a form or of a list: the masterpod's two forms. */
const BUTTON_NAME = /^[a-z][a-z0-9_]{0,19}$/;
const PLACE_NAME = /^[a-z][a-z0-9_]{0,23}$/;

/** The form of an entry's and of a document's id: 32 bytes as hex. */
const ID = /^[0-9a-f]{64}$/;

/** The sentences of the newest calls that failed are kept, for the kit to name one by its call: this many. */
const SAID_KEPT = 40;

/** The largest number that a sentence of the line takes from the frame. */
const LINE_NUMBER_MAX = 1_000_000;

/** The anoSkills whose press is answered as JSON, and the three whose press is answered as a stream of lines: the two that ask an AI model, and the one that has a layout made. */
const PRESSES = new Set(['save_entry', 'find_entries', 'change_entries', 'make_keeper', 'make_document', 'list_documents', 'save_picture']);
const ASKS = new Set(['ask_small_model', 'ask_large_model', 'make_layout']);

/** The names under which the wallet keeps the mark of an open tool with a script, and the list of stopped scripts, in the browser's storage for its address. */
const MARK_KEY = 'anopod-wallet.anotool-open';
const STOPPED_KEY = 'anopod-wallet.anotool-stopped';

/** How many stopped scripts the list holds at the most: the oldest goes when one more comes. */
const STOPPED_MOST = 50;

/** The frame's own page of a document, before anything of a layout is in it. */
const EMPTY_PAGE = '<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>';

/** The elements that are taken out of a layout before it is shown, as the kit takes them out of a tool's page. A script, iframe, frame, object or embed element can run a script file or hold a page of its own. A link or meta element can reach another address, or send the frame there, although the wallet's page policy names no other address, and a base element changes what the addresses in the page mean. */
const TAKEN_OUT = 'script, iframe, frame, object, embed, link, meta, base';

/** How many documents, layouts and pictures of its own one tool holds at the most, each for its sentence of a full tool: the masterpod's setting as production has it, and its two numbers. The masterpod's refusals name no number. */
const TOOL_DOCUMENTS_MAX = 1_000;
const TOOL_LAYOUTS_MAX = 20;
const TOOL_PICTURES_MAX = 5;

/** How many characters the description of a layout has at the most: the masterpod's number. A press that the masterpod refused for its two texts says that the description is too long when it is longer than this. */
const DESCRIPTION_MAX_CHARS = 4_000;

/** Typed words: a form, or the ticks of a list, are sent this long after their last change, and while changes keep coming at the latest this long after the first change that is not sent. */
const TYPED_WAIT_MS = 3_000;
const TYPED_LONGEST_MS = 15_000;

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

/** How many small pictures one request asks for at the most, and how many entries one press changes or deletes at the most: the masterpod's two numbers. */
const PICTURES_AT_A_TIME = 30;
const PRESS_ENTRIES_MAX = 100;

/** How many photos a pod saves into its tools in any 24 hours, and how many keepers it saves in any 24 hours: the masterpod's two settings as production has them. Each stands in its sentence of the limit when the masterpod's refusal names no number. */
const PHOTOS_PER_DAY = 100;
const KEEPERS_PER_DAY = 40;

/** How many questions a pod's tools ask the small AI model on one day, and how many the large one: the masterpod's two settings as production has them. Each stands in the sentence of the day's questions when the masterpod's refusal names no number. */
const SMALL_QUESTIONS_PER_DAY = 200;
const LARGE_QUESTIONS_PER_DAY = 50;

/** How the masterpod's refusal of a picture that the picture check stopped begins; the rule's name follows it. */
const PICTURE_STOPPED = 'picture stopped: ';

/** How long "Open it again" waits at the most for the saves of typed words that it sends first. */
const TYPED_ARRIVE_MS = 5_000;

/** How many megabytes of entries one tool holds at the most: the masterpod's setting as production has it. It stands in the sentence of a full tool when the masterpod's refusal names no number. */
const TOOL_MEGABYTES_MAX = 100;

/**
 * One form, or one list, whose typed words the wallet saves at the
 * masterpod: what the masterpod holds for it as far as the wallet
 * knows, what the kit said of it last, and the state of its sending.
 */
interface TypedPlace {
  kind: 'form' | 'list';
  name: string;
  /** What the masterpod holds for it: the text that was sent last and taken, or that came with the tool; null for nothing. */
  sent: string | null;
  /** What the form gives, or which entries of the list are ticked, as the kit said last, as the text that is saved; null for nothing. */
  now: string | null;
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
  /** The masterpod said yes to such a press that it had taken at an earlier arrival, so it deleted nothing this time: when the kit says that it emptied the form, nothing is sent for it, so that the masterpod deletes what it holds. */
  emptying: boolean;
  /** For a form or a list whose press was under way when the tool's page was left: what it gave at that moment (typedLeave). typedRelease sends it when the press did not empty the form. */
  left: string | null;
}

/** What a press did with the typed words of its form and of its list (typedRelease). `stands`: the form stands as it was. `deleted`: the masterpod said yes and deleted the typed words with the press. `emptied`: the masterpod said yes to a press that it had taken at an earlier arrival, so it deleted nothing this time. */
type TypedAfter = 'stands' | 'deleted' | 'emptied';

/** A word for an outcome of a call that this file made itself, with nothing sent to the masterpod's anoSkill: the member said no in the wallet's box, or a box was open already (`cancelled`); the anoPod encryption key is not in the wallet's memory (`nokey`); the browser cannot draw the file (`unreadable`); the file is no JPEG, PNG or WebP (`wrongkind`); the file has more bytes than the masterpod takes for a photo (`toolarge`); the keys of a photo could not be worked out (`nokeys`); too many requests wait already (`toofast`); the message was not in its form (`shape`). */
type OwnOutcome = 'cancelled' | 'nokey' | 'unreadable' | 'wrongkind' | 'toolarge' | 'nokeys' | 'toofast' | 'shape';

/** The word of this file's own for each reason for which a picked file does not travel. */
const NOT_SENT: Record<PictureRefused, OwnOutcome> = { wrongKind: 'wrongkind', tooLarge: 'toolarge', undrawable: 'unreadable' };

/** What this file answers a call of the kit with: what the masterpod answered, and what only this file can add. */
interface CallAnswer {
  ok: boolean;
  status: number;
  body: unknown;
  own?: OwnOutcome;
  /** The small picture that was drawn for a save, or for a picture of the tool's own, as bytes. */
  small?: Blob;
  /** Pictures as bytes, each under its entry's id or under its name; null when the request for them failed. */
  pictures?: ({ entryId: string; picture: Blob | null } | { name: string; picture: Blob | null })[] | null;
  /** The names of the tool's layouts; null when the read failed. */
  names?: string[] | null;
}

/** True for an element, of whatever window. A node of a frame's page is no instance of this window's Element. */
function isElement(node: unknown): node is Element {
  return typeof node === 'object' && node !== null && (node as Node).nodeType === 1;
}

/** Takes every element that TAKEN_OUT names out of `root`, inside every <template> too. */
function takeOut(root: ParentNode): void {
  for (const element of Array.from(root.querySelectorAll(TAKEN_OUT))) element.remove();
  for (const template of Array.from(root.querySelectorAll('template'))) takeOut(template.content);
}

/** A whole number, or a number as a text with a point for its decimals, with a comma between the thousands of its digits before the point: "2,340", "4,200.50". The decimals stay as they are. Any other text stays as it is. Its twin is `grouped` of the kit. */
export function grouped(number: number | string): string {
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(String(number));
  return match === null ? String(number) : `${match[1]}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${match[3] ?? ''}`;
}

/** A day, YYYY-MM-DD, as the wallet writes every date, in the language whose tag is given: "Apr 13, 2026". A day has no time zone, so it reads the same wherever the phone is. A text that is no day stays as it is. Its twin is `dayShown` of the kit. */
function dayShown(day: string, tag: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const date = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : date.toLocaleDateString(tag, { dateStyle: 'medium', timeZone: 'UTC' });
}

/** The day on which an entry was saved, by the phone's own clock, as the wallet writes every date. Its twin is `savedDayShown` of the kit. */
function savedDayShown(savedAt: string, tag: string): string {
  const date = new Date(savedAt);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(tag, { dateStyle: 'medium' });
}

/** What a row of a form's typed words says, as it was read from the row's JSON: for each box's name the texts that its boxes gave. Null when the row is not in that form. Its twin is `typedGiven` of the kit. */
function typedGiven(value: unknown): Map<string, string[]> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const given = new Map<string, string[]>();
  for (const [name, texts] of Object.entries(value)) {
    if (!Array.isArray(texts) || !texts.every((text) => typeof text === 'string')) return null;
    given.set(name, texts as string[]);
  }
  return given;
}

/** A form's typed words as the text that is saved: what its boxes give, by the box's name, the names in one fixed order, as JSON. Null for a form whose boxes give nothing. Its twin is `typedForm` of the kit. */
function typedForm(given: Map<string, string[]>): string | null {
  const sorted = [...given].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return sorted.length === 0 ? null : JSON.stringify(Object.fromEntries(sorted));
}

/** A list's typed words as the text that is saved: the ids of its ticked entries, in one fixed order, as JSON. Null for a list with no tick. Its twin is `typedList` of the kit. */
function typedList(ticked: Set<string>): string | null {
  return ticked.size === 0 ? null : JSON.stringify([...ticked].sort());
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

/** A field's value of an entry as a list of a tool's page shows it, and as a document shows it: a text and a choice as they were saved, a number with its digits grouped, a day as the wallet writes every date, tags with a comma and a space between them. Nothing for a field that the entry has no value for, and for a name that is no field of the tool. Its twin is `valueShown` of the kit. */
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

/** The sentence of a limit of 24 hours with, when the masterpod named the moment at which the next one becomes free, in about how long that is: in whole hours, or in minutes when it is under an hour. The second sentence is the keepers' own, and it is worded as the Upload keepers page words it. */
function withWhen(reached: string, nextAt: unknown, words: Words): string {
  const left = typeof nextAt === 'string' ? Date.parse(nextAt) - Date.now() : Number.NaN;
  if (Number.isNaN(left)) return reached;
  const minutes = Math.max(1, Math.ceil(left / 60_000));
  return `${reached} ${minutes < 60 ? words.keepers.moreInMinutes(minutes) : words.keepers.moreInHours(Math.round(minutes / 60))}`;
}

/** What a press or a question of the frame carries, held to its form: a plain object of at most TAKEN_MAX_CHARS characters as JSON, read anew from that JSON so that nothing but plain values is in it, with a photo beside it as a file. Null for anything else. */
function takenOf(sent: unknown): { plain: Record<string, unknown>; photo: Blob | null } | null {
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return null;
  const { photo, ...rest } = sent as Record<string, unknown>;
  if (photo !== undefined && !(photo instanceof Blob)) return null;
  let text: string | undefined;
  try {
    text = JSON.stringify(rest);
  } catch {
    return null;
  }
  if (text === undefined || text.length > TAKEN_MAX_CHARS) return null;
  return { plain: JSON.parse(text) as Record<string, unknown>, photo: photo instanceof Blob ? photo : null };
}

/** True for a text in the form of an entry's or a document's id. */
function isId(value: unknown): value is string {
  return typeof value === 'string' && ID.test(value);
}

/** A list of at least `least` and at most `most` ids; null for anything else. */
function idsOf(value: unknown, least: number, most: number): string[] | null {
  return Array.isArray(value) && value.length >= least && value.length <= most && value.every(isId) ? (value as string[]) : null;
}

/** A list of exactly `most` numbers of changes, each a whole number from 0 on; null for anything else. */
function numbersOf(value: unknown, most: number): number[] | null {
  return Array.isArray(value) && value.length === most && value.every((one) => Number.isSafeInteger(one) && one >= 0) ? (value as number[]) : null;
}

/** The named keys of `plain` that it holds, and nothing else of it. */
function named(plain: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) {
    if (Object.hasOwn(plain, key)) out[key] = plain[key];
  }
  return out;
}

/** An answer of the wallet's own for a request that got none: status 0, as a request that never arrived. */
const NO_ANSWER: ApiResponse<unknown> = { ok: false, status: 0, body: null };

/**
 * One tool's page in its frame, as far as it is the wallet's page's
 * matter: the wallet's side. `open` makes the frame and hands the tool
 * into it; `close` takes it away. It signs and sends every request
 * through the page's services (ToolOwner), draws a picked photo anew
 * and works out a photo's keys, opens the boxes of the wallet's own,
 * opens every picture and holds it while the tool's page stands, saves
 * the typed words, says what a press did from the wallet's own
 * dictionary, counts the frame's requests, keeps the mark of a tool
 * with a script, and passes on between the frame and the screen around
 * it what each has to know of the other (ToolScreen). Everything it
 * holds is in this object, for as long as the page of the tool stands,
 * and `close` hands the address of every picture that it made one for
 * back to the browser. Between two openings it keeps one thing, in the
 * browser's storage: the list of stopped scripts, which names a tool by
 * its id with a short hash of its script and holds nothing that the
 * tool saved (the functions below the class). What the masterpod
 * answered is also in the wallet's activity log, in the page's memory,
 * among the newest calls, as every call's answer is. Of an AI model's
 * answer the log holds the status and how many lines came, and none of
 * its words; the download of a document's Word file and the saves of
 * typed words are not in the log.
 */
export class ToolFrame {
  private readonly frame: HTMLIFrameElement;
  /** The rows of the tool's buttons as the wallet's page read them, by their names: of two rows of one name the first. */
  private readonly rows = new Map<string, AnoToolButton>();
  /** The tool's script as the wallet's page read it, or an empty text for a tool that has none. */
  private readonly script: string;
  /** The names of the libraries that the tool's script uses, as the wallet's page read them with the tool, in their order. */
  private readonly libraries: string[];
  /** The name of the tool's type, for the line's sentences. */
  private readonly typeName: string;
  /** What hears the frame's messages, the wallet going to the back and to the front, and the page being left. */
  private readonly hears = (event: MessageEvent): void => this.heard(event);
  private readonly sees = (): void => this.seen();
  private readonly leaves = (): void => this.unmark();
  /** The kit has said `ready`, and the tool was handed in. */
  private ready = false;
  /** Hands the tool into the frame when the kit says `ready`; null until `open` has set it. */
  private handIn: (() => void) | null = null;
  /** Ends the wait of `open`: with true when the tool's page stands or the page of the tool was left, with false when the tool could not be loaded. */
  private builtDone: ((ok: boolean) => void) | null = null;
  private readyTimer: ReturnType<typeof setTimeout> | undefined;
  /** The small pictures and the pictures of 720 pixels that this file holds, by the entry's id, each as bytes: the ones that were asked for and opened, and for an entry that was saved here the small picture that was drawn for the save. */
  private readonly small = new Map<string, Blob>();
  private readonly medium = new Map<string, Blob>();
  /** The entries whose small picture was asked for and did not come or did not open: they are not asked for again while the page stands. */
  private readonly without = new Set<string>();
  /** The pictures of the tool's own, by their names: the small picture as bytes, or null while it is not there, and the head of the 720-pixel size, from which the key of that size is worked out at a download. */
  private readonly toolPictures = new Map<string, { small: Blob | null; head: Uint8Array | null }>();
  /** This file holds the tool's pictures as the masterpod has them: false until a read of them came, and from the save of a picture until the read behind it came. */
  private picturesRead = false;
  /** The addresses that this file made for the wallet's own page, each for one picture that it holds: for the box for one photo, and for a document's frame. `close` hands them back to the browser. */
  private readonly addresses = new Map<Blob, string>();
  /** The forms and the lists whose typed words the kit has spoken of, or that came with the tool, by their kind and name. */
  private readonly typedPlaces = new Map<string, TypedPlace>();
  /** What the masterpod holds as the typed words of a form or of a list, as it came with the tool, by kind and name. */
  private readonly typedCame = new Map<string, string | null>();
  /** A box of the wallet's own is open for this tool, or about to open: a confirmation, the box for one photo or the box for one document. */
  private boxOpen = false;
  /** The count: the minute of the clock that is counted, how many requests were sent on in it, and how many wait for the next one. */
  private minute = 0;
  private sentOn = 0;
  private waiting = 0;
  /** What the kit last named for the line, in the wallet's own words. */
  private kitLine: ToolLine | null = null;
  /** What stands over the frame, as the screen said it last. */
  private roomNow: FrameRoom = { covered: 0, foot: 0, corner: { width: 0, height: 0 } };
  /** For the newest calls that failed: the sentence that this file picked from the answer that it received, or null for an answer that has none; and for a call that had a layout made, what the AI model wrote about a thing that it left out. The kit names a sentence by its call. */
  private readonly said = new Map<number, { line: ToolLine | null; note: string }>();
  /** The sentence of a script with a fault was shown: it is shown once. */
  private faultSaid = false;
  /** The mark of this tool stands in the browser's storage. */
  private marked = false;
  /** The owner has changed the tool since this page opened it. */
  private toolChanged = false;
  /** The page of the tool was left: an answer that comes now changes nothing. */
  private closed = false;

  /**
   * `toolId` is the tool's id as the wallet's page read it: the mark
   * names it, and no message carries it. `layouts` holds the names of
   * the tool's layouts, as they came with the tool. `run` says whether
   * the tool's script is to run: with false the tool is handed into the
   * frame with its script left out, and no mark is written. `cloud` says
   * for an anoCloudTool who is in it, and is null for an ordinary anoTool.
   */
  constructor(
    private readonly screen: ToolScreen,
    private readonly toolId: string,
    private readonly tool: AnoTool,
    private readonly owner: ToolOwner,
    private readonly layouts: string[] = [],
    private readonly run = true,
    private readonly cloud: CloudFacts | null = null,
  ) {
    for (const row of Array.isArray(tool.buttons) ? tool.buttons : []) {
      // A button that is the owner's alone is no button of the page for anybody else.
      if (cloud !== null && !cloud.mine && row?.who === 'owner') continue;
      if (typeof row?.name === 'string' && !this.rows.has(row.name)) this.rows.set(row.name, row);
    }
    this.script = typeof tool.script === 'string' ? tool.script : '';
    this.libraries = Array.isArray(tool.libraries) ? tool.libraries.filter((name): name is string => typeof name === 'string') : [];
    this.typeName = typeName(cloud !== null);
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('src', FRAME_FILE);
    frame.title = tool.title;
    frame.style.display = 'block';
    frame.style.width = '100%';
    frame.style.height = '100%';
    frame.style.border = '0';
    // White lies behind a tool that names no colour for its page.
    frame.style.background = '#fff';
    this.frame = frame;
  }

  /** Puts the frame into its place and, when the kit in it has started, hands it the tool, with the tool's typed words as they were opened meanwhile and, for a tool whose script runs, with the libraries that the script uses as they were fetched meanwhile. It resolves when the tool's page stands and its lists are filled, or when the page of the tool was left meanwhile. It throws for a tool that could not be loaded: a frame that did not say `ready` in READY_WAIT_MS, a page that the kit could not build, and a tool one of whose libraries did not come, since its script would run into a fault without it. */
  async open(): Promise<void> {
    const built = new Promise<boolean>((done) => {
      this.builtDone = done;
    });
    // The tool's rows of typed words are opened while the frame's file loads.
    const typed = this.owner.typed().catch((): OpenedTyped[] => []);
    // The files of the libraries that the tool's script uses are fetched from the wallet's own address meanwhile, each once for one opening. A tool whose script does not run needs none.
    const libraries = Promise.all((this.runs() ? this.libraries : []).map((name) => libraryText(name)));
    this.handIn = () =>
      void Promise.all([typed, libraries]).then(([rows, texts]) => {
        if (texts.every((text): text is string => text !== null)) this.hand(rows, texts);
        else this.builtDone?.(false);
      });
    window.addEventListener('message', this.hears);
    this.screen.place().append(this.frame);
    this.screen.holds(this);
    this.readyTimer = setTimeout(() => {
      if (!this.ready) this.builtDone?.(false);
    }, READY_WAIT_MS);
    const ok = await built;
    clearTimeout(this.readyTimer);
    if (!this.closed && !ok) throw new Error('the anoTool could not be loaded');
  }

  /** Takes the frame away, takes the mark out, and hands the address of every picture that an address was made for back to the browser. Typed words that are not sent yet are sent once more, and no answer is waited for. An answer that is still on its way changes nothing afterwards. */
  close(): void {
    if (!this.closed) this.typedLeave();
    this.closed = true;
    this.builtDone?.(true);
    clearTimeout(this.readyTimer);
    window.removeEventListener('message', this.hears);
    document.removeEventListener('visibilitychange', this.sees);
    window.removeEventListener('pagehide', this.leaves);
    this.unmark();
    this.frame.remove();
    this.screen.holds(null);
    for (const address of this.addresses.values()) URL.revokeObjectURL(address);
    this.addresses.clear();
    this.small.clear();
    this.medium.clear();
    this.toolPictures.clear();
    this.said.clear();
  }

  // --- the frame's messages -------------------------------------------------------

  /** Sends one message to the frame's window, and to no other. The page in the frame belongs to no address, so the message can name none: the frame can hold the wallet's own frame file alone, because the wallet's page policy lets a frame show nothing else. */
  private post(message: Record<string, unknown>): void {
    if (!this.closed) this.frame.contentWindow?.postMessage(message, '*');
  }

  /** One message of whatever window: only one from the window of this file's own frame is heard, and it is taken as a stranger's. */
  private heard(event: MessageEvent): void {
    if (this.closed || event.source === null || event.source !== this.frame.contentWindow) return;
    const message: unknown = event.data;
    if (typeof message !== 'object' || message === null) return;
    const said = message as Record<string, unknown>;
    switch (said['kind']) {
      case 'ready':
        // Taken once: a second one changes nothing.
        if (this.ready) return;
        this.ready = true;
        clearTimeout(this.readyTimer);
        this.handIn?.();
        return;
      case 'built':
        if (this.ready) this.builtDone?.(said['ok'] === true);
        return;
      case 'call':
        void this.called(said);
        return;
      case 'typed':
        this.typedSaid(said);
        return;
      case 'line':
        this.kitLine = this.worded(said['line']);
        this.showLine();
        // A sentence that says what was done goes away by itself after a moment, unless a note stands under it: it is not shown a second time when the line is shown again.
        if (this.kitLine?.kind === 'done' && !this.kitLine.note) this.kitLine = null;
        return;
      case 'show':
        void this.shown(said);
        return;
      case 'stands':
        if (this.ready) this.screen.stands();
        return;
      case 'colours': {
        const { ground, top, bottom } = said;
        if ([ground, top, bottom].every((colour) => typeof colour === 'string' && COLOUR.test(colour))) this.screen.coloured({ ground: ground as string, top: top as string, bottom: bottom as string });
        return;
      }
      case 'typing':
        this.screen.typing(said['on'] === true ? { keeps: said['keeps'] === true } : null);
        return;
      case 'corner':
        this.screen.cornerTaken();
        return;
      case 'foot':
        this.screen.runsOn(said['runs'] === true);
        return;
      case 'script':
        // A script that ended with a fault at its start: the line says so, once.
        if (said['state'] === 'failed' && this.runs() && !this.faultSaid) {
          this.faultSaid = true;
          const words = this.owner.words();
          this.kitLine = { kind: 'failed', text: this.cloud === null || this.cloud.mine ? words.anotools.scriptFault(this.typeName) : words.anocloudtools.scriptFault(this.cloud.owner) };
          this.showLine();
        }
        return;
      default:
        // Any other kind is dropped.
        return;
    }
  }

  /** Tells the frame what stands over it. A frame whose kit has not started yet is told right before the tool. */
  room(room: FrameRoom): void {
    if (JSON.stringify(room) === JSON.stringify(this.roomNow)) return;
    this.roomNow = room;
    if (this.ready) this.post({ kind: 'room', ...room });
  }

  /** The wheel of a mouse turned beside the frame: the tool's page scrolls by as much. */
  wheel(px: number): void {
    if (this.ready) this.post({ kind: 'wheel', px });
  }

  /** True when the tool has a script and it is to run. */
  private runs(): boolean {
    return this.run && this.script !== '';
  }

  /** Hands the tool into the frame, once, as the answer to `ready`: the tool's title, page, script, fields and rows (in an anoCloudTool the rows that this person may press), the names of its layouts, its typed words as they were opened, the words "Show more" in the member's language, the language's tag, whether the script is to run, the texts of the libraries that the script uses, in the order in which the tool names them, and for an anoCloudTool who is in it. A script that is not to run is left out, and its libraries with it. For a tool whose script runs, the mark is written, and it follows the wallet to the back and to the front from here on. */
  private hand(rows: OpenedTyped[], libraries: string[]): void {
    if (this.closed) return;
    for (const row of rows) {
      if (row.kind === 'form') {
        const given = typedGiven(row.value);
        if (given !== null) this.typedCame.set(`form ${row.name}`, typedForm(given));
      } else if (Array.isArray(row.value)) {
        this.typedCame.set(`list ${row.name}`, typedList(new Set(row.value.filter(isId))));
      }
    }
    const runs = this.runs();
    this.post({ kind: 'room', ...this.roomNow });
    this.post({
      kind: 'tool',
      tool: { title: this.tool.title, html: this.tool.html, css: this.tool.css, script: runs ? this.script : '', fields: this.tool.fields, buttons: this.cloud === null ? this.tool.buttons : [...this.rows.values()] },
      cloud: this.cloud === null ? null : { mine: this.cloud.mine, me: this.cloud.me, people: this.cloud.people },
      layouts: this.layouts,
      typed: rows,
      words: { showMore: this.owner.words().anotools.showMore },
      tag: this.owner.tag(),
      run: runs,
      libraries: runs ? libraries : [],
    });
    if (!runs) return;
    this.mark();
    document.addEventListener('visibilitychange', this.sees);
    window.addEventListener('pagehide', this.leaves);
  }

  // --- the mark -------------------------------------------------------------------

  /** Writes the mark: this tool, with a script that runs, is open and in front. Where the browser gives the wallet no storage, there is no mark. */
  private mark(): void {
    if (this.closed || document.visibilityState === 'hidden') return;
    try {
      localStorage.setItem(MARK_KEY, JSON.stringify({ tool: this.toolId, script: scriptHash(this.script) }));
      this.marked = true;
    } catch {
      this.marked = false;
    }
  }

  /** Takes the mark out, when it is this tool's: the tool's page is left, the wallet goes to the back, or the page is left. */
  private unmark(): void {
    if (!this.marked) return;
    this.marked = false;
    try {
      const mark = stored(MARK_KEY) as { tool?: unknown } | null;
      if (mark?.tool === this.toolId) localStorage.removeItem(MARK_KEY);
    } catch {
      // No storage, no mark.
    }
  }

  /** The wallet went to the back, or came to the front with the tool still open: the mark goes, or is written again. */
  private seen(): void {
    if (document.visibilityState === 'hidden') this.unmark();
    else this.mark();
  }

  // --- what others in an anoCloudTool have changed --------------------------------

  /** The wallet's request of every few seconds brought what is new in this anoCloudTool. The numbers of the last changes go into the frame, whose kit holds them against what the page's lists show and reads again what is behind. `opened` is the number with which the page opened the tool: a higher one says that the owner has changed the tool since. */
  told(news: AnoCloudToolNews, opened: number): void {
    if (this.closed || this.cloud === null) return;
    // Not merely another number: an answer that was asked for before the owner's change can come after the page has opened the changed tool.
    if (news.toolChanges > opened) this.toolWasChanged();
    else this.post({ kind: 'news', entries: news.entriesChange, documents: news.documentsChange });
  }

  /** The owner has changed the tool since this page opened it: every press of the page is refused from now on, and the wallet offers to open the tool again. */
  private toolWasChanged(): void {
    if (this.cloud === null || this.toolChanged || this.closed) return;
    this.toolChanged = true;
    this.owner.changed();
  }

  /** Before the tool is opened again because its owner has changed it: sends what is unsent of the typed words, and waits until it has arrived, TYPED_ARRIVE_MS at the most. So what this person typed stands in every box that the changed tool still has. */
  async typedArrive(): Promise<void> {
    for (const place of this.typedPlaces.values()) {
      if (place.timer !== null) clearTimeout(place.timer);
      place.timer = null;
      if (place.held || place.since === null) continue;
      place.since = null;
      this.typedSend(place, place.now);
    }
    await Promise.race([Promise.all([...this.typedPlaces.values()].map((place) => place.idle)), new Promise((resolve) => setTimeout(resolve, TYPED_ARRIVE_MS))]);
  }

  // --- the wallet's line ----------------------------------------------------------

  /** Shows the line: what the kit last named, in the wallet's own words, or, while requests of the frame wait for the next minute, the ring with the sentence that the tool is asking too fast. */
  private showLine(): void {
    if (this.closed) return;
    this.owner.line(this.waiting > 0 ? { kind: 'working', text: this.owner.words().anotools.tooFast(this.typeName) } : this.kitLine);
  }

  /**
   * What the kit named for the line, in the wallet's own words: null for
   * nothing, and for anything that is not in its form. The kit names the
   * ring, with the words on a web search beside it by their key; a
   * sentence by its key in the two lists below, whose only parameters
   * are two whole numbers, `n` and `gone`, and, for the sentence of a box
   * that is not filled in right, a field's name, whose label is taken from
   * the wallet's own copy of the tool; or the call whose answer this file
   * received itself and picked the sentence for (said). Under the
   * sentence that a layout is made stands what the AI model wrote about
   * a thing that it left out, from the stream of that call as this file
   * read it. A key that is in neither list shows nothing.
   */
  private worded(line: unknown): ToolLine | null {
    if (typeof line !== 'object' || line === null) return null;
    const { kind, key, n, gone, field, call } = line as Record<string, unknown>;
    const words = this.owner.words().anotools;
    if (kind === 'working') return key === 'searching' ? { kind: 'working', text: words.searching } : { kind: 'working' };
    const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= LINE_NUMBER_MAX ? value : null);
    const count = whole(n);
    const of = typeof call === 'number' ? this.said.get(call) : undefined;
    if (kind === 'done') {
      switch (key) {
        case 'saved':
          return { kind: 'done', text: words.saved };
        case 'changed':
          return count === null ? null : { kind: 'done', text: words.changed(count) };
        case 'deleted':
          return count === null ? null : { kind: 'done', text: words.deleted(count) };
        case 'keeperMade':
          return { kind: 'done', text: words.keeperMade };
        case 'keeperAlready':
          return { kind: 'done', text: words.keeperAlready };
        case 'filled':
          return { kind: 'done', text: words.filled };
        case 'documentMade':
          return { kind: 'done', text: words.documentMade };
        case 'documentDeleted':
          return { kind: 'done', text: words.documentDeleted };
        case 'layoutMade':
          return of === undefined || of.note === '' ? { kind: 'done', text: words.layoutMade } : { kind: 'done', text: words.layoutMade, note: of.note };
        case 'pictureSaved':
          return { kind: 'done', text: words.pictureSaved };
        default:
          return null;
      }
    }
    if (kind !== 'failed') return null;
    if (key === undefined) return of?.line ?? null;
    switch (key) {
      case 'failed':
        return this.failed(words.failed);
      case 'boxMarked':
        return this.failed(words.boxMarked);
      case 'nothing':
        return this.failed(words.nothing);
      case 'noneTicked':
        return this.failed(words.noneTicked);
      case 'onlyYours':
        return this.failed(this.owner.words().anocloudtools.onlyYours);
      case 'changeBehind':
        return this.failed(this.owner.words().anocloudtools.changeBehind(count ?? 1));
      case 'deleteBehind':
        return this.failed(this.owner.words().anocloudtools.deleteBehind(count ?? 1));
      case 'goneFromList':
        return this.failed(this.owner.words().anocloudtools.goneFromList(count ?? 1, whole(gone) ?? 1));
      case 'ticksGone':
        return this.failed(this.owner.words().anocloudtools.ticksGone(count ?? 1));
      case 'tooManyTicked':
        return count === null ? null : this.failed(words.tooManyTicked(grouped(count), grouped(PRESS_ENTRIES_MAX)));
      case 'noPhoto':
        return this.failed(words.noPhoto);
      case 'pickPhoto':
        return this.failed(words.pickPhoto);
      case 'noneFit':
        return this.failed(words.noneFit);
      case 'answerCut':
        return this.failed(words.answerCut);
      case 'modelBusy':
        return this.failed(words.modelBusy);
      case 'declined':
        return this.failed(words.declined);
      case 'answerLong':
        return this.failed(words.answerLong);
      case 'answerLongBoxes':
        return this.failed(words.answerLongBoxes);
      case 'titleFirst':
        return this.failed(words.titleFirst);
      case 'describeFirst':
        return this.failed(words.describeFirst);
      case 'nameFirst':
        return this.failed(words.nameFirst);
      case 'layoutFailed':
        return this.failed(words.layoutFailed);
      case 'boxRefused': {
        const labelled = typeof field === 'string' ? this.tool.fields.find((one) => one.name === field) : undefined;
        return labelled === undefined ? null : this.failed(words.boxRefused(labelled.label));
      }
      default:
        return null;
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
    if (res.status === 409 && reason === 'tool is full') {
      const { megabytes } = res.body as { megabytes?: unknown };
      return this.failed(words.anotools.full(this.typeName, typeof megabytes === 'number' ? megabytes : TOOL_MEGABYTES_MAX));
    }
    // The tool was deleted while its page stood open, in this wallet or by a request that was on its way. An anoCloudTool also ends for somebody who was taken out of it.
    if (res.status === 404 && reason === 'tool not found') return this.failed(this.cloud === null ? words.anotools.notYours : words.anocloudtools.out);
    // The owner of an anoCloudTool has changed it since this page opened it.
    if (this.cloud !== null && res.status === 409 && reason === 'tool changed') {
      this.toolWasChanged();
      return this.failed(words.anocloudtools.toolChanged(this.cloud.owner));
    }
    // The picture check stopped a photo, or a picture of the tool's own, of an anoCloudTool. The rules sexual, violence and hate have a sentence of their own; every other rule gets the general one, which names no reason.
    if (res.status === 422 && reason.startsWith(PICTURE_STOPPED)) {
      const rule = reason.slice(PICTURE_STOPPED.length);
      const stopped = words.chatRoom;
      return this.failed(rule === 'sexual' ? stopped.pictureStoppedSexual : rule === 'violence' ? stopped.pictureStoppedViolence : rule === 'hate' ? stopped.pictureStoppedHate : stopped.pictureStopped);
    }
    // A picture that the masterpod refuses for what it is: no JPEG, PNG or WebP by its first bytes; more bytes or more pixels than it takes; or a file that could not be read as a picture, by the masterpod, which reads its header, or by the server that draws it.
    if (res.status === 400 && reason === 'wrong photo kind') return this.failed(words.keepers.wrongKind);
    if (res.status === 413 && reason === 'photo too large') return this.failed(this.tooLarge());
    if (res.status === 400 && reason === 'photo unreadable') return this.failed(words.keepers.unreadable);
    if (res.status === 429 && (reason === 'too many photos today' || reason === 'too many keepers today')) {
      const { nextAt, perDay } = res.body as { nextAt?: unknown; perDay?: unknown };
      const limit = (fallback: number) => (typeof perDay === 'number' ? perDay : fallback);
      return this.failed(withWhen(reason === 'too many photos today' ? words.anotools.photosLimit(limit(PHOTOS_PER_DAY)) : words.keepers.limitReached(limit(KEEPERS_PER_DAY)), nextAt, words));
    }
    return this.failed(words.anotools.failed);
  }

  /** The sentence of a photo that is too large, with the masterpod's two limits in megabytes of 1,048,576 bytes and in megapixels. */
  private tooLarge(): string {
    const most = this.owner.maxPhoto();
    return this.owner.words().keepers.tooLarge(Math.floor(most.bytes / 1_048_576), Math.floor(most.pixels / 1_000_000));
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

  /** The sentence for a press of "Make a document" that the masterpod refused: a title that is too long (the kit asks for a title itself, so a refused title is a long one), a text that is too long for one document, a tool that holds its documents, and a layout that the tool no longer has. Everything else as every press (refused). */
  private documentNotMade(res: ApiResponse<unknown>): ToolLine {
    const words = this.owner.words().anotools;
    const reason = errorOf(res);
    if (res.status === 400 && reason === 'invalid title') return this.failed(words.titleLong);
    if (res.status === 400 && reason === 'document too long') return this.failed(words.textLong);
    if (res.status === 409 && reason === 'too many documents') return this.failed(words.documentsFull(this.typeName, grouped(TOOL_DOCUMENTS_MAX)));
    if (res.status === 404 && reason === 'layout not found') return this.failed(words.layoutGone(this.typeName));
    return this.refused(res);
  }

  // --- the count ------------------------------------------------------------------

  /**
   * Counts one request of the frame. REQUESTS_PER_MINUTE in one minute
   * of the clock are sent on at once (true). One beyond that waits
   * until the next minute begins, and the line says while requests wait
   * that the tool is asking too fast. At most as many wait as a minute
   * takes: one beyond those is refused at once (false), so that a flood
   * of messages fills neither the masterpod nor this page's memory.
   * False also when the page of the tool was left meanwhile.
   */
  private async counted(): Promise<boolean> {
    let waits = false;
    for (;;) {
      if (this.closed) return false;
      const now = Math.floor(Date.now() / 60_000);
      if (now !== this.minute) {
        this.minute = now;
        this.sentOn = 0;
      }
      if (this.sentOn < REQUESTS_PER_MINUTE) {
        this.sentOn += 1;
        if (waits) {
          this.waiting -= 1;
          if (this.waiting === 0) this.showLine();
        }
        return true;
      }
      if (!waits) {
        if (this.waiting >= REQUESTS_PER_MINUTE) return false;
        waits = true;
        this.waiting += 1;
        if (this.waiting === 1) this.showLine();
      }
      await new Promise((resolve) => setTimeout(resolve, (this.minute + 1) * 60_000 - Date.now() + 20));
    }
  }

  // --- a call of the kit ----------------------------------------------------------

  /** Keeps the sentence that this file picked for a call that failed, and what an AI model wrote about a new layout, for the kit to name by the call. Only the newest SAID_KEPT are kept. */
  private keep(id: number, line: ToolLine | null, note = ''): void {
    this.said.delete(id);
    this.said.set(id, { line, note });
    if (this.said.size > SAID_KEPT) {
      const oldest = this.said.keys().next();
      if (!oldest.done) this.said.delete(oldest.value);
    }
  }

  /** Answers a call with what the masterpod answered, and keeps the sentence of an answer that says no. */
  private answer(id: number, res: ApiResponse<unknown>, line: ToolLine | null, more: Partial<CallAnswer> = {}): void {
    if (!res.ok) this.keep(id, line);
    this.post({ kind: 'answer', id, res: { ok: res.ok, status: res.status, body: res.body, ...more } });
  }

  /** Answers a call with an outcome of this file's own, with nothing sent to the masterpod's anoSkill, and keeps its sentence: none after a no in the wallet's box, the sentence of a wallet that does not hold the anoPod encryption key, the sentence of a photo that the browser cannot draw, of a file that is no JPEG, PNG or WebP, of a photo that is too large, and for everything else that this did not work. */
  private refuse(id: number, own: OwnOutcome): void {
    const words = this.owner.words();
    const sentence = own === 'nokey' ? words.common.noKeyInRamSentence : own === 'unreadable' ? words.camera.unreadable : own === 'wrongkind' ? words.keepers.wrongKind : own === 'toolarge' ? this.tooLarge() : words.anotools.failed;
    this.keep(id, own === 'cancelled' ? null : this.failed(sentence));
    this.post({ kind: 'answer', id, res: { ok: false, status: 0, body: null, own } });
  }

  /** Opens a box of the wallet's own that asks the member, and gives their answer. While another box of the wallet's own is open for this tool, none is opened, and the answer is no. */
  private async asks(open: () => Promise<boolean>): Promise<boolean> {
    if (this.boxOpen || this.closed) return false;
    this.boxOpen = true;
    try {
      return (await open()) && !this.closed;
    } catch {
      return false;
    } finally {
      this.boxOpen = false;
    }
  }

  /** One call of the kit: held to its form, counted, done, and answered once. A call whose id is no whole number cannot be answered and is dropped. */
  private async called(message: Record<string, unknown>): Promise<void> {
    const id = message['id'];
    if (typeof id !== 'number' || !Number.isSafeInteger(id)) return;
    try {
      switch (message['what']) {
        case 'press':
        case 'ask':
          await this.pressed(id, message['what'] === 'ask', message);
          return;
        case 'pictures':
          await this.picturesAsked(id, message);
          return;
        case 'ownPictures':
          await this.ownPicturesAsked(id);
          return;
        case 'layoutNames':
          await this.layoutNamesAsked(id);
          return;
        default:
          this.refuse(id, 'shape');
      }
    } catch {
      // A request that threw is a request that got no answer.
      if (!this.closed) this.answer(id, NO_ANSWER, this.failed(this.owner.words().anotools.failed));
    }
  }

  /**
   * A press of a row, or a question through one. The row is looked up in
   * the wallet's own copy of the tool, by a name in the form of a row's
   * name, and the call has to be of the kind of that row's anoSkill.
   * What the press carries is held to its form, and the request is built
   * from the named keys that the anoSkill takes: the tool's id and key
   * are added by the page's services, never taken from the message.
   */
  private async pressed(id: number, asks: boolean, message: Record<string, unknown>): Promise<void> {
    const name = message['button'];
    const row = typeof name === 'string' && BUTTON_NAME.test(name) ? this.rows.get(name) : undefined;
    const taken = takenOf(message['taken']);
    if (row === undefined || taken === null || !(asks ? ASKS : PRESSES).has(row.skill)) return this.refuse(id, 'shape');
    const { plain, photo } = taken;
    switch (row.skill) {
      case 'save_entry': {
        const entryId = plain['entryId'];
        if (!isId(entryId)) return this.refuse(id, 'shape');
        if (!(await this.counted())) return this.refuse(id, 'toofast');
        return this.saved(id, row, entryId, plain['values'], photo);
      }
      case 'find_entries': {
        if (!(await this.counted())) return this.refuse(id, 'toofast');
        return this.sent(id, row, named(plain, ['filter', 'offset', 'kinds', 'today', 'search']));
      }
      case 'change_entries': {
        const entryIds = idsOf(plain['entryIds'], 1, PRESS_ENTRIES_MAX);
        if (entryIds === null) return this.refuse(id, 'shape');
        // In an anoCloudTool the press names what the page shows of each entry, and a change has an id.
        const shown = this.cloud === null ? null : numbersOf(plain['shown'], entryIds.length);
        const changeId = plain['changeId'];
        if (this.cloud !== null && (shown === null || (row.delete !== true && !isId(changeId)))) return this.refuse(id, 'shape');
        if (!(await this.counted())) return this.refuse(id, 'toofast');
        if (row.delete !== true) return this.sent(id, row, { entryIds, values: plain['values'], ...(shown === null ? {} : { shown, changeId }) });
        // The wallet's own box asks before a delete, whatever the frame says.
        if (!(await this.asks(() => this.owner.confirmDelete(entryIds.length)))) return this.refuse(id, 'cancelled');
        // The ring starts here, after the member's yes, and goes when the press has ended: the line is then what the kit last named, and the kit names the press's sentence next, unless the press was a script's own.
        this.owner.line({ kind: 'working' });
        await this.sent(id, row, { entryIds, ...(shown === null ? {} : { shown }) });
        this.showLine();
        return;
      }
      case 'make_keeper': {
        const entryId = plain['entryId'];
        if (!isId(entryId)) return this.refuse(id, 'shape');
        if (!(await this.counted())) return this.refuse(id, 'toofast');
        return this.kept(id, row, entryId);
      }
      case 'make_document': {
        const documentId = plain['documentId'];
        const entryIds = idsOf(plain['entryIds'], 0, PRESS_ENTRIES_MAX);
        if (!isId(documentId) || entryIds === null) return this.refuse(id, 'shape');
        if (!(await this.counted())) return this.refuse(id, 'toofast');
        return this.documentMade(id, row, { documentId, entryIds, ...named(plain, ['boxes', 'layout']) });
      }
      case 'list_documents': {
        if (!(await this.counted())) return this.refuse(id, 'toofast');
        return this.sent(id, row, named(plain, ['offset']));
      }
      case 'save_picture': {
        if (photo === null) return this.refuse(id, 'shape');
        if (!(await this.counted())) return this.refuse(id, 'toofast');
        return this.pictureSaved(id, row, photo);
      }
      case 'make_layout': {
        if (!(await this.counted())) return this.refuse(id, 'toofast');
        return this.layoutMade(id, row, named(plain, ['values', 'names']));
      }
      default: {
        const entryId = plain['entryId'];
        if (entryId !== undefined && !isId(entryId)) return this.refuse(id, 'shape');
        if (!(await this.counted())) return this.refuse(id, 'toofast');
        return this.question(id, row, plain['values'], isId(entryId) ? entryId : null, photo);
      }
    }
  }

  /** Sends one press through the page's service, with the picture that travels beside it when there is one. A press that throws is a press that got no answer; null is a wallet that does not hold the anoPod encryption key. */
  private async press(row: AnoToolButton, carried: Record<string, unknown>, picture?: Blob): Promise<ApiResponse<unknown> | null> {
    try {
      return await this.owner.press(row.name, carried, picture);
    } catch {
      return NO_ANSWER;
    }
  }

  /** A press that needs nothing but to be sent: its answer goes back as it came. */
  private async sent(id: number, row: AnoToolButton, carried: Record<string, unknown>): Promise<void> {
    const res = await this.press(row, carried);
    if (this.closed) return;
    if (res === null) return this.refuse(id, 'nokey');
    this.answer(id, res, this.refused(res));
  }

  /**
   * "Save an entry". When a photo came with the press, the page's service
   * makes it ready before anything is sent: the day, the time and the
   * place are read from its file, and what travels is the file as it is
   * for a tool that keeps the full photo, and one drawing of 720 pixels
   * for every other tool. A file that is no JPEG, PNG or WebP, one with
   * more bytes than the masterpod takes, and one that the browser cannot
   * draw is not sent. The masterpod
   * deletes the typed words of the row's form in the save's own
   * transaction, unless the row keeps its form, so no save of that
   * form's typed words is under way while the press goes out, and none
   * goes out during it (typedHold, typedRelease). After the masterpod's
   * yes the picture that the wallet drew is held under the entry's id
   * and goes back with the answer, as bytes, so that the kit's lists
   * show it and nothing is asked for. A tool that keeps the full photo
   * has no such drawing: the kit's lists ask for the entry's small
   * picture, as for every entry whose picture this file does not hold.
   */
  private async saved(id: number, row: AnoToolButton, entryId: string, values: unknown, file: Blob | null): Promise<void> {
    let made: { photo: AnoToolPhoto; picture: Blob; small: Blob | null } | null = null;
    if (file !== null) {
      let ready: { photo: AnoToolPhoto; picture: Blob; small: Blob | null } | { refused: PictureRefused };
      try {
        ready = await this.owner.photo(file);
      } catch {
        ready = { refused: 'undrawable' };
      }
      if (this.closed) return;
      if ('refused' in ready) return this.refuse(id, NOT_SENT[ready.refused]);
      made = ready;
    }
    const typed = this.typedOf(row.form, null);
    await this.typedHold(typed);
    let after: TypedAfter = 'stands';
    let res: ApiResponse<unknown> | null = NO_ANSWER;
    try {
      res = this.closed ? NO_ANSWER : made === null ? await this.press(row, { entryId, values }) : await this.press(row, { entryId, values, photo: made.photo }, made.picture);
      // With a 201 the masterpod deleted the form's typed words in the save's own transaction. A 200 is its answer for an entry that an earlier arrival of this press saved: it deleted nothing this time.
      if (res !== null && res.ok && row.keeps_form !== true) after = res.status === 201 ? 'deleted' : 'emptied';
    } finally {
      this.typedRelease(typed, after);
    }
    if (this.closed) return;
    if (res === null) return this.refuse(id, 'nokey');
    // Held for an entry that this press made (201). A 200 is the masterpod's answer for an id that it has already, and the frame names the id: the picture of this press may not be that entry's.
    const small = made === null ? null : made.small;
    if (res.ok && res.status === 201 && small !== null && !this.small.has(entryId)) this.small.set(entryId, small);
    this.answer(id, res, this.refused(res), res.ok && small !== null ? { small } : {});
  }

  /** "Make it a keeper". The wallet's own box asks first, whatever the frame says. Then the heads of the photo's sizes are read, the key of each size is worked out from its head, and the press carries those keys: with them the masterpod opens that one photo and saves it as a keeper. The keys are not held after the press, and none reaches the frame. */
  private async kept(id: number, row: AnoToolButton, entryId: string): Promise<void> {
    if (!(await this.asks(() => this.owner.confirmKeeper()))) return this.refuse(id, 'cancelled');
    // The ring starts here, after the member's yes, and goes when the press has ended (the delete above says why).
    this.owner.line({ kind: 'working' });
    try {
      const found = await this.owner.photoKeys(entryId);
      if (this.closed) return;
      if (!found.res.ok) return this.answer(id, found.res, this.refused(found.res));
      // The entry is gone, or its photo's file is not there to read.
      if (found.keys === null) return this.refuse(id, 'nokeys');
      const res = await this.press(row, { entryId, keys: found.keys });
      if (this.closed) return;
      if (res === null) return this.refuse(id, 'nokey');
      if (res.ok) this.owner.keeperMade();
      this.answer(id, res, this.refused(res));
    } finally {
      this.showLine();
    }
  }

  /** "Make a document". The masterpod deletes the typed words of the row's form and of its list in the press's own transaction, unless the row keeps its form, so no save of their typed words is under way while the press goes out, and none goes out during it. */
  private async documentMade(id: number, row: AnoToolButton, carried: Record<string, unknown>): Promise<void> {
    const typed = this.typedOf(row.form, row.list);
    await this.typedHold(typed);
    let after: TypedAfter = 'stands';
    let res: ApiResponse<unknown> | null = NO_ANSWER;
    try {
      res = this.closed ? NO_ANSWER : await this.press(row, carried);
      // With a 201 the masterpod deleted the typed words of the form and of the list in the press's own transaction. A 200 is its answer for a document that an earlier arrival of this press made: it deleted nothing this time.
      if (res !== null && res.ok && row.keeps_form !== true) after = res.status === 201 ? 'deleted' : 'emptied';
    } finally {
      this.typedRelease(typed, after);
    }
    if (this.closed) return;
    if (res === null) return this.refuse(id, 'nokey');
    this.answer(id, res, this.documentNotMade(res));
  }

  /** "Save a picture". The file is drawn anew once, at 720 pixels, and the press carries that drawing as bytes and no tool's key; a file that is no JPEG, PNG or WebP, and one that the browser cannot draw, is not sent. After the masterpod's yes the drawing is held under the picture's name until the masterpod's own small picture comes, and goes back with the answer, as bytes; the head of the picture before is of no use any more. */
  private async pictureSaved(id: number, row: AnoToolButton, file: Blob): Promise<void> {
    let ready: { picture: Blob } | { refused: PictureRefused };
    try {
      ready = await this.owner.ownPicture(file);
    } catch {
      ready = { refused: 'undrawable' };
    }
    if (this.closed) return;
    if ('refused' in ready) return this.refuse(id, NOT_SENT[ready.refused]);
    const made = { small: ready.picture };
    let res: ApiResponse<unknown>;
    try {
      res = await this.owner.savePicture(row.name, ready.picture);
    } catch {
      res = NO_ANSWER;
    }
    if (this.closed) return;
    if (!res.ok) return this.answer(id, res, res.status === 409 && errorOf(res) === 'too many pictures' ? this.failed(this.owner.words().anotools.picturesFull(this.typeName, TOOL_PICTURES_MAX)) : this.refused(res));
    // The masterpod has a picture now whose head this file does not hold.
    this.picturesRead = false;
    const answered = (res.body as { name?: unknown } | null)?.name;
    const name = typeof answered === 'string' && answered !== '' ? answered : row.picture;
    if (name !== null) {
      this.forget(this.toolPictures.get(name)?.small ?? null);
      this.toolPictures.set(name, { small: made.small, head: null });
    }
    this.answer(id, res, null, { small: made.small });
  }

  /**
   * "Ask the small model" and "Ask the large model". For a row whose
   * with_photo is true, one photo goes along: the file that came with
   * the call, drawn anew as one picture, which travels as bytes beside
   * the signed request, or the saved photo of the entry
   * that the call names, of which the heads of its sizes are read and
   * the key of the 720-pixel size worked out. The answer is a stream of
   * lines, and each line goes into the frame as it arrives.
   */
  private async question(id: number, row: AnoToolButton, values: unknown, entryId: string | null, file: Blob | null): Promise<void> {
    const carried: Record<string, unknown> = { values };
    let picture: Blob | undefined;
    if (row.with_photo && entryId !== null) {
      const found = await this.owner.photoKeys(entryId);
      if (this.closed) return;
      if (!found.res.ok) return this.answer(id, found.res, this.refused(found.res));
      // The entry is gone, or its photo's file is not there to read.
      if (found.keys === null || found.keys.length < 2) return this.refuse(id, 'nokeys');
      carried['entryId'] = entryId;
      carried['photoKey'] = found.keys[1];
    } else if (row.with_photo && file !== null) {
      let ready: { picture: Blob } | { refused: PictureRefused };
      try {
        ready = await this.owner.picture(file);
      } catch {
        ready = { refused: 'undrawable' };
      }
      if (this.closed) return;
      if ('refused' in ready) return this.refuse(id, NOT_SENT[ready.refused]);
      picture = ready.picture;
    }
    const res = await this.owner.ask(row.name, carried, (line) => this.post({ kind: 'line', id, line }), picture);
    if (this.closed) return;
    this.answer(id, res, this.questionRefused(res, row));
  }

  /** "Make a layout". The answer is a stream of lines, as a question's is, and each goes into the frame as it arrives. What the AI model wrote about a thing that it left out stands in the last line: this file keeps it from the stream that it reads itself, for the sentence that the layout is made. A refusal for the two texts together says that the description is too long when it is longer than the masterpod takes. */
  private async layoutMade(id: number, row: AnoToolButton, carried: Record<string, unknown>): Promise<void> {
    let note = '';
    const res = await this.owner.ask(row.name, carried, (line) => {
      const last = line as { done?: unknown; note?: unknown } | null;
      if (typeof last === 'object' && last !== null && last.done === true && typeof last.note === 'string') note = last.note.trim();
      this.post({ kind: 'line', id, line });
    });
    if (this.closed) return;
    if (res.ok) {
      this.keep(id, null, note);
      return this.answer(id, res, null);
    }
    const words = this.owner.words().anotools;
    const reason = errorOf(res);
    const description = (carried['values'] as { description?: unknown } | null)?.description;
    if (res.status === 400 && reason === 'invalid values' && typeof description === 'string' && Array.from(description).length > DESCRIPTION_MAX_CHARS) return this.answer(id, res, this.failed(words.descriptionLong));
    if (res.status === 409 && reason === 'too many layouts') return this.answer(id, res, this.failed(words.layoutsFull(this.typeName, TOOL_LAYOUTS_MAX)));
    this.answer(id, res, this.questionRefused(res, row));
  }

  // --- the pictures ---------------------------------------------------------------

  /** The address of a picture that this file holds, for the wallet's own page: made once for each picture, and handed back to the browser by `close`, or when the picture is replaced. */
  private addressOf(picture: Blob): string {
    let address = this.addresses.get(picture);
    if (address === undefined) {
      address = URL.createObjectURL(picture);
      this.addresses.set(picture, address);
    }
    return address;
  }

  /** A picture that this file no longer holds: an address that was made for it goes back to the browser. */
  private forget(picture: Blob | null): void {
    const address = picture === null ? undefined : this.addresses.get(picture);
    if (picture === null || address === undefined) return;
    URL.revokeObjectURL(address);
    this.addresses.delete(picture);
  }

  /** The sentence for a request for pictures that failed. Null for the two answers that say the request itself was shaped wrong: the pictures stay empty then, and nothing is said. */
  private picturesRefused(res: ApiResponse<unknown>): ToolLine | null {
    const reason = errorOf(res);
    return res.status === 400 && (reason === 'invalid entryIds' || reason === 'invalid size') ? null : this.refused(res);
  }

  /**
   * One size of the photos of some entries, opened, as far as this file
   * does not hold them: asked of the masterpod, opened with the pod's
   * own key by the page's service, and held from then on. Returns the
   * answer to the request, or null when nothing had to be asked for or
   * the request said yes. An entry whose small picture did not come or
   * did not open is not asked for again while the page stands.
   * `documentId` names the document of an anoCloudTool whose photos they
   * are: a document can hold photos of entries that the lists do not show
   * this person, which the masterpod hands out for the document alone.
   */
  private async fetchPictures(entryIds: string[], size: AnoToolPhotoSize, documentId: string | null = null): Promise<ApiResponse<unknown> | null> {
    const held = size === 'medium' ? this.medium : this.small;
    const wanted = entryIds.filter((entryId) => !held.has(entryId) && !(size === 'thumbnail' && documentId === null && this.without.has(entryId)));
    if (wanted.length === 0) return null;
    let got: { res: ApiResponse<unknown>; opened: { entryId: string; picture: Blob | null }[] | null };
    try {
      got = await this.owner.pictures(wanted, size, documentId);
    } catch {
      got = { res: NO_ANSWER, opened: null };
    }
    if (got.opened === null) return got.res.ok ? NO_ANSWER : got.res;
    for (const one of got.opened) {
      if (one.picture === null) {
        if (size === 'thumbnail' && documentId === null) this.without.add(one.entryId);
      } else if (!this.closed && !held.has(one.entryId)) {
        held.set(one.entryId, one.picture);
      }
    }
    return null;
  }

  /** The kit asks for one size of the photos of up to 30 entries, and gets each as bytes: the ones that this file holds at once, and the others asked for first. The picture of 720 pixels is asked for one entry at a time. */
  private async picturesAsked(id: number, message: Record<string, unknown>): Promise<void> {
    const size: AnoToolPhotoSize | null = message['size'] === 'medium' ? 'medium' : message['size'] === 'thumbnail' ? 'thumbnail' : null;
    const entryIds = idsOf(message['entryIds'], 1, size === 'medium' ? 1 : PICTURES_AT_A_TIME);
    if (size === null || entryIds === null) return this.refuse(id, 'shape');
    if (!(await this.counted())) return this.refuse(id, 'toofast');
    const failed = await this.fetchPictures(entryIds, size);
    if (this.closed) return;
    if (failed !== null) return this.answer(id, failed, this.picturesRefused(failed), { pictures: null });
    const held = size === 'medium' ? this.medium : this.small;
    this.answer(id, { ok: true, status: 200, body: null }, null, { pictures: entryIds.map((entryId) => ({ entryId, picture: held.get(entryId) ?? null })) });
  }

  /**
   * Reads the pictures of the tool's own and holds each under its name:
   * the small picture as bytes, and the head of the 720-pixel size. A
   * picture whose small size did not come or did not open keeps the
   * small picture that stood under its name, which is the one that was
   * drawn for an upload. Returns the answer of a request that failed,
   * or null.
   */
  private async readPictures(): Promise<ApiResponse<unknown> | null> {
    let got: { res: ApiResponse<unknown>; pictures: OwnPicture[] | null };
    try {
      got = await this.owner.ownPictures();
    } catch {
      return NO_ANSWER;
    }
    if (this.closed) return null;
    if (got.pictures === null) return got.res.ok ? NO_ANSWER : got.res;
    for (const one of got.pictures) {
      const held = this.toolPictures.get(one.name);
      if (one.small !== null && held !== undefined && held.small !== one.small) this.forget(held.small);
      this.toolPictures.set(one.name, { small: one.small ?? held?.small ?? null, head: one.head });
    }
    this.picturesRead = true;
    return null;
  }

  /** The kit asks for the pictures of the tool's own, and gets each small picture as bytes, under its name. They are read from the masterpod unless this file holds them as the masterpod has them. The heads stay here. */
  private async ownPicturesAsked(id: number): Promise<void> {
    if (!(await this.counted())) return this.refuse(id, 'toofast');
    const failed = this.picturesRead ? null : await this.readPictures();
    if (this.closed) return;
    if (failed !== null) return this.answer(id, failed, this.refused(failed), { pictures: null });
    this.answer(id, { ok: true, status: 200, body: null }, null, { pictures: [...this.toolPictures].map(([name, picture]) => ({ name, picture: picture.small })) });
  }

  /** The kit asks for the names of the tool's layouts as the masterpod has them now. */
  private async layoutNamesAsked(id: number): Promise<void> {
    if (!(await this.counted())) return this.refuse(id, 'toofast');
    let names: string[] | null;
    try {
      names = await this.owner.layoutNames();
    } catch {
      names = null;
    }
    if (this.closed) return;
    if (names === null) return this.answer(id, NO_ANSWER, null, { names: null });
    this.answer(id, { ok: true, status: 200, body: null }, null, { names });
  }

  // --- the boxes for one photo and for one document -------------------------------

  /**
   * The kit asks for the wallet's own box for one photo, or for one
   * document, by the entry's or the document's id. It is counted as a
   * request. While a box of the wallet's own is open for this tool,
   * none is opened. When the box for a document has closed, the kit is
   * told how it ended, and it is told so at once for a box that was not
   * opened.
   */
  private async shown(message: Record<string, unknown>): Promise<void> {
    const what = message['what'];
    const id = message['id'];
    if (what !== 'photo' && what !== 'document') return;
    let ended: DocumentClosed = null;
    if (isId(id) && !this.boxOpen && !this.closed) {
      this.boxOpen = true;
      try {
        if (await this.counted()) {
          if (what === 'photo') await this.owner.showPhoto(this.mediumOf(id));
          else ended = await this.openDocument(id);
        }
      } catch {
        ended = null;
      } finally {
        this.boxOpen = false;
      }
    }
    if (what === 'document') this.post({ kind: 'document', documentId: isId(id) ? id : null, ended });
  }

  /**
   * An entry's picture of 720 pixels, for the box for one photo, as an
   * address of the browser's own: asked for at the first tap on that
   * entry's small picture, opened, and held while the page stands. Null
   * when it did not come or did not open. When the request itself
   * failed, the line says the sentence of that failure, unless a press
   * is under way, whose ring stays.
   */
  private async mediumOf(entryId: string): Promise<string | null> {
    const failed = await this.fetchPictures([entryId], 'medium');
    if (this.closed) return null;
    if (failed !== null) {
      const line = this.picturesRefused(failed);
      if (line !== null && this.kitLine?.kind !== 'working') this.owner.line(line);
      return null;
    }
    const picture = this.medium.get(entryId);
    return picture === undefined ? null : this.addressOf(picture);
  }

  /**
   * Opens the wallet's own box for one document, and waits until it has
   * closed. The box is handed what it does with the document
   * (DocumentBox), each as a call into this file: nothing of it is
   * asked of the frame.
   *
   * A layout that names a picture of the tool's own needs the tool's
   * pictures. While this file does not hold them as the masterpod has
   * them (picturesRead), they are asked for before the document is
   * shown, and again before a download; a download whose pictures did
   * not come is not asked for, and the box says that the Word file
   * could not be made.
   */
  private async openDocument(documentId: string): Promise<DocumentClosed> {
    return this.owner.showDocument({
      typeName: this.typeName,
      read: async () => {
        const res = await this.owner.document(documentId);
        if (res !== null && res.ok && !this.closed && !this.picturesRead && picturesNamed(typeof res.body?.layout?.html === 'string' ? res.body.layout.html : '').length > 0) await this.readPictures();
        return res;
      },
      frame: (place, document) => new DocumentFrame(place, document, this.tool.fields, new Map([...this.toolPictures].flatMap(([name, picture]): [string, string][] => (picture.small === null ? [] : [[name, this.addressOf(picture.small)]]))), this.owner.tag()),
      pictures: (document, frame) => this.documentPictures(document, frame),
      download: async (document) => {
        if (!this.picturesRead && picturesNamed(document.layout.html).length > 0) {
          await this.readPictures();
          if (!this.picturesRead) return { res: NO_ANSWER, file: null };
        }
        return this.owner.download(documentId, [...new Set(document.entries.filter((entry) => entry.photo === true).map((entry) => entry.entryId))], this.headsNamed(document.layout.html));
      },
      mayDelete: (document) => this.cloud === null || this.cloud.mine || document.savedBy === this.cloud.me,
      remove: () => this.owner.deleteDocument(documentId),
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
   * frame: the ones that this file holds at once, and the others asked
   * for, 30 in a request at the most, opened and held from then on.
   * False when a picture did not come or did not open, or a request
   * failed, and when the layout names a picture of the tool's own while
   * the tool's pictures did not come: the box then says so.
   */
  private async documentPictures(document: AnoToolDocument, frame: DocumentFrame): Promise<boolean> {
    let all = this.picturesRead || picturesNamed(typeof document.layout?.html === 'string' ? document.layout.html : '').length === 0;
    const entryIds = [...new Set(document.entries.filter((entry) => entry.photo === true).map((entry) => entry.entryId))];
    const put = (entryId: string): boolean => {
      const picture = this.small.get(entryId);
      if (picture !== undefined && !this.closed) frame.photo(entryId, this.addressOf(picture));
      return picture !== undefined;
    };
    const wanted = entryIds.filter((entryId) => !put(entryId));
    for (let from = 0; from < wanted.length; from += PICTURES_AT_A_TIME) {
      const some = wanted.slice(from, from + PICTURES_AT_A_TIME);
      if (this.closed || (await this.fetchPictures(some, 'thumbnail', this.cloud === null ? null : document.documentId)) !== null) all = false;
      for (const entryId of some) {
        if (!put(entryId)) all = false;
      }
    }
    return all;
  }

  // --- typed words ----------------------------------------------------------------

  /** One form or list whose typed words are saved, as this file holds it: made when the kit first speaks of it, or when a press names it, with what the masterpod holds for it as it came with the tool. */
  private typedPlace(kind: 'form' | 'list', name: string): TypedPlace {
    const key = `${kind} ${name}`;
    let place = this.typedPlaces.get(key);
    if (place === undefined) {
      const came = this.typedCame.get(key) ?? null;
      place = { kind, name, sent: came, now: came, since: null, timer: null, next: undefined, sending: false, idle: Promise.resolve(), held: false, emptying: false, left: null };
      this.typedPlaces.set(key, place);
    }
    return place;
  }

  /** The typed words of a row's form and, for a row that makes documents, of its list. */
  private typedOf(form: string | null, list: string | null): TypedPlace[] {
    return [form === null ? null : this.typedPlace('form', form), list === null ? null : this.typedPlace('list', list)].filter((place): place is TypedPlace => place !== null);
  }

  /**
   * The kit says what a form gives, or which entries of a list are
   * ticked, after a change. The name is one that a row of the tool
   * names, and the text has at most TYPED_MAX_BYTES bytes: anything else
   * is dropped. A change is sent TYPED_WAIT_MS later (typedTouch). When
   * the kit says that it emptied the form itself, or took the ticks off,
   * after a press with which the masterpod deleted those typed words,
   * what was unsent of them is no longer there: nothing is sent for
   * them until the member types again. After a press that the masterpod
   * had taken at an earlier arrival, it deleted nothing, and nothing is
   * sent for the emptied form at once, so that the masterpod deletes
   * what it holds.
   */
  private typedSaid(message: Record<string, unknown>): void {
    const kind = message['place'];
    const name = message['name'];
    const text = message['text'];
    if ((kind !== 'form' && kind !== 'list') || typeof name !== 'string' || !PLACE_NAME.test(name)) return;
    if (!this.tool.buttons.some((row) => (kind === 'form' ? row.form : row.list) === name)) return;
    if (text !== null && (typeof text !== 'string' || new Blob([text]).size > TYPED_MAX_BYTES)) return;
    const place = this.typedPlace(kind, name);
    place.now = text;
    if (message['emptied'] !== true) {
      this.typedTouch(place);
      return;
    }
    if (place.timer !== null) clearTimeout(place.timer);
    place.timer = null;
    place.since = null;
    if (place.emptying && !place.held) this.typedSend(place, null);
    place.emptying = false;
  }

  /** A form or a list has typed words that are not sent: it is sent TYPED_WAIT_MS after this change, and at the latest TYPED_LONGEST_MS after the first change that is not sent. */
  private typedTouch(place: TypedPlace): void {
    if (this.closed) return;
    place.since ??= Date.now();
    if (place.timer !== null) clearTimeout(place.timer);
    const wait = Math.max(0, Math.min(TYPED_WAIT_MS, place.since + TYPED_LONGEST_MS - Date.now()));
    place.timer = setTimeout(() => {
      place.timer = null;
      // While a press of this form's work is under way nothing is sent: typedRelease looks again when the press has ended.
      if (this.closed || place.held || place.since === null) return;
      place.since = null;
      this.typedSend(place, place.now);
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
      place.emptying = false;
      if (place.timer !== null) clearTimeout(place.timer);
      place.timer = null;
      place.next = undefined;
    }
    await Promise.all(places.map((place) => place.idle));
  }

  /**
   * After such a press, when its answer has come.
   *
   * `deleted`: the masterpod said yes and deleted the typed words with
   * the press. This file takes them as sent, and nothing of them as
   * unsent, however long ago the member typed them: nothing is sent for
   * that form until it changes again. After a tap the kit empties the
   * form next and says so (typedSaid); what the member types into it
   * from then on is a change, which the kit says too.
   *
   * `emptied`: the masterpod said yes to a press that it had taken at
   * an earlier arrival, so it deleted nothing this time. When the kit
   * says that it emptied the form, nothing is sent for the form at
   * once, so that the masterpod deletes what it holds.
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
      if (after === 'deleted') {
        place.sent = null;
        place.since = null;
      }
      if (this.closed) {
        if (after !== 'deleted') this.typedSend(place, after === 'emptied' ? null : place.left);
        continue;
      }
      place.emptying = after === 'emptied';
      if (after !== 'stands') continue;
      if (place.since !== null || place.now !== place.sent) this.typedTouch(place);
    }
  }

  /** The tool's page is left: what is unsent of its typed words is sent once more, and no answer is waited for. A form or a list whose press is under way is left to that press, with what it gives at this moment (typedRelease). */
  private typedLeave(): void {
    for (const place of this.typedPlaces.values()) {
      if (place.timer !== null) clearTimeout(place.timer);
      place.timer = null;
      if (place.held) {
        place.left = place.now;
        continue;
      }
      if (place.since === null) continue;
      place.since = null;
      this.typedSend(place, place.now);
    }
  }
}

/** What the browser's storage holds under a name, read as JSON; null when there is nothing, when it is no JSON, and where the browser gives the wallet no storage. */
function stored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as unknown;
  } catch {
    return null;
  }
}

/** The list of stopped scripts as the browser's storage holds it: for each a tool's id and the short hash of its script, the oldest first. */
function stoppedList(): { tool: string; script: string }[] {
  const list = stored(STOPPED_KEY);
  return Array.isArray(list) ? list.filter((one): one is { tool: string; script: string } => typeof one === 'object' && one !== null && isId((one as { tool?: unknown }).tool) && typeof (one as { script?: unknown }).script === 'string') : [];
}

/** Writes the list of stopped scripts, or takes its entry out of the storage when it is empty. Where the browser gives the wallet no storage, nothing is written. */
function writeStopped(list: { tool: string; script: string }[]): void {
  try {
    if (list.length === 0) localStorage.removeItem(STOPPED_KEY);
    else localStorage.setItem(STOPPED_KEY, JSON.stringify(list.slice(-STOPPED_MOST)));
  } catch {
    // No storage, no list.
  }
}

/** A short hash of a script's text, as 16 hex characters: by it the wallet tells whether a tool still has the script that stopped it. It guards nothing: two 32-bit sums over the text's characters (FNV-1a, from two starts). */
export function scriptHash(script: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let at = 0; at < script.length; at += 1) {
    const unit = script.charCodeAt(at);
    a = Math.imul(a ^ unit, 0x01000193);
    b = Math.imul(b ^ unit, 0x85ebca6b);
  }
  return [a, b].map((sum) => (sum >>> 0).toString(16).padStart(8, '0')).join('');
}

/**
 * The first look when a tool's page opens, or the tool maker's
 * try-out, before any tool is handed into a frame. A mark that is
 * there, for whatever tool, means that the wallet ended while that tool
 * was open and in front, which is what a script that never stops leaves
 * behind: the mark's tool and script go onto the list of stopped
 * scripts, and the mark is taken out.
 */
export function stoppedScriptsLook(): void {
  const mark = stored(MARK_KEY) as { tool?: unknown; script?: unknown } | null;
  if (mark === null) return;
  try {
    localStorage.removeItem(MARK_KEY);
  } catch {
    return;
  }
  if (typeof mark !== 'object' || !isId(mark.tool) || typeof mark.script !== 'string') return;
  const { tool, script } = mark as { tool: string; script: string };
  writeStopped([...stoppedList().filter((one) => one.tool !== tool), { tool, script }]);
}

/**
 * True when the tool `toolId` is on the list of stopped scripts with
 * the script that it has: such a tool is not handed into a frame with
 * its script. A tool that is on the list with another script than it
 * has, or that has no script any more, is taken off the list: Joy has
 * changed the script, and it runs.
 */
export function scriptStopped(toolId: string, script: unknown): boolean {
  const list = stoppedList();
  const listed = list.find((one) => one.tool === toolId);
  if (listed === undefined) return false;
  if (typeof script === 'string' && script !== '' && listed.script === scriptHash(script)) return true;
  writeStopped(list.filter((one) => one.tool !== toolId));
  return false;
}

/** Takes the tool `toolId` off the list of stopped scripts: its script runs again at its next opening. It is there for a wallet that ended for another reason while a healthy tool was open, such as a phone that ran out of power. */
export function scriptRunAgain(toolId: string): void {
  writeStopped(stoppedList().filter((one) => one.tool !== toolId));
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
