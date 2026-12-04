import { ApiError, ApiResponse } from './services/log.service';

/**
 * The sites of business pods in the wallet (wallet spec 4.27 and section
 * 16; masterpod spec 41). A business pod has a site: a page of its own
 * that every anoPod with a finished setup can read and follow. It has one
 * from its first paid license on, and nothing has to be made. A site shows
 * the business (its picture, its name, what kind it is, its country,
 * whether it is "pending anoCheck" or "anoChecked"), a few lines the
 * business writes about itself, and its posts, the newest first.
 *
 * This file holds what the pages share and what needs no service: the
 * address of a post's picture, and the words for a picture that the
 * masterpod refused. The anoBox's page (wallet spec 17) draws the same
 * posts and takes the address from here too. The masterpod's own words
 * of a refusal (refusalOf) are taken from here by every page of the
 * sites and of the anoBox, by what stands under a post
 * (components/post-feedback.component.ts), and by the payment screen, a
 * business pod's Payments page and the wait for a payment
 * (services/site-payments.service.ts).
 *
 * Since the personal sites (wallet spec 19; masterpod spec 43) a personal
 * anoPod can have a site too, once it has made one: a person's own page,
 * whose posts only the followers that its owner approved can read. Such
 * a site has a page of its own, at an address of its own (siteLink
 * below). Its pictures have the same form of address as a business
 * site's; what that address hands out is the picture encrypted to the
 * site's key (locked-picture.component).
 */

/**
 * The address of one picture of a post, under the wallet's own address:
 * /site-pictures/<post id>/<number>. The page puts it into a picture tag,
 * and the browser fetches the picture by itself and keeps it, as it does
 * for a sticker (stickers.ts). Nothing is signed: whoever has the address
 * can open that one picture. The address is made of the post's id and the
 * picture's number alone, and both come with a list of posts, a site's
 * or the anoBox's, which is a signed request. For a picture of a personal
 * site's post the address hands out bytes that are no picture: only a
 * wallet that holds the site's secret opens them, and whoever else has
 * the address has nothing to look at (locked-picture.component fetches
 * and opens them).
 */
export function sitePictureSrc(postId: string, number: number): string {
  return `/site-pictures/${postId}/${number}`;
}

/** Where a site's own page is, as a link's parts: /sites/<the business pod's id> for a business's site, and /sites/personal/<the personal anoPod's id> for a personal site (wallet spec 19), which is another page. */
export function siteLink(site: { anopodId: string; kind?: string }): string[] {
  return site.kind === 'personal' ? ['/sites', 'personal', site.anopodId] : ['/sites', site.anopodId];
}

/** The sentences for a post's picture that was refused; the Site page and a personal site's page each hand them in, from the one group of the dictionary (i18n: site). */
export interface PostPictureWords {
  pictureStopped: (n: number) => string;
  pictureStoppedSexual: (n: number) => string;
  pictureStoppedViolence: (n: number) => string;
  pictureStoppedHate: (n: number) => string;
  pictureUnreadable: (n: number) => string;
  pictureCheckUnavailable: string;
}

/** How the masterpod names a stopped picture of a post, and one that the redraw server could not open: the picture's number is the first group, the rule's name the second. */
const STOPPED = /^picture ([1-4]) stopped: ([a-z]{2,20})$/;
const UNREADABLE = /^invalid picture ([1-4]): image could not be read$/;

/**
 * What a person reads when the image scanner refused a picture of a post
 * (masterpod spec 38 and 41.5), or null for any other answer. A stopped
 * picture is named by its place in the post. The rules sexual, violence
 * and hate have a sentence of their own; every other rule, monarchy among
 * them, gets the general sentence, which names no reason, as for a room's
 * picture (chat-room.page.ts). `503 picture check unavailable` names no
 * picture: nothing of the post was saved.
 */
export function postPictureSentence(res: ApiResponse<unknown>, words: PostPictureWords): string | null {
  const body = res.body as Partial<ApiError> | null;
  const error = body && typeof body.error === 'string' ? body.error : null;
  if (error === null) return null;
  if (res.status === 503 && error === 'picture check unavailable') return words.pictureCheckUnavailable;
  const unreadable = res.status === 400 ? UNREADABLE.exec(error) : null;
  if (unreadable) return words.pictureUnreadable(Number(unreadable[1]));
  const stopped = res.status === 422 ? STOPPED.exec(error) : null;
  if (!stopped) return null;
  const n = Number(stopped[1]);
  if (stopped[2] === 'sexual') return words.pictureStoppedSexual(n);
  if (stopped[2] === 'violence') return words.pictureStoppedViolence(n);
  if (stopped[2] === 'hate') return words.pictureStoppedHate(n);
  return words.pictureStopped(n);
}

/** The refusal's own words of an answer, or null: what the masterpod wrote after the status. */
export function refusalOf(res: ApiResponse<unknown>): string | null {
  const body = res.body as Partial<ApiError> | null;
  return body && typeof body.error === 'string' ? body.error : null;
}
