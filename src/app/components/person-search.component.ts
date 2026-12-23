import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { PEOPLE_PAGE, PEOPLE_SEARCH_MIN_CHARS, ROOM_SEARCH_DEBOUNCE_MS } from '../constants';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService, Profile } from '../services/masterpod-api.service';
import { AvatarComponent } from './avatar.component';

/**
 * The search for a person by a part of their name or of their username:
 * a text box, and under it the list of the people who match, each with
 * their picture, their name and their username. Four places of the
 * wallet draw it: the tab "Message someone" of the New chat page,
 * "Invite someone" in a conversation, the page People of an
 * anoCloudTool, and the Vouching page. The page for a business pod's
 * approval does not: there a person names one anoPod by its exact
 * username (business-vouching.page).
 *
 * The list fills while the person types. ROOM_SEARCH_DEBOUNCE_MS after
 * the last key the masterpod is asked (/search-anopods), quietly, once
 * the box holds PEOPLE_SEARCH_MIN_CHARS characters or more; with fewer
 * there is no list. An answer that a later read overtook is dropped.
 * The list shows PEOPLE_PAGE people, and "Show more" stands under it
 * while the last read came back full. The pictures come as every face
 * does, through the avatar (profile-cache.service): the masterpod's
 * list carries none.
 *
 * `list` says which people the masterpod looks through: `members`, the
 * anoPods that have finished their setup; `personal`, those of them
 * that are no business pod; `canVouch`, the seeds and the super seeds,
 * which a pod that is not vouched yet may ask for too, and whose rows
 * say which of the two a person is. The person's own anoPod is in no
 * list.
 *
 * A tap on a row tells the page whom the person picked (`picked`), and
 * the list goes: the page draws that person's card with its button in
 * the list's place. When the text in the box changes after that, the
 * page is told null, so that the card goes, and the list is there
 * again. The list lives in this component alone: nothing of a search is
 * written to the browser's storage, and it is gone when the page is left.
 */
@Component({
  selector: 'app-person-search',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, AvatarComponent],
  template: `
    <mat-form-field class="box" appearance="outline" subscriptSizing="dynamic">
      <mat-label>{{ label() || t().common.nameOrUsername }}</mat-label>
      <input matInput maxlength="100" [ngModel]="text()" (ngModelChange)="typed($event)" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" />
    </mat-form-field>
    @if (error(); as text) {
      <p class="error">{{ text }}</p>
    }
    @if (chosen() === null) {
      @for (person of people(); track person.anopodId) {
        <button type="button" class="row" (click)="pick(person)">
          <app-avatar [anopodId]="person.anopodId" [username]="person.username" [size]="40" />
          <span class="texts">
            <span class="title">{{ person.firstName }} {{ person.lastName }}</span>
            <span class="line">
              {{ person.username }}
              @if (list() === 'canVouch') {
                · {{ person.isSuperSeed ? t().vouching.superSeed : t().vouching.seed }}
              }
            </span>
          </span>
        </button>
      } @empty {
        @if (shownFor() !== null) {
          <p class="muted">{{ list() === 'canVouch' ? t().vouching.nobodyCanVouch : t().common.nobodyMatches }}</p>
        }
      }
      @if (more()) {
        <button mat-button type="button" class="more" (click)="showMore()" [disabled]="loading()">{{ t().common.showMore }}</button>
      }
    }
  `,
  styles: `
    :host { display: block; }
    .box { width: 100%; }
    .row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 8px 0; border: 0; background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
    .row:hover, .row:focus-visible { background: var(--mat-sys-surface-container); }
    .texts { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .title { font-weight: 500; overflow-wrap: anywhere; }
    .line { font-size: 13px; color: var(--mat-sys-on-surface-variant); overflow-wrap: anywhere; }
    .more { margin-left: -12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class PersonSearchComponent {
  /** Which people the masterpod looks through: the anoPods that have finished their setup, those of them that are no business pod, or the seeds and the super seeds. */
  readonly list = input<'members' | 'personal' | 'canVouch'>('members');
  /** The text box's label; "Name or username" when the page gives none. */
  readonly label = input('');
  /** The person whose row was tapped; null when the text in the box changed after that, so that the page takes its card away. */
  readonly picked = output<Profile | null>();

  private readonly api = inject(MasterpodApiService);
  protected readonly t = inject(LanguageService).words;

  /** What the text box holds. */
  protected readonly text = signal('');
  /** The people on the screen, as the masterpod ordered them. */
  protected readonly people = signal<Profile[]>([]);
  /** The search that the people on the screen were read for, which is an earlier text than the box holds while a newer read is on its way; null while no list is to be shown: no read has come back since the box last held fewer than PEOPLE_SEARCH_MIN_CHARS characters, or the newest read was refused. No line for an empty list shows then. */
  protected readonly shownFor = signal<string | null>(null);
  /** The last read came back full, so more people may match: "Show more" stands under the list. */
  protected readonly more = signal(false);
  /** A read is running. */
  protected readonly loading = signal(false);
  /** A refused read, said under the box. */
  protected readonly error = signal<string | null>(null);
  /** The person whose row was tapped: while there is one, the list is not drawn. */
  protected readonly chosen = signal<Profile | null>(null);
  /** The first reads counted, so that an answer which a later read overtook is dropped. */
  private reads = 0;
  /** How many people the masterpod has handed out for the search on the screen: where "Show more" goes on. */
  private fetched = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.timer !== null) clearTimeout(this.timer);
      this.reads += 1;
    });
  }

  /** The text in the box changed: a card on the page goes, and the list is read again ROOM_SEARCH_DEBOUNCE_MS after the last key. With fewer than PEOPLE_SEARCH_MIN_CHARS characters there is no list, and an answer that is on its way is dropped. */
  protected typed(value: string): void {
    this.text.set(value);
    if (this.chosen() !== null) {
      this.chosen.set(null);
      this.picked.emit(null);
    }
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const search = value.trim();
    if (Array.from(search).length < PEOPLE_SEARCH_MIN_CHARS) {
      this.reads += 1;
      this.people.set([]);
      this.shownFor.set(null);
      this.more.set(false);
      this.loading.set(false);
      this.error.set(null);
      return;
    }
    // The list for this very search stands on the screen already, as after a space at the text's end: nothing is asked.
    if (search === this.shownFor() && this.error() === null && !this.loading()) return;
    this.timer = setTimeout(() => void this.read(search), ROOM_SEARCH_DEBOUNCE_MS);
  }

  /** /search-anopods for what the box holds: the first PEOPLE_PAGE people, in place of the people shown. Only a read that came back marks the list as read (shownFor): a refused one takes the list away and brings no line for an empty list. */
  private async read(search: string): Promise<void> {
    this.timer = null;
    const read = ++this.reads;
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await this.api.searchAnopods({ search, limit: PEOPLE_PAGE, offset: 0, ...this.which() }, true);
      if (read !== this.reads) return;
      if (res.ok) {
        this.people.set(res.body.anopods);
        this.shownFor.set(search);
        this.fetched = res.body.anopods.length;
        this.more.set(res.body.anopods.length >= PEOPLE_PAGE);
      } else {
        this.refused(reasonOf(res));
      }
    } catch (err) {
      if (read === this.reads) this.refused(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.reads) this.loading.set(false);
    }
  }

  /** The read for what the box holds was refused or got no answer: the reason stands in red under the box, and the list of the search before it goes with its "Show more", so that no list of another text stands under the box. */
  private refused(reason: string): void {
    this.people.set([]);
    this.shownFor.set(null);
    this.more.set(false);
    this.error.set(reason);
  }

  /** "Show more": the next PEOPLE_PAGE people for the search on the screen, added under the people shown. A person who is shown already is left out: somebody may have joined between the two reads. The answer is dropped when a new first read was started meanwhile. */
  protected async showMore(): Promise<void> {
    const search = this.shownFor();
    if (this.loading() || search === null) return;
    const read = this.reads;
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await this.api.searchAnopods({ search, limit: PEOPLE_PAGE, offset: this.fetched, ...this.which() });
      if (read !== this.reads) return;
      if (res.ok) {
        const shown = new Set(this.people().map((person) => person.anopodId));
        this.people.update((list) => [...list, ...res.body.anopods.filter((person) => !shown.has(person.anopodId))]);
        this.fetched += res.body.anopods.length;
        this.more.set(res.body.anopods.length >= PEOPLE_PAGE);
      } else {
        this.error.set(reasonOf(res));
      }
    } catch (err) {
      if (read === this.reads) this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.reads) this.loading.set(false);
    }
  }

  /** A tap on a row: the page is told who it is, and the list is not drawn until the text in the box changes. No request is made. */
  protected pick(person: Profile): void {
    this.chosen.set(person);
    this.picked.emit(person);
  }

  /** Empties the box and takes the list away: a page calls it once its button has done its work, as after an invitation that went out. */
  clear(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.reads += 1;
    this.text.set('');
    this.people.set([]);
    this.shownFor.set(null);
    this.more.set(false);
    this.loading.set(false);
    this.error.set(null);
    this.chosen.set(null);
  }

  /** The words of the request's body that say which list this is. */
  private which(): { canVouch?: boolean; personal?: boolean } {
    const list = this.list();
    return list === 'canVouch' ? { canVouch: true } : list === 'personal' ? { personal: true } : {};
  }
}
