import { Component, inject, input, model } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { PRIVACY_URL, TERMS_URL } from '../constants';
import { LanguageService } from '../services/language.service';

/**
 * The two boxes that a person ticks before the button that makes an
 * anoPod, on the Create page and on the business edition's Create page.
 * The first: they agree to the Terms of Service and have read the Privacy
 * Policy. The second: they are at least 18 years old, and an adult under
 * the law of the place where they live. The two names in the first box
 * are links to the two documents (constants.ts). A link opens in a new
 * tab, so the sign-up stays as it is, and a tap on a link does not tick
 * the box.
 *
 * Each box is bound to a value of the page (`terms`, `adult`): a tap on a
 * box changes that box's value alone. The page keeps its button off until
 * both are true. The two values live in the page alone: nothing of them
 * is sent to the masterpod, and nothing of them is kept. While the page is
 * making the anoPod the boxes are off (`disabled`).
 */
@Component({
  selector: 'app-agree-ticks',
  imports: [MatCheckboxModule],
  template: `
    <mat-checkbox [checked]="terms()" (change)="terms.set($event.checked)" [disabled]="disabled()"
      >{{ t().common.agreeTick[0] }}<a [href]="termsUrl" target="_blank" rel="noopener">{{ t().common.termsOfService }}</a>{{ t().common.agreeTick[1] }}<a [href]="privacyUrl" target="_blank" rel="noopener">{{ t().common.privacyPolicy }}</a>{{ t().common.agreeTick[2] }}</mat-checkbox
    >
    <mat-checkbox [checked]="adult()" (change)="adult.set($event.checked)" [disabled]="disabled()">{{ t().common.adultTick }}</mat-checkbox>
  `,
  styles: `
    :host { display: block; margin: 4px 0 12px -11px; }
    mat-checkbox { display: block; }
    mat-checkbox + mat-checkbox { margin-top: 8px; }
    a { color: var(--mat-sys-primary); font-weight: 500; }
  `,
})
export class AgreeTicksComponent {
  protected readonly t = inject(LanguageService).words;
  protected readonly termsUrl = TERMS_URL;
  protected readonly privacyUrl = PRIVACY_URL;

  /** The first box: the person agrees to the Terms of Service and has read the Privacy Policy. */
  readonly terms = model(false);
  /** The second box: the person is at least 18 years old, and an adult where they live. */
  readonly adult = model(false);
  /** True while the page is making the anoPod: the boxes cannot be changed then. */
  readonly disabled = input(false);
}
