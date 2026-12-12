import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../services/language.service';

/**
 * The keepers' page, at /anopod/keepers-home: where a person's keepers
 * begin. It is reached by the icon Keepers of the anoPod page
 * (anopod.page). The page says in one sentence what a keeper is, and it
 * has two buttons: Upload keepers (keepers-upload.page) and Your keepers
 * (keepers.page).
 *
 * The page reads nothing and sends nothing.
 */
@Component({
  selector: 'app-keepers-home-page',
  imports: [RouterLink, MatButtonModule, MatCardModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-header>
        <mat-card-title>{{ t().anopod.keepers }}</mat-card-title>
      </mat-card-header>
      <mat-card-content>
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
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 12px 0 4px; }
  `,
})
export class KeepersHomePage {
  protected readonly t = inject(LanguageService).words;
}
