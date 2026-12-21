import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { MatStepperModule } from '@angular/material/stepper';
import { Router } from '@angular/router';
import { AgreeTicksComponent } from '../components/agree-ticks.component';
import { CameraComponent, Photo } from '../components/camera.component';
import { USERNAME_DEBOUNCE_MS } from '../constants';
import { countryOptions } from '../countries';
import { CryptoService } from '../services/crypto.service';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService } from '../services/masterpod-api.service';
import { PasskeyService } from '../services/passkey.service';
import { holdsBar } from '../services/public-ledger-id';
import { BusinessStatus, SessionService } from '../services/session.service';

/** The longest name of a business and the longest registration number, as the masterpod takes them (masterpod spec 39.3). */
const MAX_CHARS = 100;

/**
 * Create at the business address (wallet spec 14.3; masterpod spec 39.3),
 * at /create in the business edition, in the personal Create page's place.
 * A business pod is made as a personal anoPod is: /challenge (create), the
 * passkey registration with the PRF extension, two ephemeral keys,
 * /create-anopod. Four steps. The business: a person who runs it as
 * themselves or a business that is registered with a government (neither
 * is picked beforehand, because the kind cannot be changed later), its
 * name, its country and, for a registered one, its registration number. The
 * username, checked as typed. A picture for the business, taken with the
 * camera or picked from the phone. Then the two boxes of every sign-up
 * (agree-ticks.component.ts) and one button, which is off until both are
 * ticked; the request says nothing of them. The payload carries
 * `business` and no first and last name: the business's name stands where
 * a person's two names stand. The passkey is made under this address's own
 * name (the proxy's RP_ID in the business edition), so it is a passkey of
 * its own, and the phone offers it at this address alone. On 201 the
 * session is open, with a status that says it is a business pod from the
 * same moment, and Continue goes to /vouching, which for a business pod is
 * the page that asks the moderators.
 */
@Component({
  selector: 'app-business-create-page',
  imports: [FormsModule, MatStepperModule, MatFormFieldModule, MatInputModule, MatSelectModule, MatRadioModule, MatButtonModule, MatCardModule, MatProgressBarModule, CameraComponent, AgreeTicksComponent],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header><mat-card-title>{{ t().businessCreate.title }}</mat-card-title></mat-card-header>
      <mat-card-content>
        <p class="what">{{ t().businessCreate.what }}</p>
        <mat-stepper linear orientation="vertical" #stepper>
          <mat-step [completed]="factsDone()" [label]="t().businessCreate.stepBusiness">
            <p>{{ t().businessCreate.kindQuestion }}</p>
            <mat-radio-group class="kinds" [value]="kind()" (change)="kind.set($event.value)">
              <mat-radio-button value="solo">{{ t().businessCreate.solo }}</mat-radio-button>
              <mat-radio-button value="registered">{{ t().businessCreate.registered }}</mat-radio-button>
            </mat-radio-group>
            <div class="fields">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ t().businessCreate.name }}</mat-label>
                <input matInput [ngModel]="name()" (ngModelChange)="name.set($event)" autocomplete="organization" [attr.maxlength]="maxChars" />
                <mat-hint [class.error]="nameHasBar()">{{ nameHasBar() ? t().identityForm.barNotAllowed : t().businessCreate.nameHint }}</mat-hint>
              </mat-form-field>
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ t().businessCreate.country }}</mat-label>
                <mat-select [value]="country()" (valueChange)="country.set($event)">
                  @for (c of countries(); track c.code) {
                    <mat-option [value]="c.code">{{ c.name }} ({{ c.code }})</mat-option>
                  }
                </mat-select>
              </mat-form-field>
              @if (kind() === 'registered') {
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>{{ t().businessCreate.registrationNumber }}</mat-label>
                  <input matInput [ngModel]="registrationNumber()" (ngModelChange)="registrationNumber.set($event)" autocomplete="off" [attr.maxlength]="maxChars" />
                  <mat-hint>{{ t().businessCreate.registrationHint }}</mat-hint>
                </mat-form-field>
              }
            </div>
            <p class="muted">{{ t().businessCreate.cannotChange }}</p>
            <button mat-flat-button type="button" matStepperNext [disabled]="!factsDone()">{{ t().common.next }}</button>
          </mat-step>

          <mat-step [completed]="usernameAvailable()" [label]="t().create.stepUsername">
            <mat-form-field appearance="outline" class="first" subscriptSizing="dynamic">
              <mat-label>{{ t().common.username }}</mat-label>
              <input matInput [ngModel]="username()" (ngModelChange)="username.set($event)" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" [placeholder]="t().create.usernamePlaceholder" />
              <mat-hint>{{ usernameHint() }}</mat-hint>
            </mat-form-field>
            <div>
              <button mat-button type="button" matStepperPrevious>{{ t().common.back }}</button>
              <button mat-flat-button type="button" matStepperNext [disabled]="!usernameAvailable()">{{ t().common.next }}</button>
            </div>
          </mat-step>

          <mat-step [completed]="picture() !== null" [label]="t().businessCreate.stepPicture">
            <p>{{ t().businessCreate.pictureHint }}</p>
            @if (stepper.selectedIndex === 2) {
              <app-camera quality="publicSelfie" [pick]="true" (photo)="picture.set($event)" (cleared)="picture.set(null)" />
            }
            <div>
              <button mat-button type="button" matStepperPrevious>{{ t().common.back }}</button>
              <button mat-flat-button type="button" matStepperNext [disabled]="picture() === null">{{ t().common.next }}</button>
            </div>
          </mat-step>

          <mat-step [label]="t().common.create">
            @if (created()) {
              <p>{{ t().businessCreate.created }}</p>
              <button mat-flat-button type="button" (click)="continue()">{{ t().common.continue }}</button>
            } @else {
              <p>{{ t().businessCreate.passkeyHint }}</p>
              <app-agree-ticks [(terms)]="agreedTerms" [(adult)]="adult" [disabled]="busy()" />
              @if (busy()) {
                <mat-progress-bar mode="indeterminate"></mat-progress-bar>
              }
              @if (error(); as text) {
                <p class="error">{{ text }}</p>
              }
              <div>
                <button mat-button type="button" matStepperPrevious [disabled]="busy()">{{ t().common.back }}</button>
                <button mat-flat-button type="button" (click)="create()" [disabled]="busy() || !bothTicked()">{{ t().businessCreate.createButton }}</button>
              </div>
            }
          </mat-step>
        </mat-stepper>
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    .what { max-width: 640px; }
    .kinds { display: flex; flex-direction: column; margin-bottom: 12px; }
    .fields { display: flex; flex-wrap: wrap; gap: 8px; }
    mat-form-field { width: 260px; max-width: 100%; margin-bottom: 8px; }
    mat-form-field.first { margin-top: 8px; }
    .muted { max-width: 640px; color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
    button + button { margin-left: 8px; }
  `,
})
export class BusinessCreatePage {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly passkey = inject(PasskeyService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly maxChars = MAX_CHARS;
  protected readonly countries = computed(() => countryOptions(this.lang.tag()));
  /** The kind of the business; null until the person has picked one. */
  protected readonly kind = signal<'solo' | 'registered' | null>(null);
  protected readonly name = signal('');
  protected readonly country = signal<string | null>(null);
  protected readonly registrationNumber = signal('');
  protected readonly username = signal('');
  protected readonly usernameHint = signal(this.t().create.usernameRule);
  protected readonly usernameAvailable = signal(false);
  protected readonly picture = signal<Photo | null>(null);
  /** The two boxes of the last step, as the person has ticked them: the Terms of Service with the Privacy Policy, and being an adult. */
  protected readonly agreedTerms = signal(false);
  protected readonly adult = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly created = signal(false);

  /** The bar is the one character a business's name may not hold: the name is a part of the pod's public ledger id (docs/public-ledger-id.md, section 9). It is looked for in the form the name has inside the id, where the full-width bar is a bar too (holdsBar). */
  protected readonly nameHasBar = computed(() => holdsBar(this.name()));

  /** The first step is done with a kind picked, a name that holds no bar, a country and, for a registered business, its number. */
  protected readonly factsDone = computed(() => {
    const name = this.name().trim();
    if (this.kind() === null || name === '' || Array.from(name).length > MAX_CHARS || this.nameHasBar() || this.country() === null) return false;
    if (this.kind() === 'solo') return true;
    const number = this.registrationNumber().trim();
    return number !== '' && Array.from(number).length <= MAX_CHARS;
  });

  /** True once both boxes of the last step are ticked: the button that makes the business pod is off until then. */
  protected bothTicked(): boolean {
    return this.agreedTerms() && this.adult();
  }

  constructor() {
    // The username check, debounced 400 ms, as typed: the personal Create page's.
    let timer: ReturnType<typeof setTimeout> | null = null;
    effect(() => {
      const typed = this.username().trim().toLowerCase();
      untracked(() => {
        this.usernameAvailable.set(false);
        if (timer) clearTimeout(timer);
        if (typed === '') {
          this.usernameHint.set(this.t().create.usernameRule);
          return;
        }
        this.usernameHint.set(this.t().common.checking);
        timer = setTimeout(() => void this.checkUsername(typed), USERNAME_DEBOUNCE_MS);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      if (timer) clearTimeout(timer);
    });
  }

  private async checkUsername(typed: string): Promise<void> {
    const res = await this.api.checkUsername(typed, true);
    if (this.username().trim().toLowerCase() !== typed) return;
    if (!res.ok) {
      this.usernameHint.set(reasonOf(res));
      return;
    }
    this.usernameAvailable.set(res.body.available);
    this.usernameHint.set(res.body.available ? this.t().create.usernameAvailable(res.body.username) : this.t().create.usernameTaken(res.body.username));
  }

  /** Challenge, passkey with PRF under this address's own name, fresh session keys, the signed payload with `business`, then the id. */
  protected async create(): Promise<void> {
    const picture = this.picture();
    const country = this.country();
    const kind = this.kind();
    if (!picture || !country || !kind || !this.factsDone() || !this.bothTicked()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const username = this.username().trim().toLowerCase();
      const name = this.name().trim();
      const registrationNumber = kind === 'registered' ? this.registrationNumber().trim() : null;
      const challenge = await this.api.challenge('create');
      if (!challenge.ok || !challenge.body.anopodId) throw new Error(`/challenge: ${reasonOf(challenge)}`);
      const registration = await this.passkey.register(challenge.body.challenge, challenge.body.anopodId, username, name);
      const keys = this.crypto.generateSessionKeys();
      const payload = {
        anopodId: challenge.body.anopodId,
        challenge: challenge.body.challenge,
        username,
        business: { kind, name, country, registrationNumber },
        selfie: { contentType: picture.contentType, image: this.crypto.toBase64(picture.bytes) },
        passkey: registration.passkey,
        ephemeralAuthKey: this.crypto.toHex(keys.ecdsa.publicKey),
        ephemeralAuthKeyPq: this.crypto.toHex(keys.mldsa.publicKey),
      };
      const res = await this.api.createAnopod({ payload, signatures: this.crypto.signPayload(keys, payload) });
      if (!res.ok) throw new Error(`/create-anopod: ${reasonOf(res)}`);
      this.session.open(res.body.anopodId, keys, res.body.username);
      // The menu and the vouching page go by the pod's kind, which the status carries. So the status is set in the same step as the session, from what was just sent: a business pod is one from its first moment here. The masterpod's own status follows below, and should that read fail, the shell's next read, five seconds later, brings it.
      const sent: BusinessStatus = { kind, name, country, registrationNumber, person: null, requestedAt: null, approvals: 0, declinedAt: null, vouchedAt: null, anoCheckedAt: null, anoCheck: null };
      this.session.status.set({ anopodId: res.body.anopodId, vouched: false, vouchCount: 0, setupComplete: false, isSeed: false, isSuperSeed: false, bucketOneImages: 0, bucketTwoImages: 0, bucketTwoInfos: 0, business: sent });
      this.session.passkeyCredentialId.set(this.crypto.toHex(registration.rawId));
      this.session.firstName.set(name);
      this.session.lastName.set('');
      this.session.setPrfOutput(registration.prfOutput);
      this.session.setKeyBlobKey(registration.prfOutput ? await this.crypto.deriveKekKeys(registration.prfOutput) : null);
      const status = await this.api.checkAnopodStatus();
      if (status.ok) this.session.status.set(status.body);
      this.created.set(true);
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected continue(): void {
    void this.router.navigateByUrl('/vouching');
  }
}
