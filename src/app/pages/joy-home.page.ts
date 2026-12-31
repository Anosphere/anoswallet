import { Component, inject } from '@angular/core';
import { MatCardModule } from '@angular/material/card';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../services/language.service';

/**
 * The Joy screen, at /joy: what Joy does for a member, as a screen of
 * icons. It is reached from the menu's entry Joy and from Home's tile of
 * the same name. The page shows two icons, each a picture on a rounded
 * square with its name under it, as a tool of the anoStore has its own
 * picture on the anoTools screen, and nothing else: anoCut, which opens
 * the wallet's video editor (anocut.page), and joyChat, which opens the
 * member's chat with Joy (joy.page).
 *
 * The two pictures are files of the build's folder joy-icons, 512 by 512
 * pixels each: a new picture takes the place of a file there under the
 * same name. One more icon is one more file and one more link here.
 *
 * The page reads nothing and sends nothing.
 */
@Component({
  selector: 'app-joy-home-page',
  imports: [RouterLink, MatCardModule],
  template: `
    <mat-card appearance="outlined">
      <mat-card-content>
        <nav class="grid" [attr.aria-label]="t().nav.joy">
          <a class="tile" routerLink="/joy/anocut">
            <img class="square" src="/joy-icons/anocut.png" alt="" width="64" height="64" />
            <span class="name">{{ t().anocut.title }}</span>
          </a>
          <a class="tile" routerLink="/joy/chat">
            <img class="square" src="/joy-icons/joychat.png" alt="" width="64" height="64" />
            <span class="name">{{ t().joy.chatIcon }}</span>
          </a>
        </nav>
      </mat-card-content>
    </mat-card>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: 16px 8px; margin: 16px 0 8px; }
    .tile { display: flex; flex-direction: column; align-items: center; gap: 6px; min-width: 0; color: var(--mat-sys-on-surface); text-decoration: none; }
    .square { display: block; width: 64px; height: 64px; border-radius: 16px; object-fit: cover; background: var(--mat-sys-surface-container-high); }
    .name { max-width: 100%; font-size: 13px; line-height: 1.3; text-align: center; overflow-wrap: anywhere; }
  `,
})
export class JoyHomePage {
  protected readonly t = inject(LanguageService).words;
}
