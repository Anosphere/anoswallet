import { Component, inject } from '@angular/core';
import { PRIVACY_URL, TERMS_URL } from '../constants';
import { LanguageService } from '../services/language.service';

/**
 * One small grey line with two links, to the wallet's Terms of Service
 * and to its Privacy Policy: under the card of the first page, where a
 * person can read both before they make an anoPod, and at the foot of the
 * Help page, where a member who is logged in finds them again. The two
 * documents are pages of the public site (constants.ts). A link opens in
 * a new tab, so the wallet's own tab, with its login, stays as it is.
 */
@Component({
  selector: 'app-legal-links',
  template: `
    <p class="legal">
      <a [href]="termsUrl" target="_blank" rel="noopener">{{ t().common.termsOfService }}</a><span aria-hidden="true">·</span><a [href]="privacyUrl" target="_blank" rel="noopener">{{ t().common.privacyPolicy }}</a>
    </p>
  `,
  styles: `
    .legal { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 0 10px; margin: 0 16px 24px; font-size: 0.8125rem; color: var(--mat-sys-on-surface-variant); }
    .legal a { padding: 10px 0; color: inherit; text-decoration: none; }
    .legal a:hover, .legal a:focus-visible { text-decoration: underline; }
  `,
})
export class LegalLinksComponent {
  protected readonly t = inject(LanguageService).words;
  protected readonly termsUrl = TERMS_URL;
  protected readonly privacyUrl = PRIVACY_URL;
}
