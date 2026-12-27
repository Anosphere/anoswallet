import { Injectable, inject } from '@angular/core';
import { AnoCloudToolsService } from './anocloudtools.service';
import { ConfigService } from './config.service';
import { CryptoService } from './crypto.service';
import { ApiResponse } from './log.service';
import { AnoStoreRequest, AnoStoreSave, AnoStoreTool, AnoStoreToolAbout, MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';

/** How long the wallet waits for the masterpod's answer to the list of the anoStore, to one tool of it, to the adding of a tool, and to the list of an added tool's earlier saves. Past it the call is answered like a request that got no answer. */
const ANSWER_TIMEOUT_MS = 30_000;

/** And for the answer to one request of an added tool's page, to the opening of a closed data store and to a restore: as long as anostore.js waits for the answer to a call, and as long as the wallet's server program lets a call run on which nothing moves. A write carries up to ten megabytes of records, and at an opening and at a restore the masterpod decrypts a whole blob. */
const DATA_TIMEOUT_MS = 120_000;

/** An added tool as far as the keys of its blobs need it: its id as the masterpod writes it, and for an anoCloudTool this pod's copy of the tool's secret, as /get-anotool handed it out. `secret` is null for a tool that one member has alone. */
export interface AddedTool {
  toolId: string;
  secret: string | null;
}

/** What the name of the folder of a tool of the anoStore can be: the masterpod's form, 1 to 40 small letters, digits and hyphens, with a letter or a digit first. A tool's host name is built from it. */
const FOLDER_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * The anoStore in this wallet: a place where a member finds a tool that
 * an approved maker made, and adds it. A tool of the anoStore is one
 * folder of files, made outside the wallet, which the masterpod holds.
 * Its files are served under the anoStore's own domain name, each tool
 * under a host name of its own (origin), and its maker can update it:
 * every member who has added the tool then has the updated one at its
 * next opening. This service reads the tools for
 * the page "anoStore" (anostore.page) and one tool for its own page
 * (anostore-tool.page), adds a tool, sends the requests of an added
 * tool's page to its data store (anostore-frame.ts), opens a closed data
 * store, and reads and restores an added tool's earlier saves
 * (anostore-saves.page).
 *
 * An added tool is a tool of the pod like one that Joy made
 * (anotools.service): it stands on the anoTools screen, counts toward the
 * pod's tools, is opened by /get-anotool and deleted by /delete-anotool.
 * A tool that its maker called cloud enabled can be added as an
 * anoCloudTool, for its owner and the members whom the owner invites
 * (anocloudtools.service): the owner's wallet then makes the tool's
 * secret and its key pair at the add, as it does for an anoCloudTool that
 * Joy makes, and inviting, leaving and removing are that service's.
 *
 * What an added tool saves is its data store: records, each a name and a
 * value of any JSON. While the tool is in use, and for an hour after, the
 * records are rows at the masterpod, not encrypted, and the tool's page
 * reads and writes the ones that it needs; no key travels. When the tool
 * has not been used for an hour, the masterpod encrypts all records as
 * one blob, under a key that it makes to a public key and keeps no copy
 * of, and deletes the rows: the data store is closed. The public key is
 * the anoPod's own for a tool that one member has alone, and the tool's
 * own for an anoCloudTool. At the next opening this wallet works the
 * blob's key out from the blob's head, with the private half that it
 * holds (CryptoService.storeBlobKey), and hands it to the masterpod,
 * which writes the records as rows again. The masterpod keeps the last
 * ten blobs of a tool, and the wallet shows them to the tool's owner as
 * its earlier saves: for a restore the wallet hands over the key of the
 * chosen one.
 *
 * A blob's key is the only key that the masterpod is given for an added
 * tool, each for the one request that carries it, and never the private
 * half of a key pair. The service keeps nothing of a tool and writes
 * nothing to the phone. The one thing that it holds, in the page's
 * memory, is the title of a tool that was added this moment, until the
 * anoTools screen has said so.
 */
@Injectable({ providedIn: 'root' })
export class AnoStoreService {
  private readonly api = inject(MasterpodApiService);
  private readonly cloudTools = inject(AnoCloudToolsService);
  private readonly config = inject(ConfigService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);

  /** The tool that was added right before the anoTools screen opens: its title, and the pod that added it. It is taken once (takeAdded). */
  private added: { pod: string; title: string } | null = null;

  /**
   * The origin of a tool of the anoStore, which is the URL of the tool's
   * folder: the tool's own host name, its folder's name in front of the
   * anoStore's domain name, as the wallet's server program names it
   * (anostoreUrl of /api/config, with a star in the folder's place). The
   * tool's page is the file index.html there, and every other file of
   * the folder is under it by its path. Null while the wallet's settings
   * are not read, with a server program that names no such URL, and for
   * a folder's name that is not in its form.
   */
  origin(folder: string): string | null {
    const url = this.config.config()?.anostoreUrl;
    return typeof url !== 'string' || !url.includes('*') || !FOLDER_NAME.test(folder) ? null : url.replace('*', folder);
  }

  /** The URL of the picture of a tool of the anoStore: the file icon.png of the tool's folder, under the tool's own host name. Null when the tool's origin is (origin). */
  picture(folder: string): string | null {
    const origin = this.origin(folder);
    return origin === null ? null : `${origin}/icon.png`;
  }

  /** The tools of the anoStore, the newest first. */
  list(): Promise<ApiResponse<{ tools: AnoStoreTool[] }>> {
    return this.api.listAnoStore(ANSWER_TIMEOUT_MS);
  }

  /** One tool of the anoStore, with the text of its about.md. */
  tool(storeToolId: string): Promise<ApiResponse<AnoStoreToolAbout>> {
    return this.api.getAnoStoreTool(storeToolId, ANSWER_TIMEOUT_MS);
  }

  /**
   * Adds a tool of the anoStore to this pod: for the member alone, or
   * with `shared` as an anoCloudTool, for the member and the people whom
   * they invite. For that the keys of a new anoCloudTool are made here
   * first, as the tool maker makes them for one that Joy makes
   * (AnoCloudToolsService.newKeys), and go with the request. After the
   * masterpod's yes the tool's title is noted for the anoTools screen,
   * which opens next and says that the tool is among the pod's tools
   * (takeAdded). Throws in a tab with no chat keys when the tool is to
   * be shared: nothing is sent then.
   */
  async add(tool: AnoStoreTool, shared: boolean): Promise<ApiResponse<{ toolId: string }>> {
    const pod = this.session.anopodId();
    const cloud = shared ? await this.cloudTools.newKeys() : null;
    const res = await this.api.addAnoStoreTool(tool.storeToolId, cloud, ANSWER_TIMEOUT_MS);
    if (res.ok && pod !== null) this.added = { pod, title: tool.title };
    return res;
  }

  /** The title of the tool that this pod added, once, for the anoTools screen that opens after an add: its line says that the tool is among the pod's tools. Null when none was added. Any page that asks takes what was noted, so the line never shows later. */
  takeAdded(): string | null {
    const added = this.added;
    this.added = null;
    return added !== null && added.pod === this.session.anopodId() ? added.title : null;
  }

  /** One request of an added tool's page to its data store: signs it and sends it, with the tool's id as this wallet read it. A request that got no answer in DATA_TIMEOUT_MS is answered like one that never arrived, with status 0. */
  data(toolId: string, taken: AnoStoreRequest): Promise<ApiResponse<unknown>> {
    return this.api.anoStoreData(toolId, taken, DATA_TIMEOUT_MS);
  }

  /**
   * The key of one blob of an added tool, as hex, worked out from the
   * blob's head with the key pair that the blob was encrypted to: the
   * pod's chat keys for a tool that one member has alone, and the tool's
   * own pair for an anoCloudTool. Null in a tab with no chat keys, for
   * an anoCloudTool whose copy of the secret does not open, and for a
   * head that is not one. The key's bytes are written over once the key
   * stands in the text as hex.
   */
  private async blobKey(tool: AddedTool, head: string): Promise<string | null> {
    const pair = tool.secret === null ? this.session.getChatKeys() : ((await this.cloudTools.keysOf(tool.toolId, tool.secret))?.pair ?? null);
    if (pair === null) return null;
    try {
      const key = await this.crypto.storeBlobKey(this.crypto.fromHex(head), pair);
      const hex = this.crypto.toHex(key);
      key.fill(0);
      return hex;
    } catch {
      return null;
    }
  }

  /** Opens the closed data store of an added tool: works out the key of its newest blob, which `blobId` and `head` name, and hands it to the masterpod, which writes the tool's records as rows again. True when the data store is open, also when somebody else in the tool opened it meanwhile. False when the key could not be worked out, so that nothing was sent, and when the masterpod refused or did not answer. */
  async open(tool: AddedTool, blobId: string, head: string): Promise<boolean> {
    const key = await this.blobKey(tool, head);
    if (key === null) return false;
    const res = await this.api.openAnoStoreData(tool.toolId, blobId, key, DATA_TIMEOUT_MS);
    return res.ok && res.body?.open === true;
  }

  /** The earlier saves of an added tool, the newest first: its blobs, each with the moment at which it was made; and how many of them the masterpod keeps, and after how many minutes without a use it makes one. Only the tool's owner is answered. */
  saves(toolId: string): Promise<ApiResponse<{ saves: AnoStoreSave[]; kept: number; minutesOpen: number }>> {
    return this.api.listAnoStoreSaves(toolId, ANSWER_TIMEOUT_MS);
  }

  /** Has an earlier save of an added tool restored: works out the key of that blob and hands it to the masterpod, which first keeps the tool's data as it is as one more save and then puts the chosen one in its place. Null when the key could not be worked out: nothing is sent then. */
  async restore(tool: AddedTool, save: AnoStoreSave): Promise<ApiResponse<{ restored: boolean }> | null> {
    const key = await this.blobKey(tool, save.head);
    return key === null ? null : this.api.restoreAnoStoreSave(tool.toolId, save.blobId, key, DATA_TIMEOUT_MS);
  }
}
