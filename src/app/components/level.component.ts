import { Component, computed, inject, input } from '@angular/core';
import { LanguageService } from '../services/language.service';
import { ProfileCacheService } from '../services/profile-cache.service';

/**
 * The level that a pod's anoScore gives it, as a small tag beside the
 * pod's username: "Level 3". The anoScore is a trust score that the
 * masterpod works out for every anoPod; the wallet is handed the level
 * and nothing else of it, as one field of the pod's profile. The profile
 * comes from ProfileCacheService, which the face beside the username
 * reads too, so the tag sends no request of its own and stands there
 * when the face does. It is one read per pod for the tab's life: a level
 * that changes shows after the wallet is loaded anew. Nothing is drawn
 * while the profile is on its way, for a pod that the masterpod does not
 * know, and for a profile that names no level, which a masterpod of
 * before sends.
 *
 * The tag stands on the pages where one member decides about another:
 * on a listing's card and on a listing's page beside its owner, beside
 * each person in the owner's block of a listing (listing-people), on the
 * chats' Requests page, on the followers page of a personal site, and at
 * the top of a site, a business's and a person's. The member's own level
 * is in a row of the Account page (account-home.page.ts). No page shows
 * points, and none says how a level is reached beyond that row's line.
 */
@Component({
  selector: 'app-level',
  template: `
    @if (level(); as n) {
      <span class="level">{{ t().common.level(n) }}</span>
    }
  `,
  styles: `
    /* The tag keeps its width and stays on one line: beside a long username the username gives way, by the rules of the row it stands in. Its own margin keeps it off the username in front of it: Angular drops the blank between two elements of a template. */
    :host { display: inline-flex; flex: none; vertical-align: middle; margin-inline-start: 6px; }
    .level { font-size: 11px; font-weight: 500; line-height: 16px; padding: 1px 8px; border-radius: 10px; background: var(--mat-sys-surface-container-high); color: var(--mat-sys-on-surface-variant); white-space: nowrap; }
  `,
})
export class LevelComponent {
  /** Whose level. */
  readonly anopodId = input.required<string>();

  private readonly profiles = inject(ProfileCacheService);
  protected readonly t = inject(LanguageService).words;
  /** The pod's level, a whole number from 1 on, or null while it is not known. */
  protected readonly level = computed(() => {
    const level = this.profiles.profile(this.anopodId())()?.level;
    return typeof level === 'number' && Number.isInteger(level) && level >= 1 ? level : null;
  });
}
