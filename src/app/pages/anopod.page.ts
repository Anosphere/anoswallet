import { Component, inject } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../services/language.service';

/**
 * The anoPod page, at /anopod: what a person's anoPod holds for them, as
 * a screen of icons. It is reached from the menu's entry anoPod, which
 * stands right after Wallet, and from Home's tile of the same name; a
 * business pod has neither. The page shows three icons, each on a square
 * with its name under it, and nothing else: Keepers, which opens the
 * keepers' page (keepers-home.page), anoTools, which opens the anoTools
 * screen (anotools.page), and anoShare, which opens the page of the
 * keepers that other members share with this person and of this person's
 * own anoCircles (anoshare.page).
 *
 * The page reads nothing and sends nothing.
 */
@Component({
  selector: 'app-anopod-page',
  imports: [RouterLink, MatCardModule, MatIconModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-content>
        <nav class="grid" [attr.aria-label]="t().nav.anopod">
          <a class="tile" routerLink="/anopod/keepers-home">
            <span class="square"><mat-icon>photo_library</mat-icon></span>
            <span class="name">{{ t().anopod.keepers }}</span>
          </a>
          <a class="tile" routerLink="/anopod/tools">
            <span class="square"><mat-icon>widgets</mat-icon></span>
            <span class="name">{{ t().anotools.title }}</span>
          </a>
          <a class="tile" routerLink="/anopod/share">
            <span class="square"><mat-icon>group</mat-icon></span>
            <span class="name">{{ t().anoshare.title }}</span>
          </a>
        </nav>
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 16px 8px; margin: 16px 0 8px; }
    .tile { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 0; color: var(--mat-sys-on-surface); text-decoration: none; }
    .square { width: 64px; height: 64px; border-radius: 16px; display: flex; align-items: center; justify-content: center; background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); }
    .square mat-icon { width: 32px; height: 32px; font-size: 32px; }
    .name { max-width: 100%; font-size: 13px; line-height: 1.3; text-align: center; overflow-wrap: anywhere; }
  `,
})
export class AnoPodPage {
  protected readonly t = inject(LanguageService).words;
}
