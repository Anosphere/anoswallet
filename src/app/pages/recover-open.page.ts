import { Component, DestroyRef, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatStepper, MatStepperModule } from '@angular/material/stepper';
import { Router, RouterLink } from '@angular/router';
import { FindPasskeyComponent } from '../components/find-passkey.component';
import { IdentityFormComponent, IdentityFormState } from '../components/identity-form.component';
import { ConfigService } from '../services/config.service';
import { CryptoService } from '../services/crypto.service';
import { LanguageService } from '../services/language.service';
import { reasonOf } from '../services/log.service';
import { MasterpodApiService } from '../services/masterpod-api.service';
import { PasskeyService, Registration } from '../services/passkey.service';
import { businessIdsOf, holdsBar, identityIdsOf } from '../services/public-ledger-id';
import { RecoveryService } from '../services/recovery.service';
import { SharesService } from '../services/shares.service';

/** True for a contact email as the masterpod takes it: 3 to 254 characters with an @ that is not first. */
function isContactEmail(value: string): boolean {
  const chars = Array.from(value).length;
  return chars >= 3 && chars <= 254 && value.indexOf('@') > 0;
}

/** True for a contact phone as the masterpod takes it: 6 to 32 characters, each a digit, a space, +, - or a round bracket, with at least 6 digits. */
function isContactPhone(value: string): boolean {
  return value.length >= 6 && value.length <= 32 && /^[0-9 +()-]+$/.test(value) && value.replace(/[^0-9]/g, '').length >= 6;
}

/**
 * The locked-out stepper (wallet spec 12.3, /recover/open). 1. Your birth
 * record: the shared identity form; Next computes the lookup id on this
 * device with identityIdsOf and drops the public ledger id, asks every
 * keyholder at once who owns the lookup id (SharesService.findOwner, the
 * keyholder's /get-owner) and the masterpod for that pod's username
 * (/challenge openCase with the anoPod id; this challenge is never used
 * and expires), then drops the answers. A miss keeps the answers in the
 * form so one field can be fixed and Next pressed again. Since 2026-11-18
 * (masterpod spec 20) that /challenge carries the lookup id too, and a
 * case already open for it (409) stops the person here: the sentence
 * that a recovery case is already open, the answers dropped, and a Back
 * button to /recover, where Continue is. 2. Your account:
 * "We found your account: <username>", then a contact email and a contact
 * phone, both required (2026-11-12: a moderator texts first, and the email
 * is there when a text is not possible; as wallet case chats plan 1 had it
 * that same day one of the two was enough, and before that there was the
 * email alone): Next works once both boxes are filled in and both are
 * valid as the masterpod takes them.
 * 3. Open my case: /challenge (openCase, the anoPod id) gives a fresh
 * challenge and the username again; the passkey registration with the PRF
 * extension, the anoPod id as user handle and the username as its name;
 * the PRF output from the registration or, when it returned none, one
 * local assertion with a random challenge; KEK_prf; the recovery hybrid
 * pair and hybridKeyBlob; the ephemeral keys; /open-recovery-case, the
 * payload without a username, with contactEmail and contactPhone, both
 * trimmed. On 201 the recovery session is open, both contacts are kept in
 * RecoveryService and the page goes to /recover/case. Since 2026-11-18
 * (masterpod spec 20): a line above the button says to open a case only
 * if Log in does not work; this /challenge carries the lookup id too and
 * answers the credential ids of the pod's passkeys, which the
 * registration takes as its exclude list; a device that already holds
 * one of them makes no new passkey, and the page then says that the
 * person is not locked out, with a button to the start page, and opens
 * no case.
 *
 * Since 2026-11-18 (wallet spec 12.3) the page opens with the
 * walk-through "Find your passkey first" (find-passkey.component.ts),
 * and the stepper shows once the person has gone through it in this
 * visit; nothing keeps that.
 *
 * In the business edition (wallet spec 14.3) step 1 asks two things more,
 * above the birth record: the name of the business, and the username of
 * the person's personal anoPod. Next asks the masterpod for that anoPod's
 * id (/get-anopod-id, which needs no login), and makes the lookup id as a
 * business pod's is made (docs/public-ledger-id.md, section 9). So at this
 * address one typed thing is sent, the username, and the line above the
 * birth record says so. From there the page is the one it is for a
 * personal anoPod: the recovery passkey is made under the business
 * address's own name. Which address this is decides how the ids are made,
 * so Next reads the configuration before it looks anything up.
 */
@Component({
  selector: 'app-recover-open-page',
  imports: [FormsModule, MatStepperModule, MatFormFieldModule, MatInputModule, MatButtonModule, MatCardModule, MatProgressBarModule, RouterLink, FindPasskeyComponent, IdentityFormComponent],
  template: `
    @if (!checked()) {
      <app-find-passkey (done)="checked.set(true)" />
    } @else {
      <div #formTop></div>
      <mat-card appearance="outlined">
        <mat-card-header>
          <mat-card-title>{{ t().common.lockedOut }}</mat-card-title>
          <mat-card-subtitle>{{ t().recoverOpen.subtitle }}</mat-card-subtitle>
        </mat-card-header>
        <mat-card-content>
          <mat-stepper linear orientation="vertical" #stepper>
            <mat-step [completed]="anopodId() !== null" [label]="t().recoverOpen.stepRecord">
              @if (config.businessEdition()) {
                <p>{{ t().recoverOpen.businessText }}</p>
                <div class="fields">
                  <mat-form-field appearance="outline" subscriptSizing="dynamic">
                    <mat-label>{{ t().recoverOpen.businessName }}</mat-label>
                    <input matInput [ngModel]="businessName()" (ngModelChange)="businessName.set($event)" autocomplete="organization" />
                    <mat-hint>{{ t().recoverOpen.businessNameHint }}</mat-hint>
                  </mat-form-field>
                  <mat-form-field appearance="outline" subscriptSizing="dynamic">
                    <mat-label>{{ t().recoverOpen.personUsername }}</mat-label>
                    <input matInput [ngModel]="personUsername()" (ngModelChange)="personUsername.set($event)" autocapitalize="none" autocorrect="off" spellcheck="false" />
                    <mat-hint>{{ t().recoverOpen.personUsernameHint }}</mat-hint>
                  </mat-form-field>
                </div>
              }
              <p>{{ config.businessEdition() ? t().recoverOpen.businessRecordText : t().recoverOpen.recordText }}</p>
              <app-identity-form [state]="form" />
              @if (computing()) {
                <mat-progress-bar mode="indeterminate"></mat-progress-bar>
                <p class="muted">{{ t().recoverOpen.finding }}</p>
              }
              @if (lookupError(); as text) {
                <p class="error">{{ text }}</p>
              }
              @if (caseOpen()) {
                <p><a mat-stroked-button routerLink="/recover">{{ t().common.back }}</a></p>
              }
              @if (anopodId() !== null && !form.complete()) {
                <p class="muted">{{ t().recoverOpen.computed }}</p>
              }
              <button mat-flat-button type="button" (click)="next(stepper)" [disabled]="computing() || (!recordComplete() && anopodId() === null)">{{ t().common.next }}</button>
            </mat-step>

            <mat-step [completed]="whoDone()" [label]="t().recoverOpen.stepWho">
              <p>{{ t().recoverOpen.foundAccount(foundUsername()) }}</p>
              <p>{{ t().recoverOpen.contactText }}</p>
              <div class="fields">
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>{{ t().recoverOpen.contactEmail }}</mat-label>
                  <input matInput type="email" [ngModel]="email()" (ngModelChange)="email.set($event)" autocomplete="email" />
                  <mat-hint>{{ t().recoverOpen.emailHint }}</mat-hint>
                </mat-form-field>
              </div>
              <div class="fields">
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-label>{{ t().recoverOpen.contactPhone }}</mat-label>
                  <input matInput type="tel" [ngModel]="phone()" (ngModelChange)="phone.set($event)" autocomplete="tel" />
                  <mat-hint>{{ t().recoverOpen.phoneHint }}</mat-hint>
                </mat-form-field>
              </div>
              <div>
                <button mat-button type="button" matStepperPrevious>{{ t().common.back }}</button>
                <button mat-flat-button type="button" matStepperNext [disabled]="!whoDone()">{{ t().common.next }}</button>
              </div>
            </mat-step>

            <mat-step [label]="t().recoverOpen.openCase">
              <p>{{ t().recoverOpen.passkeyText }}</p>
              <p>{{ t().recoverOpen.onlyIfLockedOut }}</p>
              @if (busy()) {
                <mat-progress-bar mode="indeterminate"></mat-progress-bar>
              }
              @if (error(); as text) {
                <p class="error">{{ text }}</p>
              }
              @if (hasPasskey()) {
                <p>{{ t().recoverOpen.notLockedOut }}</p>
                <p><a mat-flat-button routerLink="/">{{ t().recoverOpen.toStart }}</a></p>
              }
              <div>
                <button mat-button type="button" matStepperPrevious [disabled]="busy()">{{ t().common.back }}</button>
                <button mat-flat-button type="button" (click)="open()" [disabled]="busy()">{{ t().recoverOpen.openCase }}</button>
              </div>
            </mat-step>
          </mat-stepper>
        </mat-card-content>
      </mat-card>
    }
  `,
  styles: `
    .fields { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 8px; }
    mat-form-field { width: 280px; max-width: 100%; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
    button + button { margin-left: 8px; }
  `,
})
export class RecoverOpenPage {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly passkey = inject(PasskeyService);
  private readonly recovery = inject(RecoveryService);
  private readonly shares = inject(SharesService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  protected readonly config = inject(ConfigService);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  /** The person went through the walk-through (find-passkey.component.ts) in this visit, and the stepper shows. Nothing keeps it: a reload or a new visit starts the walk-through again. */
  protected readonly checked = signal(false);
  protected readonly form = new IdentityFormState();
  /** The business edition's two boxes above the birth record (wallet spec 14.3): the name of the business, and the username of the person's personal anoPod. */
  protected readonly businessName = signal('');
  protected readonly personUsername = signal('');
  /** Step 1 can be sent: the birth record is whole and, in the business edition, both boxes are filled in. */
  protected readonly recordComplete = computed(() => this.form.complete() && (!this.config.businessEdition() || (this.businessName().trim() !== '' && this.personUsername().trim() !== '')));
  /** What step 1 ends with: the lookup id, the anoPod id the keyholders named for it, and that pod's username from the masterpod. */
  protected readonly lookupId = signal<string | null>(null);
  protected readonly anopodId = signal<string | null>(null);
  protected readonly foundUsername = signal('');
  /** Step 1's work in progress: the lookup id, the keyholders, the masterpod. */
  protected readonly computing = signal(false);
  protected readonly lookupError = signal<string | null>(null);
  /** The masterpod answered that a case is already open. */
  protected readonly caseOpen = signal(false);
  protected readonly email = signal('');
  protected readonly phone = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** The device refused the new passkey because it already holds one of the anoPod's. */
  protected readonly hasPasskey = signal(false);
  /** The top of the card: when the card takes the walk-through's place, the page scrolls there. */
  private readonly formTop = viewChild<ElementRef<HTMLElement>>('formTop');

  /** Step 2 is done when both boxes are filled in and both are valid (2026-11-12; until then one of the two was enough). An empty box is not valid. */
  protected readonly whoDone = computed(() => isContactEmail(this.email().trim()) && isContactPhone(this.phone().trim()));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dropRecord());
    // The walk-through ends at the bottom of its last screen; the card that takes its place starts at its top.
    afterRenderEffect(() => {
      if (this.checked()) this.formTop()?.nativeElement.scrollIntoView({ block: 'nearest' });
    });
  }

  /**
   * Step 1's Next: the lookup id from the answers (scrypt takes well under a
   * second), every keyholder asked who owns it, the masterpod asked for the
   * account's username; found, the answers are dropped and the stepper moves
   * on. Not found, no keyholder reached, or the masterpod refused: the line
   * under the form says so and the answers stay, so one field can be fixed
   * and Next pressed again. Since 2026-11-18 the lookup id goes to the
   * masterpod with that request, and one refusal drops the answers: a case
   * already open for the lookup id (409). The account was found, so the
   * line says that a recovery case is already open, and the Back button to
   * /recover shows under it.
   */
  protected async next(stepper: MatStepper): Promise<void> {
    const answers = this.form.answers();
    if (answers && this.recordComplete()) {
      this.computing.set(true);
      this.lookupError.set(null);
      this.caseOpen.set(false);
      try {
        // Let the progress bar paint before scrypt blocks the thread.
        await new Promise((resolve) => setTimeout(resolve, 20));
        // The address decides how the ids are made. Without the configuration the page would look for a personal anoPod at the business address, so it is read first; when it only arrives now, the two boxes of the business edition have just shown and are empty, and Next waits for them.
        let business: boolean;
        try {
          business = (await this.config.load()).edition === 'business';
        } catch (err) {
          this.lookupError.set(err instanceof Error ? err.message : String(err));
          return;
        }
        if (!this.recordComplete()) {
          // The configuration has only just arrived, at this tap: the two boxes of the business edition show now, above the birth record, and are empty.
          this.lookupError.set(this.t().recoverOpen.businessText);
          return;
        }
        let ids;
        if (business) {
          // A name with a bar is no business pod's name: told before the masterpod is asked.
          if (holdsBar(this.businessName())) {
            this.lookupError.set(this.t().recoverOpen.notFoundBusiness);
            return;
          }
          // A business pod's ids hold the id of the person's personal anoPod: the masterpod is asked for it by its username, with no login.
          const person = await this.api.getAnopodId(this.personUsername().trim().toLowerCase());
          if (!person.ok) {
            this.lookupError.set(person.status === 404 || person.status === 400 ? this.t().recoverOpen.noSuchUsername : `/get-anopod-id: ${reasonOf(person)}`);
            return;
          }
          ids = businessIdsOf({ name: this.businessName(), personAnopodId: person.body.anopodId }, answers);
        } else {
          ids = identityIdsOf(answers);
        }
        const owner = await this.shares.findOwner(ids.lookupId);
        if (!owner.found) {
          this.lookupError.set(owner.answered === 0 ? this.t().recoverOpen.keyholdersUnreachable : business ? this.t().recoverOpen.notFoundBusiness : this.t().recoverOpen.notFound);
          return;
        }
        // The account's username. This challenge is never used: CHALLENGE_SECONDS
        // (120) is too short to carry to step 3, and the masterpod sweeps it
        // with the expired ones. Since 2026-11-18 the lookup id goes along: a
        // case already open for it is refused here (409), before any passkey
        // is made.
        const challenge = await this.api.challenge('openCase', owner.anopodId, ids.lookupId);
        if (!challenge.ok) {
          if (challenge.status === 409) {
            this.lookupError.set(this.t().recoverOpen.alreadyOpen);
            this.caseOpen.set(true);
            this.dropRecord();
            return;
          }
          this.lookupError.set(`/challenge: ${reasonOf(challenge)}`);
          return;
        }
        this.lookupId.set(ids.lookupId);
        this.anopodId.set(owner.anopodId);
        this.foundUsername.set(challenge.body.username ?? '');
        this.dropRecord();
      } finally {
        this.computing.set(false);
      }
      // The linear stepper only moves once the step's [completed] binding has
      // been rendered true, so wait for that render before asking it to.
      await new Promise<void>((resolve) => afterNextRender(() => resolve(), { injector: this.injector }));
    }
    if (this.anopodId() !== null) stepper.next();
  }

  /** Drops what step 1 holds: the birth record and, in the business edition, the two boxes above it. */
  private dropRecord(): void {
    this.form.reset();
    this.businessName.set('');
    this.personUsername.set('');
  }

  /**
   * Step 3: the challenge, the recovery passkey named with the username, the
   * PRF output, the hybrid pair, the signed payload, the case. Since
   * 2026-11-18 the challenge request carries the lookup id, so a case
   * already open for it is refused there (409) and its sentence shows; and
   * the registration takes the credential ids of the pod's passkeys, from
   * the challenge's answer, as its exclude list. A device that already
   * holds one of them refuses: hasPasskey is set, and no case is opened.
   */
  protected async open(): Promise<void> {
    const lookupId = this.lookupId();
    const anopodId = this.anopodId();
    if (!lookupId || !anopodId) return;
    this.busy.set(true);
    this.error.set(null);
    this.hasPasskey.set(false);
    try {
      const contactEmail = this.email().trim();
      const contactPhone = this.phone().trim();
      const challenge = await this.api.challenge('openCase', anopodId, lookupId);
      if (!challenge.ok) {
        throw new Error(challenge.status === 409 ? this.t().recoverOpen.alreadyOpen : `/challenge: ${reasonOf(challenge)}`);
      }
      if (!challenge.body.anopodId) throw new Error(this.t().recoverOpen.noAnopodId);
      const username = challenge.body.username ?? this.foundUsername();
      const exclude = (challenge.body.credentialIds ?? []).map((id) => this.crypto.fromHex(id));
      let registration: Registration;
      try {
        registration = await this.passkey.register(challenge.body.challenge, challenge.body.anopodId, username, username, exclude);
      } catch (err) {
        // The device already holds one of the anoPod's passkeys: the person is not locked out.
        if (err instanceof DOMException && err.name === 'InvalidStateError') {
          this.hasPasskey.set(true);
          return;
        }
        throw err;
      }
      let prf = registration.prfOutput;
      if (!prf) {
        // The authenticator gave no PRF output at registration: one local assertion with a random challenge gets it.
        prf = (await this.passkey.assert(this.crypto.randomHex(32))).prfOutput;
      }
      const kek = await this.crypto.deriveKekPrf(prf);
      const hybrid = this.crypto.generateHybridKeys();
      const hybridKeyBlob = await this.crypto.wrapHybridPrivateKey(hybrid, kek);
      const keys = this.crypto.generateSessionKeys();
      const payload = {
        anopodId: challenge.body.anopodId,
        challenge: challenge.body.challenge,
        lookupId,
        // Both contacts, always: the masterpod refuses a case that lacks one of them.
        contactEmail,
        contactPhone,
        passkey: registration.passkey,
        hybridKey: this.crypto.hybridPublicKeyOf(hybrid),
        hybridKeyBlob: this.crypto.toHex(hybridKeyBlob),
        ephemeralAuthKey: this.crypto.toHex(keys.ecdsa.publicKey),
        ephemeralAuthKeyPq: this.crypto.toHex(keys.mldsa.publicKey),
      };
      const res = await this.api.openRecoveryCase({ payload, signatures: this.crypto.signPayload(keys, payload) });
      if (!res.ok) {
        throw new Error(res.status === 409 ? this.t().recoverOpen.alreadyOpen : `/open-recovery-case: ${reasonOf(res)}`);
      }
      this.recovery.open(res.body.caseId, keys, res.body.status);
      this.recovery.username.set(username);
      this.recovery.contactEmail.set(contactEmail || null);
      this.recovery.contactPhone.set(contactPhone || null);
      this.recovery.lookupId.set(lookupId);
      this.recovery.setPrfOutput(prf);
      this.recovery.setKekPrf(kek);
      this.recovery.setHybridKeys(hybrid);
      this.lookupId.set(null);
      this.anopodId.set(null);
      this.foundUsername.set('');
      await this.router.navigateByUrl('/recover/case');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }
}
