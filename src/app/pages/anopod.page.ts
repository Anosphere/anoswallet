import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../services/language.service';

/**
 * The anoPod page, at /anopod: the dashboard of what a person's anoPod
 * keeps for them. It is reached from the menu's entry anoPod, which
 * stands right after Wallet, and from Home's tile of the same name; a
 * business pod has neither. The page says in one sentence what an anoPod
 * keeps, and it has one part for each kind of thing. For now there is
 * one, Keepers: one sentence on what a keeper is, and two buttons, Upload
 * keepers (keepers-upload.page) and Your keepers (keepers.page).
 *
 * The page reads nothing and sends nothing.
 */
@Component({
  selector: 'app-anopod-page',
  imports: [RouterLink, MatButtonModule, MatCardModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().nav.anopod }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
        <p>{{ t().anopod.what }}</p>
        <h2>{{ t().anopod.keepers }}</h2>
        <p>{{ t().anopod.keepersWhat }}</p>
        <div class="buttons">
          <a mat-flat-button routerLink="/anopod/upload">{{ t().keepers.uploadTitle }}</a>
          <a mat-stroked-button routerLink="/anopod/keepers">{{ t().keepers.yoursTitle }}</a>
        </div>
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    h2 { font-size: 1.1rem; font-weight: 500; margin: 20px 0 4px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 12px 0 4px; }
  `,
})
export class AnoPodPage {
  protected readonly t = inject(LanguageService).words;
}
