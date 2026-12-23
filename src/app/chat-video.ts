/**
 * A video in a chat: the message that names it
 * (forclaude/video-in-the-wallet-plan-3.md). A member sends one video of
 * up to five minutes into a chat with one person, a group chat or a
 * public room. The video itself is kept by the masterpod, converted,
 * checked and encrypted (services/chat-videos.service.ts says how).
 *
 * A video message is an ordinary chat message whose whole text is the
 * video's code, "[video:<the video's id>]", as a sticker message is one
 * whose whole text is a sticker's code (stickers.ts). So the masterpod
 * stores it like any other message, encrypted under the room's key, and
 * cannot tell it from a text. A reader's wallet draws the video's box
 * from that text alone: it asks the masterpod for the video with that
 * id, and the masterpod hands it to the members of the chat that the
 * video was sent into.
 *
 * The message holds no key. Every wallet that holds the room's key
 * works the key pair of that one video out from the room's key and the
 * video's id (CryptoService.chatVideoPair).
 */

/** The form of a video message: its whole text is the code, with the video's id as 64 small hex characters. */
const CODE = /^\[video:([0-9a-f]{64})\]$/;

/** The id of the video that a message's text names, when its whole text is a video's code; null for every other text. */
export function videoNamed(text: string): string | null {
  const found = CODE.exec(text.trim());
  return found ? found[1] : null;
}

/** The text of the message that names a video: what the sender's wallet sends when the video's file is whole at the masterpod. */
export function videoCode(videoId: string): string {
  return `[video:${videoId}]`;
}
