/**
 * A photo in a chat: the message that it is sent with
 * (forclaude/chat-photos-plan-1.md). A member sends photos into a chat of
 * any kind. The photo itself is kept by the masterpod, checked and
 * encrypted (services/chat-photos.service.ts says how).
 *
 * A photo message is an ordinary chat message whose whole text is
 * "[photo]", as a sticker message is one whose whole text is a sticker's
 * code (stickers.ts). So the masterpod stores it like any other message,
 * encrypted under the room's key. The text holds no id of the photo: a
 * photo's id is 64 hex characters, which a conversation takes for an
 * account id (chat.service's piecesOf), and the card of a marketplace
 * chat would offer it as the account of a trade. The masterpod knows
 * which message a photo was sent with, and a reader's wallet asks for
 * the photo by the message's id.
 *
 * The message holds no key either. Every wallet that holds the room's
 * key works the key pair of that one photo out from the room's key and
 * the photo's id, which comes with the photo
 * (CryptoService.chatPhotoPair).
 *
 * A member who types "[photo]" as a text sends a message that has no
 * photo: the masterpod then answers that it has none, and the
 * conversation shows the text as it is.
 */

/** The whole text of the message that a photo is sent with. */
export const PHOTO_TEXT = '[photo]';

/** True when a message's whole text is the text of a photo message. */
export function isPhotoText(text: string): boolean {
  return text.trim() === PHOTO_TEXT;
}
