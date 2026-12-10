import { Injectable, inject } from '@angular/core';
import { CryptoService } from './crypto.service';
import { ApiResponse } from './log.service';
import { AnoTool, AnoToolItem, MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/** How long the wallet waits for the masterpod's answer to one press of a tool's button. Past it the press is answered like a request that got no answer. */
const PRESS_TIMEOUT_MS = 30_000;

/** The colours of the square behind a tool's icon, by the names that a tool carries. */
const COLOURS: Record<string, string> = {
  red: '#c62828',
  orange: '#ef6c00',
  yellow: '#f9a825',
  green: '#2e7d32',
  teal: '#00796b',
  blue: '#1565c0',
  purple: '#6a1b9a',
  grey: '#546e7a',
};

/** The icons that a tool can carry, each the name of one of the wallet's own icons. */
const ICONS = new Set([
  'photo_camera',
  'menu_book',
  'receipt_long',
  'pets',
  'style',
  'restaurant',
  'local_florist',
  'school',
  'work',
  'savings',
  'directions_car',
  'fitness_center',
  'checklist',
  'sell',
  'group',
  'construction',
  'music_note',
  'travel_explore',
  'medical_services',
  'star',
]);

/** The colour of the square behind a tool's icon. A name that the wallet does not know is drawn grey. */
export function toolColour(name: string): string {
  return Object.hasOwn(COLOURS, name) ? COLOURS[name] : COLOURS['grey'];
}

/** True when a tool's icon is drawn dark on its square: on yellow. On every other colour it is white. */
export function toolIconDark(name: string): boolean {
  return name === 'yellow';
}

/** The name of a tool's icon as the wallet draws it, or null for a name that is none of the wallet's icons for a tool: the square then stays empty. */
export function toolIcon(name: string): string | null {
  return ICONS.has(name) ? name : null;
}

/**
 * anoTools in this wallet: the small apps that a member has in their
 * anoPod. A tool is one page of HTML and CSS with no script, and its
 * buttons; the masterpod holds it and does its work. This service reads
 * a pod's tools for the anoTools screen (anotools.page), reads one tool
 * for its own page (anotool.page), and sends a press of one of the
 * tool's buttons.
 *
 * What a tool saved is encrypted at the masterpod with the tool's key,
 * 32 bytes that this wallet works out from the anoPod encryption key and
 * the tool's id (CryptoService.toolKey). Every press carries that key,
 * inside its signed request, so a tool works only while the wallet is
 * logged in and holds the anoPod encryption key. The masterpod is given
 * no other key.
 *
 * The service holds nothing: a tool is read again at every opening, and
 * nothing of a tool is written to the phone.
 */
@Injectable({ providedIn: 'root' })
export class AnoToolsService {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);

  /** The pod's tools, in the order in which they were made. */
  list(): Promise<ApiResponse<{ tools: AnoToolItem[] }>> {
    return this.api.listAnoTools();
  }

  /** One tool of this pod, whole, with its id as the masterpod writes it. */
  get(toolId: string): Promise<ApiResponse<{ toolId: string; tool: AnoTool }>> {
    return this.api.getAnoTool(toolId);
  }

  /**
   * One press of a button of a tool's page: works out the tool's key,
   * signs the request and sends it, with what the button's anoSkill
   * takes in `taken`. `toolId` is the id that the masterpod answered the
   * tool under. Null when the anoPod encryption key is not in the
   * wallet's memory: nothing is sent then. A press that got no answer in
   * PRESS_TIMEOUT_MS is answered like a request that never arrived, with
   * status 0.
   */
  async press<T>(toolId: string, button: string, taken: Record<string, unknown>): Promise<ApiResponse<T> | null> {
    const encryptionKey = this.session.getEncryptionKey();
    if (encryptionKey === null) return null;
    const toolKey = this.crypto.toHex(await this.crypto.toolKey(encryptionKey, toolId));
    return this.api.pressAnoToolButton<T>({ ...taken, toolId, button, toolKey }, PRESS_TIMEOUT_MS);
  }

  /** A new id for an entry that a tool saves: 32 random bytes as hex. The wallet makes it, so that a save which is sent a second time is saved once. */
  newEntryId(): string {
    return this.crypto.randomHex(32);
  }
}
