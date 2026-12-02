import { Component, computed, inject, input } from '@angular/core';
import { countryName } from '../countries';
import { LanguageService } from '../services/language.service';
import { BusinessCaseFacts } from '../services/masterpod-api.service';
import { AvatarComponent } from './avatar.component';

/**
 * What a case page says of a business pod (wallet spec 14.3; masterpod spec
 * 39.10): three rows for the facts list of the moderators' recovery case
 * page, the attestors' recovery case page and the attestors' trade case
 * page, under the row of the name. The kind, with the registration number
 * of a registered business; the country; and the person behind it, the
 * personal anoPod that two moderators approved for the business pod, with
 * that anoPod's public picture, name and username. The picture comes from
 * the profile cache, one read per pod per tab (AvatarComponent), so it does
 * not travel with the case's answer, which the page reads again every 15
 * seconds.
 *
 * The buckets of a business pod hold the person's selfie and ID, not the
 * business's picture. So the moderator or the attestor holds the selfie and
 * the ID of the buckets against this person, and the paperwork photo of
 * bucket two against the business's name and this number.
 *
 * The host and each row are `display: contents`, so the labels and the
 * values fall into the two columns of the page's own facts grid.
 */
@Component({
  selector: 'app-business-case-facts',
  imports: [AvatarComponent],
  template: `
    <div class="row"><span class="label">{{ t().businessCase.kind }}</span><span class="value">{{ kind() }}</span></div>
    <div class="row"><span class="label">{{ t().businessCreate.country }}</span><span class="value">{{ country() }}</span></div>
    <div class="row">
      <span class="label">{{ t().businessPods.person }}</span>
      @if (business().person; as person) {
        <span class="value person">
          <app-avatar [anopodId]="person.anopodId" [username]="person.username" [size]="72" />
          <span>{{ person.firstName }} {{ person.lastName }} <code>{{ person.username }}</code></span>
        </span>
      } @else {
        <span class="value">{{ t().businessCase.noPerson }}</span>
      }
    </div>
  `,
  styles: `
    :host, .row { display: contents; }
    .label { color: var(--mat-sys-on-surface-variant); }
    .value { overflow-wrap: anywhere; }
    .person { display: flex; gap: 12px; align-items: center; }
    code { font-size: 12px; }
  `,
})
export class BusinessCaseFactsComponent {
  /** The `business` of the case's answer. Never null here: a page draws this part for a business pod only. */
  readonly business = input.required<BusinessCaseFacts>();

  private readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** "Registered business, number 0105561234567", or the line of a person who runs the business as themselves. */
  protected readonly kind = computed(() => {
    const business = this.business();
    return business.kind === 'registered' ? this.t().businessPods.registered(business.registrationNumber ?? '') : this.t().businessPods.solo;
  });

  /** The country's name in the app's language, with its two letters. */
  protected readonly country = computed(() => `${countryName(this.business().country, this.lang.tag())} (${this.business().country})`);
}
