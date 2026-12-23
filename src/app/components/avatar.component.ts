import { Component, computed, inject, input } from '@angular/core';
import { ProfileCacheService } from '../services/profile-cache.service';

/**
 * The avatar (wallet spec 8.6): a round selfie when the pod's profile has
 * one, else a round disc in the primary-container colour with the first
 * letter of the username. The profile comes from ProfileCacheService, one
 * read per pod per tab. In the chat list, the conversation header, the
 * members panel and the chat requests; since 2026-11-06 on the listing
 * cards, the listing page, the people who connected and Home (the pinned
 * listing card drew one too until 2026-11-19); since 2026-11-08 on the
 * Vouch requests page and the DAO proposal page; since 2026-11-12 in the
 * person's chats about a case, on My case and My recovery case, and
 * beside each attestor in the conversation's "Invite an attestor" panel.
 * Since 2026-11-29 on the cards of the requests on the moderators' page
 * Business pods, and for the person behind a business among the facts
 * of the three case pages (business-case-facts.component.ts; wallet spec
 * 14.3). Since the business sites (wallet spec 16) in the rows of the
 * Sites page, at the top of a site, and on the cards of the reports on
 * the moderators' page Business pods. Since the anoBox (wallet spec 17)
 * above each post of the anoBox page: the business whose site the post
 * is on. Since the Home screen's change (wallet spec 18) in the rows of
 * Home's anoBox list and of its Chat list. Since the personal sites
 * (wallet spec 19) in the rows of people on the Sites page (its tab
 * People, and the two lists of people under Following), at the top of a
 * personal site and, on its owner's followers page
 * (site-followers.page.ts), beside each pod that asks to follow or
 * follows; and for a post of a personal site the face is the
 * person's whose site it is, above the post on the anoBox page and at
 * the left of its line on Home. Beside each comment under a post
 * (post-feedback.component.ts): the comment's writer. On the payment
 * screen of a business's site, for the business that is paid and for
 * the payer, and beside each payment on a business pod's Payments page:
 * who paid. In each row of the search for a person
 * (person-search.component), and on the card of the person who was
 * picked there on the New chat page and in a conversation's "Invite
 * someone".
 */
@Component({
  selector: 'app-avatar',
  template: `
    @if (selfie(); as src) {
      <img class="face" [src]="src" [alt]="username()" [style.width.px]="size()" [style.height.px]="size()" />
    } @else {
      <span class="letter" [style.width.px]="size()" [style.height.px]="size()" [style.font-size.px]="size() * 0.45">{{ letter() }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; flex: none; }
    .face { border-radius: 50%; object-fit: cover; }
    .letter { border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); font-weight: 500; text-transform: uppercase; }
  `,
})
export class AvatarComponent {
  /** Whose face. */
  readonly anopodId = input.required<string>();
  /** Their username, for the letter and the alt text. */
  readonly username = input('');
  /** Width and height in pixels. */
  readonly size = input(40);

  private readonly profiles = inject(ProfileCacheService);
  private readonly profile = computed(() => this.profiles.profile(this.anopodId())());
  protected readonly selfie = computed(() => {
    const selfie = this.profile()?.selfie;
    return selfie ? `data:${selfie.contentType};base64,${selfie.image}` : null;
  });
  protected readonly letter = computed(() => (this.username() || this.profile()?.username || '?').slice(0, 1));
}
