import { Injectable } from '@angular/core';
import { x25519 } from '@noble/curves/ed25519.js';
import { p256 } from '@noble/curves/nist.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, concatBytes, hexToBytes, randomBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import { ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
import { ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
import canonicalize from 'canonicalize';
import { combine, split } from 'shamir-secret-sharing';
import { Bytes, toBuffer } from './passkey.service';

// --- the masterpod side (the keyholder test app's crypto.service.ts) ---------

/** A keyholder's hybrid public key as /get-keyholder-public-key answers it: X25519 (32 bytes) and ML-KEM-1024 (1568 bytes), hex. */
export interface HybridPublicKey {
  x25519: string;
  mlkem: string;
}

/** A key pair of either signature algorithm; secret material stays in memory only. */
export interface SigningKey {
  algorithm: KeyAlgorithm;
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

export type KeyAlgorithm = 'P-256' | 'ML-DSA-87';

/** The ephemeral session keys: fresh P-256 and ML-DSA-87 pairs at every create and unlock. */
export interface SessionKeys {
  ecdsa: SigningKey;
  mldsa: SigningKey;
}

/** Both signatures over one payload, hex: the pod envelope's and the account envelope's. */
export interface Signatures {
  ecdsa: string;
  mldsa: string;
}

/** A signed envelope: the payload and its two signatures. */
export interface Envelope {
  payload: Record<string, unknown>;
  signatures: Signatures;
}

/**
 * The chat key pair of the masterpod spec section 7: a P-256 scalar and an
 * ML-KEM-1024 seed (the 96 bytes inside chatPrivateKeyBlob) with the keys
 * derived from them. kemSecret is the expanded decapsulation key, kept so
 * unwrapping a room key does not re-run keygen.
 */
export interface ChatKeys {
  p256Secret: Uint8Array;
  kemSeed: Uint8Array;
  p256Public: Uint8Array;
  kemPublic: Uint8Array;
  kemSecret: Uint8Array;
}

/** The two public keys the backup code derives; the server stores them for recovery later. */
export interface BackupCodeKeys {
  p256Public: Uint8Array;
  mldsaPublic: Uint8Array;
}

/**
 * The recovery hybrid pair of masterpod spec 12.6: an X25519 secret and an
 * ML-KEM-1024 seed (the 96 bytes inside hybridKeyBlob) with the keys derived
 * from them, the shape of the keyholders' receiving keys. The public halves
 * are the case's hybridKey; the bankers encrypt shares to them. kemSecret is
 * the expanded decapsulation key, kept so opening a share does not re-run
 * keygen.
 */
export interface HybridKeys {
  x25519Secret: Uint8Array;
  kemSeed: Uint8Array;
  x25519Public: Uint8Array;
  kemPublic: Uint8Array;
  kemSecret: Uint8Array;
}

// --- the anos side (the anos test app's crypto.service.ts) ------------------

/** The eight key roles of a create-account transaction, in schema order. */
export const KEY_ROLES = [
  'key1',
  'postQuantumKey1',
  'key2',
  'postQuantumKey2',
  'breakGlassKey',
  'breakGlassPostQuantumKey',
  'walletKey',
  'walletPostQuantumKey',
] as const;

export type KeyRole = (typeof KEY_ROLES)[number];

/** The six roles the browser holds keys for; the wallet pair is the signing server's. */
export const BROWSER_KEY_ROLES = KEY_ROLES.filter((role) => !role.startsWith('wallet')) as readonly BrowserKeyRole[];

export type BrowserKeyRole = Exclude<KeyRole, 'walletKey' | 'walletPostQuantumKey'>;

/** One signing key per browser-held role. Secret material stays in memory only. */
export type BrowserAccountKeys = Record<BrowserKeyRole, SigningKey>;

/** The wallet pair's public keys as /api/sign/<n>/public-keys answers them, hex. */
export interface WalletPublicKeys {
  walletKey: string;
  walletPostQuantumKey: string;
}

/** The account types the wallet can create; the validators store one as accounts.type. */
export const ACCOUNT_TYPES = ['spending', 'guarded', 'vault', 'assisted'] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number];

export interface CreateAccountPayload {
  accountId: string;
  accountType: AccountType;
  createdAt: string;
  transactionId: string;
  transactionType: 'accountCreation';
  publicKeys: Record<KeyRole, string>;
}

/** A creation as the browser builds it (six signatures) and as /api/sign/<n> returns it (eight). */
export interface CreateAccountTransaction {
  payload: CreateAccountPayload;
  signatures: Partial<Record<KeyRole, string>>;
}

/**
 * The secret halves of pair one and pair two, the 128 bytes inside the
 * key blob with both pairs:
 * key1 scalar (32) || postQuantumKey1 seed (32) || key2 scalar (32) ||
 * postQuantumKey2 seed (32). The public keys come back from them. Since
 * 2026-11-20 that blob is no longer what the wallet is handed as keyBlob:
 * the masterpod keeps it, and hands out the first key blob, pair one's
 * 64 bytes alone (wrapFirstKeyBlob), once an account has one.
 */
export interface AccountSecrets {
  key1Scalar: Uint8Array;
  postQuantumKey1Seed: Uint8Array;
  key2Scalar: Uint8Array;
  postQuantumKey2Seed: Uint8Array;
}

/**
 * Thrown by unwrapKeyBlob and by pairOneFromKeyBlob (which opens the blob
 * itself since 2026-11-20, and no longer through unwrapKeyBlob) when a
 * keyBlob does
 * not open under the key blob key: the blob was wrapped under the key of
 * another passkey, the one that was lost, or was changed. Since 2026-11-08
 * the pages show such an account as lost (wallet spec 8.2); nothing
 * re-wraps or recovers its keys.
 */
export class KeyBlobLostError extends Error {
  constructor() {
    super('the key blob does not open under the key blob key: the account keys are lost');
    this.name = 'KeyBlobLostError';
  }
}

/** Pair one and pair two as signing keys. */
export type PairKeys = Pick<BrowserAccountKeys, 'key1' | 'postQuantumKey1' | 'key2' | 'postQuantumKey2'>;

/** Pair one alone: what signs every transfer, follow-up, proposal and read. */
export type PairOne = Pick<BrowserAccountKeys, 'key1' | 'postQuantumKey1'>;

/** The two break-glass keys, from the break-glass seed. */
export type BreakGlassKeys = Pick<BrowserAccountKeys, 'breakGlassKey' | 'breakGlassPostQuantumKey'>;

/** The roles the browser signs a transfer or a follow-up with: pair one. The signing server adds the wallet pair. */
export const PAIR_ONE_ROLES = ['key1', 'postQuantumKey1'] as const;

/** Signatures over a payload's canonical bytes: pair one from the browser and the wallet pair from /api/sign/<n>; or, on a breakGlassTransfer (2026-11-08), the break-glass pair alone, nothing else beside it. */
export type TransferSignatures = Partial<Record<'key1' | 'postQuantumKey1' | 'breakGlassKey' | 'breakGlassPostQuantumKey' | 'walletKey' | 'walletPostQuantumKey', string>>;

/** The six transfer types; breakGlassTransfer (2026-11-08, anossoftware spec 4.5) moves a lost account's whole balance to a new account of the same type, signed by the break-glass pair alone. */
export type TransferType = 'anosTransfer' | 'guardedAnosTransfer' | 'vaultAnosTransfer' | 'assistedAnosTransfer' | 'escrowTransfer' | 'breakGlassTransfer';

export interface AnosTransferPayload {
  accountId: string;
  transactionId: string;
  previousTransactionId: string;
  transactionType: TransferType;
  /** Millionths of a unit as a decimal string, since JSON has no safe big integer. */
  amount: string;
  accountIdTo: string;
  createdAt: string;
}

export interface AnosTransferTransaction {
  payload: AnosTransferPayload;
  signatures: TransferSignatures;
}

/** What stands in front of the list of fingerprints when the challenge of a signing passkey is worked out (signingChallenge; 2026-11-20). The signing server has the same string (SIGNING_PASSKEY_LABEL in its src/sign.js); a new rule for the challenge gets a new string. */
export const SIGNING_PASSKEY_LABEL = 'anos/signing-passkey/v1:';

/** The fund's account id: the SHA-256 of "anosFund", the genesis fund account every validator ships with. */
export const FUND_ACCOUNT_ID = 'b8f8da9cc80161e0705943de93dedfe850f0cab74b1939df806972df6ef61e24';

/** The six purposes anos may be staked for, as the validators' stakeFor names them. */
export const STAKE_PURPOSES = ['daoVote', 'moderator', 'attestor', 'guardian', 'validator', 'masterPod'] as const;

export type StakePurpose = (typeof STAKE_PURPOSES)[number];

export interface TransferToFundPayload extends Omit<AnosTransferPayload, 'transactionType'> {
  transactionType: 'transferToFund';
  stakeFor: StakePurpose;
}

export interface TransferToFundTransaction {
  payload: TransferToFundPayload;
  signatures: TransferSignatures;
}

/** What a business pod's license payment carries in its paymentFor (masterpod spec 40; wallet spec 15). */
export const LICENSE_PURPOSE = 'businessLicense';

/** A payment to the fund that is no stake (anossoftware spec 35): the transfer payload with the fund as the receiver and paymentFor, one word that says what the payment is for. The validators check the word's form alone; the masterpod knows the purposes. */
export interface PaymentToFundPayload extends Omit<AnosTransferPayload, 'transactionType'> {
  transactionType: 'paymentToFund';
  paymentFor: string;
}

export interface PaymentToFundTransaction {
  payload: PaymentToFundPayload;
  signatures: TransferSignatures;
}

/** One payment of a fund proposal; stakeFor marks a payout that returns stake. */
export interface Payout {
  accountIdTo: string;
  amount: string;
  reason: string;
  stakeFor?: StakePurpose;
}

/** A guardian's list of payments from the fund. No previousTransactionId: the fund cannot sign. */
export interface FundProposalPayload {
  accountId: string;
  guardianId: string;
  transactionType: 'fundProposal';
  createdAt: string;
  payouts: Payout[];
  transactionId: string;
}

export interface FundProposalTransaction {
  payload: FundProposalPayload;
  signatures: TransferSignatures;
}

/** The follow-ups: signed objects attached to a transaction a validator holds. */
export interface AttestationPayload {
  type: 'attestation';
  transactionId: string;
  accountId: string;
  attestorId: string;
}

export interface AssistedTransferCancelPayload {
  type: 'assistedTransferCancel';
  transactionId: string;
  accountId: string;
}

export interface LockedTransferCancelPayload {
  type: 'lockedTransferCancel';
  transactionId: string;
  accountId: string;
}

export type Vote = 'for' | 'against';

export interface GuardianVotePayload {
  type: 'guardianVote';
  transactionId: string;
  guardianId: string;
  vote: Vote;
}

export type EscrowSignatureType = 'escrowSuccess' | 'escrowCancel' | 'escrowDispute';

export interface EscrowSignaturePayload {
  type: EscrowSignatureType;
  transactionId: string;
  accountId: string;
}

export type Verdict = 'success' | 'cancel';

export interface EscrowVerdictPayload {
  type: 'escrowVerdict';
  transactionId: string;
  arbitratorId: string;
  verdict: Verdict;
}

export type FollowUpPayload =
  | AttestationPayload
  | AssistedTransferCancelPayload
  | LockedTransferCancelPayload
  | GuardianVotePayload
  | EscrowSignaturePayload
  | EscrowVerdictPayload;

/** A follow-up as sent: its payload with signedAt added, signed by pair one here and the wallet pair at /api/sign/<n>. */
export interface FollowUp<T extends FollowUpPayload = FollowUpPayload> {
  payload: T & { signedAt: string };
  signatures: TransferSignatures;
}

/** Anything /api/sign/<n> takes as its transaction and gives back: a payload and a signatures object. */
export interface SignedObject {
  payload: object;
  signatures: Record<string, string | undefined>;
}

/**
 * A moderator's sign-off on a recovery case (masterpod spec 12.6): what pair
 * one of an anos account in the moderator's pod signs, as RFC 8785 canonical
 * JSON. The masterpod verifies it against the account's stored creation.
 */
export interface SignOffMessage {
  caseId: string;
  accountId: string;
  verdict: 'approve' | 'reject';
  note: string;
  signedAt: string;
}

// --- constants ----------------------------------------------------------------

/** AES-256-GCM everywhere: 12-byte random IV, 16-byte tag, stored as iv || ciphertext || tag. */
const IV_BYTES = 12;
const TAG_BYTES = 16;

/** The HKDF info strings; a new version of any derivation gets a new string. */
const INFO = {
  kekPrf: 'masterpod/kek-prf/v1',
  /** The key the account key blobs are wrapped under, from the same PRF output as KEK_prf, a different derivation (wallet spec 7). */
  kekKeys: 'masterpod/kek-keys/v1',
  /** The key an added passkey's copy of the key blob key is wrapped under, from that passkey's PRF output (wallet spec 7). */
  kekKeysWrap: 'masterpod/kek-keys-wrap/v1',
  kekBackup: 'masterpod/kek-backup/v1',
  backupP256: 'masterpod/backup-p256/v1',
  backupMldsa: 'masterpod/backup-mldsa/v1',
  roomKeyWrap: 'masterpod/room-key-wrap/v1',
  hybrid: 'keyholder/hybrid/v1',
  breakGlassP256: 'anos/break-glass-p256/v1',
  breakGlassMldsa: 'anos/break-glass-mldsa/v1',
  /** The key that the texts of a personal site's posts are under, from the site's 96 secret bytes (masterpod spec section 43). */
  siteText: 'masterpod/site-text/v1',
  /** The first part of the info of an anoTool's key, from the anoPod encryption key: the tool's id follows it, as 64 small hex characters (toolKey). */
  toolKey: 'masterpod/tool-key/v1/',
  /** The first part of the info of the key of an anoTool's typed words, from the anoPod encryption key: the tool's id follows it, as 64 small hex characters (toolTypedKey). The same text stands in front of the authenticated data of each row of typed words (sealToolTyped). */
  toolTyped: 'masterpod/tool-typed/v1/',
  /** The key of the entries of an anoCloudTool, from the tool's 96 secret bytes (cloudToolKey). */
  cloudToolKey: 'masterpod/anocloudtool-key/v1',
  /** The first part of the info of a video call's key, from the chat's room key: the call's id follows it, as 64 small hex characters (callKey). */
  callKey: 'masterpod/chat-call-key/v1/',
  /** The first part of the info of the key of a personal site's live stream, from the site's 96 secret bytes: the live stream's id follows it, as 64 small hex characters (liveStreamKey). */
  liveStreamKey: 'masterpod/site-live-stream-key/v1/',
  /** The first part of the info of the key pair of one video of a personal site, from the site's 96 secret bytes: the video's id follows it, as 64 small hex characters (siteVideoPair). */
  siteVideo: 'masterpod/site-video/v1/',
  /** The first part of the info of the key pair of one video of a chat, from the chat's room key: the video's id follows it, as 64 small hex characters (chatVideoPair). */
  chatVideo: 'masterpod/chat-video/v1/',
  /** The first part of the info of the key pair of one photo of a chat, from the chat's room key: the photo's id follows it, as 64 small hex characters (chatPhotoPair). */
  chatPhoto: 'masterpod/chat-photo/v1/',
  /** The key under which the keys of a shared keeper are encrypted for one anoCircle, from the circle's 96 secret bytes (circleKeys). The same text stands in front of the authenticated data of those keys (sealKeeperKeys). */
  circleKeys: 'masterpod/anocircle-keys/v1',
  /** The key under which the comments on the keepers that are shared with one anoCircle are encrypted, from the circle's 96 secret bytes (circleKeys). The same text stands in front of the authenticated data of a comment (sealCircleText). */
  circleText: 'masterpod/anocircle-text/v1',
  /** The key under which the names of a member's anoCircles are encrypted, from the anoPod encryption key (circleNameKey). The same text stands in front of the authenticated data of a name (sealCircleName). */
  circleName: 'masterpod/anocircle-name/v1',
} as const;

/** What stands in front of the authenticated data of a picture of a personal site's post (masterpod spec section 43); the masterpod, which encrypts the picture, puts the same bytes there. */
const SITE_PICTURE_LABEL = 'masterpod/site-picture/v1';

/** The label of a keeper's encryption: the HKDF info of its key, and what stands in front of the authenticated data of each of its sizes; the masterpod, which encrypts a keeper, uses the same bytes. */
const KEEPER_LABEL = 'masterpod/keeper/v1';

/** The label of the encryption of an anoTool's photo: the HKDF info of the key of each of its sizes, and what stands in front of the authenticated data of each size; the masterpod, which encrypts a tool's photo, uses the same bytes. */
const TOOL_PHOTO_LABEL = 'masterpod/tool-photo/v1';

/** The label of the encryption of a chat's photo: the HKDF info of the photo's key, and what stands in front of the photo's id in its authenticated data; the masterpod, which encrypts a chat's photo, uses the same bytes. */
const CHAT_PHOTO_LABEL = 'masterpod/chat-photo/v1';

/** The label of the encryption of a video, a video keeper's, a personal site's and a chat's: the HKDF info of the video's key; the masterpod, which encrypts the video's pieces under that key, has the same text (src/crypto/video-pieces.js). */
const VIDEO_LABEL = 'masterpod/video/v1';

/** The label of the encryption of a blob of the anoStore, which is everything that one added tool has saved at one moment: the HKDF info of the blob's key; the masterpod, which encrypts the blob's pieces under that key, has the same text (src/crypto/store-blob.js). */
const STORE_BLOB_LABEL = 'masterpod/anostore-blob/v1';

/** How many bytes the curve P-256 takes to make a secret from: 48, from which it works out a number below the curve's order with no bias that matters (p256.lengths.seed). */
const P256_SEED_BYTES = 48;

/** The label of the encryption of Joy's answer to a message in the tool maker: the HKDF info of its key, and what stands in front of its authenticated data; the masterpod, which encrypts the answer, uses the same bytes. */
const TOOL_MAKER_ANSWER_LABEL = 'masterpod/tool-maker-answer/v1';

/** The authenticated data of one row of an anoTool's typed words: the label of typed words, the row's kind, a stroke and its name, as UTF-8, and behind them the tool's id, 32 bytes. The kind is one of two words and the id has a fixed length at the end, so no two rows have the same bytes. */
function toolTypedAad(kind: 'form' | 'list', name: string, toolIdHex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/.test(toolIdHex)) throw new Error("a tool's id must be 64 small hex characters");
  return concatBytes(utf8ToBytes(`${INFO.toolTyped}${kind}/${name}`), hexToBytes(toolIdHex));
}

/** An id as its 32 bytes: 64 small hex characters, as the masterpod hands every id out. Any other text throws, so that the same id in capital letters never makes other authenticated data. */
function idBytes(idHex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/.test(idHex)) throw new Error('an id must be 64 small hex characters');
  return hexToBytes(idHex);
}

const P256_PUBLIC_BYTES = 33;
const X25519_PUBLIC_BYTES = 32;
const KEM_CIPHERTEXT_BYTES = 1568;
const WRAPPED_KEY_BYTES = IV_BYTES + 32 + TAG_BYTES;
const HPKE_KEY_BYTES = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES + WRAPPED_KEY_BYTES;

/** A dispute case's secret (masterpod spec 13.6): the 96 bytes of a hybrid pair, and its wrap to a chat key, 1725 bytes. */
const CASE_SECRET_BYTES = 96;
const CASE_WRAP_BYTES = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES + IV_BYTES + CASE_SECRET_BYTES + TAG_BYTES;

/**
 * Everything the wallet computes lives here, so no page touches noble,
 * WebCrypto, canonicalize or shamir directly: the masterpod derivations
 * (keys, blobs, the backup code, the chat pair, rooms, messages, the
 * buckets), the keyholder hybrid encryption and the shares, the anos keys,
 * builders and signing, the wallet spec's section 7 additions (the
 * identity blob, the break-glass keys, the key blob, the account envelope,
 * and since 2026-11-08 the break-glass transfer and the break-glass
 * envelope the recovery's finish uses, wallet spec 12.3) and the recovery additions of masterpod 12.6 (the hybrid pair and its
 * blob, opening a hybrid ciphertext, combining shares, the sign-off), and
 * the attestation additions of masterpod 13.6 (a case secret wrapped to a
 * chat key, a content key), and the personal sites' of masterpod 43 (a
 * site's secret wrapped to a chat key, the key of its texts, and the
 * opening of a picture that the masterpod encrypted to the site), and
 * the opening of a keeper, a photo that the masterpod encrypted to the
 * pod's own chat key, and the key of an anoTool, which the wallet works
 * out from the anoPod encryption key and hands the masterpod with each
 * press of a button of that tool, and the opening of a photo that an
 * anoTool saved, which the masterpod encrypted to the pod's own chat key
 * as it encrypts a keeper, with the key of one size of such a photo,
 * which the wallet works out from the size's head and hands the
 * masterpod when a member makes the photo a keeper, and the key of an
 * anoTool's typed words, which the wallet works out from the anoPod
 * encryption key as it works out the tool's key, with a label of its
 * own, and hands to nobody, with the encryption of one row of typed
 * words under it. The public ledger id is beside this file, in
 * public-ledger-id.ts.
 */
@Injectable({ providedIn: 'root' })
export class CryptoService {
  private get subtle(): SubtleCrypto {
    return globalThis.crypto.subtle;
  }

  // --- bytes ---------------------------------------------------------------

  randomBytes(length: number): Bytes {
    return toBuffer(randomBytes(length));
  }

  randomHex(length: number): string {
    return bytesToHex(randomBytes(length));
  }

  toHex(bytes: Uint8Array): string {
    return bytesToHex(bytes);
  }

  fromHex(hex: string): Bytes {
    return toBuffer(hexToBytes(hex));
  }

  utf8(text: string): Bytes {
    return toBuffer(utf8ToBytes(text));
  }

  fromUtf8(bytes: Uint8Array): string {
    return new TextDecoder().decode(bytes);
  }

  toBase64(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }

  fromBase64(text: string): Bytes {
    const binary = atob(text);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }

  /** SHA-256 of a UTF-8 string, as lowercase hex. */
  sha256Hex(text: string): string {
    return bytesToHex(sha256(utf8ToBytes(text)));
  }

  /** SHA-256 of a file's bytes, as lowercase hex, worked out by the browser itself: a photo of 20 MB is hashed so before it is sent, and the signed request names the result (keepers.service). */
  async sha256OfBytes(bytes: ArrayBuffer): Promise<string> {
    return bytesToHex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
  }

  /** RFC 8785 canonical JSON (sorted keys, no whitespace) as UTF-8 bytes. */
  canonicalBytes(value: unknown): Bytes {
    const json = canonicalize(value);
    if (json === undefined) throw new Error('Value cannot be canonicalized');
    return this.utf8(json);
  }

  // --- signing (the pod envelope and the account envelope) ----------------

  /** Fresh ephemeral keys: a random P-256 pair (public key compressed, 33 bytes) and ML-DSA-87 from a random seed. */
  generateSessionKeys(): SessionKeys {
    return { ecdsa: this.generateP256Key(), mldsa: this.generateMlDsaKey() };
  }

  /**
   * Both signatures over the canonical bytes of `payload`: P-256 over the
   * SHA-256 of the message as r || s (64 bytes), ML-DSA-87 pure with an
   * empty context (4627 bytes), hex.
   */
  signPayload(keys: SessionKeys, payload: unknown): Signatures {
    const message = this.canonicalBytes(payload);
    return {
      ecdsa: bytesToHex(p256.sign(message, keys.ecdsa.secretKey)),
      mldsa: bytesToHex(ml_dsa87.sign(message, keys.mldsa.secretKey)),
    };
  }

  /**
   * The account envelope for the validators' reads (wallet spec 7): the pod
   * envelope with accountId as the signer field, signed by pair one, nonce
   * 16 random bytes.
   */
  signAccountEnvelope(pairOne: PairOne, accountId: string, path: string, body: object): Envelope {
    return this.signAccountEnvelopeWith({ ecdsa: pairOne.key1, mldsa: pairOne.postQuantumKey1 }, accountId, path, body);
  }

  /**
   * The account envelope signed by the account's break-glass pair
   * (2026-11-08): the validators' account level accepts it when pair one
   * does not verify (anossoftware spec 22), so a recovery's finish reads a
   * lost account with the recovered seed: /get-account for its balance and
   * latest transaction id and, since 2026-11-10, /get-assisted-transfer
   * for a break-glass move the validators already hold for it. The two
   * reads the wallet makes with a break-glass key.
   */
  signAccountEnvelopeAsBreakGlass(keys: BreakGlassKeys, accountId: string, path: string, body: object): Envelope {
    return this.signAccountEnvelopeWith({ ecdsa: keys.breakGlassKey, mldsa: keys.breakGlassPostQuantumKey }, accountId, path, body);
  }

  /** The account envelope signed by `signer`, a P-256 key and an ML-DSA-87 key: pair one's or the break-glass pair's. */
  private signAccountEnvelopeWith(signer: { ecdsa: SigningKey; mldsa: SigningKey }, accountId: string, path: string, body: object): Envelope {
    const payload = { accountId, path, timestamp: new Date().toISOString(), nonce: this.randomHex(16), body };
    return { payload, signatures: this.signPayload(signer, payload) };
  }

  // --- HKDF and AES-GCM ----------------------------------------------------

  /** HKDF-SHA-256 with the given info string and salt; the masterpod and anos derivations use an empty salt, the keyholder hybrid one e.public || ct. */
  async hkdf(ikm: Uint8Array, info: string, length: number, salt: Uint8Array = new Uint8Array(0)): Promise<Bytes> {
    const key = await this.subtle.importKey('raw', toBuffer(ikm), 'HKDF', false, ['deriveBits']);
    const bits = await this.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: toBuffer(salt), info: this.utf8(info) },
      key,
      length * 8,
    );
    return new Uint8Array(bits);
  }

  /** AES-256-GCM with a fresh random IV: iv || ciphertext || tag. */
  async encrypt(key: Uint8Array, plaintext: Uint8Array): Promise<Bytes> {
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['encrypt']);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const ciphertext = await this.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, toBuffer(plaintext));
    return toBuffer(concatBytes(iv, new Uint8Array(ciphertext)));
  }

  /** The reverse of encrypt(). Throws when the key is wrong or the blob was changed. */
  async decrypt(key: Uint8Array, blob: Uint8Array): Promise<Bytes> {
    if (blob.length < IV_BYTES + TAG_BYTES) throw new Error('blob too short');
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['decrypt']);
    const plaintext = await this.subtle.decrypt(
      { name: 'AES-GCM', iv: toBuffer(blob.subarray(0, IV_BYTES)) },
      aesKey,
      toBuffer(blob.subarray(IV_BYTES)),
    );
    return new Uint8Array(plaintext);
  }

  // --- setup (masterpod spec section 7) --------------------------------------

  /** The pod's encryption key, 32 random bytes, born at setup. */
  newEncryptionKey(): Bytes {
    return this.randomBytes(32);
  }

  /** The backup code, 32 random bytes, born at setup and never shown (2026-11-10): the keyholders hold it in shares for a recovery, where it opens blob2. */
  newBackupCode(): Bytes {
    return this.randomBytes(32);
  }

  /** KEK_prf = HKDF(prf output, 'masterpod/kek-prf/v1', 32). */
  deriveKekPrf(prfOutput: Uint8Array): Promise<Bytes> {
    return this.hkdf(prfOutput, INFO.kekPrf, 32);
  }

  /** The key blob key = HKDF(prf output, 'masterpod/kek-keys/v1', 32): what the account key blobs are wrapped under since 2026-11-08 (wallet spec 7). A lost passkey loses it, and the key blobs with it. */
  deriveKekKeys(prfOutput: Uint8Array): Promise<Bytes> {
    return this.hkdf(prfOutput, INFO.kekKeys, 32);
  }

  /** HKDF(prf output, 'masterpod/kek-keys-wrap/v1', 32): what an added passkey's copy of the key blob key is wrapped under (wallet spec 7). */
  deriveKekKeysWrap(prfOutput: Uint8Array): Promise<Bytes> {
    return this.hkdf(prfOutput, INFO.kekKeysWrap, 32);
  }

  /** KEK_backup = HKDF(backup code, 'masterpod/kek-backup/v1', 32). */
  deriveKekBackup(code: Uint8Array): Promise<Bytes> {
    return this.hkdf(code, INFO.kekBackup, 32);
  }

  /**
   * The two public keys derived from the backup code: the P-256 scalar is
   * HKDF(code, 'masterpod/backup-p256/v1', 48) as a big-endian integer,
   * reduced modulo n - 1, plus 1; the ML-DSA-87 seed is HKDF(code,
   * 'masterpod/backup-mldsa/v1', 32).
   */
  async backupCodeKeys(code: Uint8Array): Promise<BackupCodeKeys> {
    const scalar = await this.derivedScalar(code, INFO.backupP256);
    const seed = await this.hkdf(code, INFO.backupMldsa, 32);
    return { p256Public: p256.getPublicKey(scalar), mldsaPublic: ml_dsa87.keygen(seed).publicKey };
  }

  /** A P-256 scalar from HKDF(ikm, info, 48) as an integer mod (n - 1), plus 1: the backup code's rule, the break-glass key's too. */
  private async derivedScalar(ikm: Uint8Array, info: string): Promise<Bytes> {
    const wide = await this.hkdf(ikm, info, 48);
    const n = p256.Point.Fn.ORDER;
    const scalar = (BigInt('0x' + bytesToHex(wide)) % (n - 1n)) + 1n;
    return this.fromHex(scalar.toString(16).padStart(64, '0'));
  }

  /** A fresh chat key pair: a random P-256 scalar and ML-KEM-1024 from a random 64-byte seed. */
  generateChatKeys(): ChatKeys {
    const { secretKey } = p256.keygen();
    return this.chatKeysFrom(secretKey, randomBytes(64));
  }

  /** The chat key pair from its 96 secret bytes: p256 scalar (32) || ml-kem seed (64). */
  chatKeysFromSecret(secret: Uint8Array): ChatKeys {
    if (secret.length !== 96) throw new Error(`chat secret must be 96 bytes, got ${secret.length}`);
    return this.chatKeysFrom(secret.subarray(0, 32), secret.subarray(32));
  }

  private chatKeysFrom(p256Secret: Uint8Array, kemSeed: Uint8Array): ChatKeys {
    const kem = ml_kem1024.keygen(kemSeed);
    return {
      p256Secret,
      kemSeed,
      p256Public: p256.getPublicKey(p256Secret),
      kemPublic: kem.publicKey,
      kemSecret: kem.secretKey,
    };
  }

  /** chatPrivateKeyBlob: the 96 secret bytes under the encryption key, 124 bytes. */
  wrapChatPrivateKey(chat: ChatKeys, encryptionKey: Uint8Array): Promise<Bytes> {
    return this.encrypt(encryptionKey, concatBytes(chat.p256Secret, chat.kemSeed));
  }

  /** The chat key pair back from its blob. */
  async unwrapChatPrivateKey(blob: Uint8Array, encryptionKey: Uint8Array): Promise<ChatKeys> {
    return this.chatKeysFromSecret(await this.decrypt(encryptionKey, blob));
  }

  // --- recovery (masterpod spec 12.6) ------------------------------------------

  /** A fresh recovery hybrid pair: a random X25519 secret and ML-KEM-1024 from a random 64-byte seed. A personal site's pair is made with this too (site-keys.service; masterpod spec 43.2). */
  generateHybridKeys(): HybridKeys {
    const { secretKey } = x25519.keygen();
    return this.hybridKeysFrom(secretKey, randomBytes(64));
  }

  /** The hybrid pair from its 96 secret bytes: x25519 secret (32) || ml-kem seed (64). */
  hybridKeysFromSecret(secret: Uint8Array): HybridKeys {
    if (secret.length !== 96) throw new Error(`hybrid secret must be 96 bytes, got ${secret.length}`);
    return this.hybridKeysFrom(secret.subarray(0, 32), secret.subarray(32));
  }

  private hybridKeysFrom(x25519Secret: Uint8Array, kemSeed: Uint8Array): HybridKeys {
    const kem = ml_kem1024.keygen(kemSeed);
    return {
      x25519Secret,
      kemSeed,
      x25519Public: x25519.getPublicKey(x25519Secret),
      kemPublic: kem.publicKey,
      kemSecret: kem.secretKey,
    };
  }

  /** The public halves of a hybrid pair as the masterpod takes them: { x25519, mlkem }, hex. */
  hybridPublicKeyOf(keys: HybridKeys): HybridPublicKey {
    return { x25519: bytesToHex(keys.x25519Public), mlkem: bytesToHex(keys.kemPublic) };
  }

  /** hybridKeyBlob: the 96 secret bytes under KEK_prf of the recovery passkey, 124 bytes. */
  wrapHybridPrivateKey(keys: HybridKeys, kekPrf: Uint8Array): Promise<Bytes> {
    return this.encrypt(kekPrf, concatBytes(keys.x25519Secret, keys.kemSeed));
  }

  /** The hybrid pair back from its blob. */
  async unwrapHybridPrivateKey(blob: Uint8Array, kekPrf: Uint8Array): Promise<HybridKeys> {
    return this.hybridKeysFromSecret(await this.decrypt(kekPrf, blob));
  }

  /**
   * The backup code's two signing keys with their private halves, by section
   * 7's derivations (the public halves are what backupCodeKeys gives the
   * masterpod at setup): derived for one proof and dropped.
   */
  private async backupCodeSigningKeys(code: Uint8Array): Promise<SessionKeys> {
    const scalar = await this.derivedScalar(code, INFO.backupP256);
    const seed = await this.hkdf(code, INFO.backupMldsa, 32);
    return { ecdsa: this.p256KeyFromScalar(scalar), mldsa: this.generateMlDsaKey(seed) };
  }

  /**
   * The backup code proof (masterpod 12.6): both signatures over the
   * canonical bytes of `payload` by the keys the code derives, as the
   * session keys sign. The /recover-with-backup-code payload and the
   * rotation's message (by the old code) are signed this way.
   */
  async backupCodeProof(code: Uint8Array, payload: unknown): Promise<Signatures> {
    return this.signPayload(await this.backupCodeSigningKeys(code), payload);
  }

  /** identityBlob (wallet spec 7): PLID (32) || lookupId (32) under the encryption key, 92 bytes. */
  wrapIdentity(publicLedgerIdHex: string, lookupIdHex: string, encryptionKey: Uint8Array): Promise<Bytes> {
    return this.encrypt(encryptionKey, concatBytes(hexToBytes(publicLedgerIdHex), hexToBytes(lookupIdHex)));
  }

  /** The two ids back from identityBlob, hex. */
  async unwrapIdentity(blob: Uint8Array, encryptionKey: Uint8Array): Promise<{ publicLedgerId: string; lookupId: string }> {
    const plain = await this.decrypt(encryptionKey, blob);
    if (plain.length !== 64) throw new Error(`identityBlob must open to 64 bytes, got ${plain.length}`);
    return { publicLedgerId: bytesToHex(plain.subarray(0, 32)), lookupId: bytesToHex(plain.subarray(32)) };
  }

  // --- the wallet's memory (wallet spec 7) ------------------------------------

  /** A JSON value as UTF-8 under `key` (AES-256-GCM, iv || ciphertext || tag): noteBlob and settingsBlob. */
  wrapJson(value: unknown, key: Uint8Array): Promise<Bytes> {
    return this.encrypt(key, this.utf8(JSON.stringify(value)));
  }

  /** The JSON value back from a wrapJson blob. Throws when the key is wrong or the blob was changed. */
  async unwrapJson<T>(blob: Uint8Array, key: Uint8Array): Promise<T> {
    return JSON.parse(this.fromUtf8(await this.decrypt(key, blob))) as T;
  }

  // --- rooms and messages -------------------------------------------------

  /**
   * The key of one video call in a chat: 32 bytes, from the chat's room
   * key and the call's id. Every wallet in the call derives the same key,
   * and the frames of picture and sound are encrypted with it before they
   * leave the browser. Neither the masterpod nor the media server has a
   * chat's room key, so neither can derive it.
   */
  callKey(roomKey: Uint8Array, callId: string): Promise<Bytes> {
    return this.hkdf(roomKey, `${INFO.callKey}${callId}`, 32);
  }

  /** A room key, 32 random bytes, made by the room's creator. */
  newRoomKey(): Bytes {
    return this.randomBytes(32);
  }

  /**
   * hpkeKey for a member: an ephemeral P-256 pair e; ss1 = the x-coordinate
   * of ECDH(e, the member's chat P-256 key); (ct, ss2) = ML-KEM-1024
   * encapsulation to the member's chat ML-KEM key; KEK_room = HKDF(ss1 ||
   * ss2, 'masterpod/room-key-wrap/v1', 32); e.public (33) || ct (1568) ||
   * room key under KEK_room (60) = 1661 bytes.
   */
  async wrapRoomKey(roomKey: Uint8Array, memberP256PublicHex: string, memberKemPublicHex: string): Promise<Bytes> {
    const ephemeral = p256.keygen();
    const ss1 = p256.getSharedSecret(ephemeral.secretKey, hexToBytes(memberP256PublicHex), true).subarray(1);
    const { cipherText, sharedSecret: ss2 } = ml_kem1024.encapsulate(hexToBytes(memberKemPublicHex));
    const kek = await this.hkdf(concatBytes(ss1, ss2), INFO.roomKeyWrap, 32);
    const wrapped = await this.encrypt(kek, roomKey);
    return toBuffer(concatBytes(ephemeral.publicKey, cipherText, wrapped));
  }

  /** The room key out of an hpkeKey made for this pod, with its chat keys. */
  async unwrapRoomKey(hpkeKey: Uint8Array, chat: ChatKeys): Promise<Bytes> {
    if (hpkeKey.length !== HPKE_KEY_BYTES) throw new Error(`hpkeKey must be ${HPKE_KEY_BYTES} bytes, got ${hpkeKey.length}`);
    const ephemeralPublic = hpkeKey.subarray(0, P256_PUBLIC_BYTES);
    const cipherText = hpkeKey.subarray(P256_PUBLIC_BYTES, P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES);
    const wrapped = hpkeKey.subarray(P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES);
    const ss1 = p256.getSharedSecret(chat.p256Secret, ephemeralPublic, true).subarray(1);
    const ss2 = ml_kem1024.decapsulate(cipherText, chat.kemSecret);
    const kek = await this.hkdf(concatBytes(ss1, ss2), INFO.roomKeyWrap, 32);
    return this.decrypt(kek, wrapped);
  }

  /** A message: UTF-8 text under the room key, base64 on the wire. The text of a personal site's post and the text of a comment under it go the same way, under the site's text key (siteTextKey). */
  async encryptText(roomKey: Uint8Array, text: string): Promise<string> {
    return this.toBase64(await this.encrypt(roomKey, this.utf8(text)));
  }

  /** The text of a message from the wire. */
  async decryptText(roomKey: Uint8Array, base64: string): Promise<string> {
    return this.fromUtf8(await this.decrypt(roomKey, this.fromBase64(base64)));
  }

  // --- security buckets ------------------------------------------------------

  /** A bucket key, 32 random bytes per add, deposited with the keyholders and not kept. */
  newBucketKey(): Bytes {
    return this.randomBytes(32);
  }

  /** Bytes (an image, a text) under a bucket key, base64 on the wire. */
  async encryptToBase64(key: Uint8Array, bytes: Uint8Array): Promise<string> {
    return this.toBase64(await this.encrypt(key, bytes));
  }

  // --- keyholders (keyholder spec sections 7.1 and 8) -----------------------

  /**
   * Encrypting to a keyholder's hybrid key (keyholder spec 7.1): a fresh
   * X25519 pair e; ss1 = X25519(e, R.x25519); (ct, ss2) = ML-KEM-1024
   * encapsulation to R.mlkem; key = HKDF-SHA-256(ss1 || ss2, salt = e.public
   * || ct, 'keyholder/hybrid/v1', 32); AES-256-GCM over `plaintext` with
   * `aad` as authenticated data. Wire: e.public (32) || ct (1568) || iv (12)
   * || c || tag (16), 1628 bytes plus the plaintext.
   */
  async encryptToHybrid(recipient: HybridPublicKey, plaintext: Uint8Array, aad: Uint8Array): Promise<Bytes> {
    const ephemeral = x25519.keygen();
    const ss1 = x25519.getSharedSecret(ephemeral.secretKey, hexToBytes(recipient.x25519));
    const { cipherText, sharedSecret: ss2 } = ml_kem1024.encapsulate(hexToBytes(recipient.mlkem));
    const key = await this.hkdf(concatBytes(ss1, ss2), INFO.hybrid, 32, concatBytes(ephemeral.publicKey, cipherText));
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['encrypt']);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const sealed = await this.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: toBuffer(aad) }, aesKey, toBuffer(plaintext));
    return toBuffer(concatBytes(ephemeral.publicKey, cipherText, iv, new Uint8Array(sealed)));
  }

  /**
   * Opening a hybrid ciphertext made for this pair (keyholder spec 7.1), the
   * mirror of encryptToHybrid: e.public (32) || ct (1568) || iv (12) || c ||
   * tag (16); ss1 = X25519(our secret, e.public); ss2 = ML-KEM-1024
   * decapsulation of ct; the same HKDF with salt e.public || ct, the same
   * aad. What a moderator's one-time response pair opens (the keyholders'
   * bucket key answers) and what the recovery hybrid pair opens (a share a
   * banker delivered, build 3); and, since the personal sites, what a
   * site's pair opens: a picture that the masterpod encrypted to the site
   * (openSitePicture). Throws when the key or the aad is wrong or the
   * bytes were changed.
   */
  async decryptFromHybrid(keys: HybridKeys, wire: Uint8Array, aad: Uint8Array): Promise<Bytes> {
    const head = X25519_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES;
    if (wire.length < head + IV_BYTES + TAG_BYTES) throw new Error(`hybrid ciphertext too short: ${wire.length} bytes`);
    const ephemeralPublic = wire.subarray(0, X25519_PUBLIC_BYTES);
    const cipherText = wire.subarray(X25519_PUBLIC_BYTES, head);
    const iv = wire.subarray(head, head + IV_BYTES);
    const sealed = wire.subarray(head + IV_BYTES);
    const ss1 = x25519.getSharedSecret(keys.x25519Secret, ephemeralPublic);
    const ss2 = ml_kem1024.decapsulate(cipherText, keys.kemSecret);
    const key = await this.hkdf(concatBytes(ss1, ss2), INFO.hybrid, 32, concatBytes(ephemeralPublic, cipherText));
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['decrypt']);
    const plaintext = await this.subtle.decrypt({ name: 'AES-GCM', iv: toBuffer(iv), additionalData: toBuffer(aad) }, aesKey, toBuffer(sealed));
    return new Uint8Array(plaintext);
  }

  /** The authenticated data of a share in transit: lookupId || shareType (UTF-8) || keyId, raw bytes. */
  shareAad(lookupIdHex: string, shareType: string, keyIdHex: string): Bytes {
    return toBuffer(concatBytes(hexToBytes(lookupIdHex), utf8ToBytes(shareType), hexToBytes(keyIdHex)));
  }

  /** `count` Shamir shares of `secret`, any `threshold` of which rebuild it: 33 bytes each for a 32-byte secret. */
  splitSecret(secret: Uint8Array, count: number, threshold: number): Promise<Uint8Array[]> {
    return split(toBuffer(secret), count, threshold);
  }

  /** The secret back from `threshold` or more of its shares (shamir-secret-sharing combine): the 32-byte key from 33-byte shares. */
  async combineShares(shares: Uint8Array[]): Promise<Bytes> {
    return toBuffer(await combine(shares.map((share) => toBuffer(share))));
  }

  /** A moderator's sign-off (masterpod spec 12.6): both signatures over the canonical message by pair one, as the account envelope is signed. */
  signSignOff(pairOne: PairOne, message: SignOffMessage): Signatures {
    return this.signPayload({ ecdsa: pairOne.key1, mldsa: pairOne.postQuantumKey1 }, message);
  }

  /** A key id: 32 random bytes per secret, the same for all five keyholders and for the masterpod, hex. */
  newKeyId(): string {
    return this.randomHex(32);
  }

  // --- anos keys (wallet spec 7) ----------------------------------------------

  /** Random ECDSA P-256 key; public key is the 33-byte compressed form. */
  generateP256Key(): SigningKey {
    const { secretKey, publicKey } = p256.keygen();
    return { algorithm: 'P-256', secretKey, publicKey };
  }

  /** A P-256 key from its scalar. */
  p256KeyFromScalar(scalar: Uint8Array): SigningKey {
    return { algorithm: 'P-256', secretKey: scalar, publicKey: p256.getPublicKey(scalar) };
  }

  /** ML-DSA-87 key from a 32-byte seed, random unless one is given. */
  generateMlDsaKey(seed: Uint8Array = randomBytes(32)): SigningKey {
    const { secretKey, publicKey } = ml_dsa87.keygen(seed);
    return { algorithm: 'ML-DSA-87', secretKey, publicKey };
  }

  /** Fresh secrets for pair one and pair two: two P-256 scalars and two ML-DSA-87 seeds, 128 bytes. */
  generateAccountSecrets(): AccountSecrets {
    return {
      key1Scalar: p256.keygen().secretKey,
      postQuantumKey1Seed: randomBytes(32),
      key2Scalar: p256.keygen().secretKey,
      postQuantumKey2Seed: randomBytes(32),
    };
  }

  /** Pair one and pair two from their secrets: P-256 public keys from the scalars, ML-DSA-87 keys from their seeds. */
  pairKeysFromSecrets(secrets: AccountSecrets): PairKeys {
    return {
      key1: this.p256KeyFromScalar(secrets.key1Scalar),
      postQuantumKey1: this.generateMlDsaKey(secrets.postQuantumKey1Seed),
      key2: this.p256KeyFromScalar(secrets.key2Scalar),
      postQuantumKey2: this.generateMlDsaKey(secrets.postQuantumKey2Seed),
    };
  }

  /** The key blob with both pairs: key1 scalar || postQuantumKey1 seed || key2 scalar || postQuantumKey2 seed, 156 bytes, under the key blob key (deriveKekKeys), not the encryption key, since 2026-11-08. Since 2026-11-20 it is made for a new account and kept by the masterpod; what the wallet is handed as keyBlob is the first key blob (wrapFirstKeyBlob), and this one only while an account has none. */
  wrapKeyBlob(secrets: AccountSecrets, keyBlobKey: Uint8Array): Promise<Bytes> {
    return this.encrypt(keyBlobKey, concatBytes(secrets.key1Scalar, secrets.postQuantumKey1Seed, secrets.key2Scalar, secrets.postQuantumKey2Seed));
  }

  /** The secrets back from keyBlob, under the key blob key (deriveKekKeys), not the encryption key, since 2026-11-08. A blob that does not open under it throws KeyBlobLostError: the account's keys went with another passkey. Since 2026-11-20 it reads the key blob with both pairs alone: a first key blob makes it throw "keyBlob must open to 128 bytes", and its one caller is the login (unlock.ts), for an account that has no first key blob yet. */
  async unwrapKeyBlob(blob: Uint8Array, keyBlobKey: Uint8Array): Promise<AccountSecrets> {
    let plain: Bytes;
    try {
      plain = await this.decrypt(keyBlobKey, blob);
    } catch {
      throw new KeyBlobLostError();
    }
    if (plain.length !== 128) throw new Error(`keyBlob must open to 128 bytes, got ${plain.length}`);
    return {
      key1Scalar: plain.subarray(0, 32),
      postQuantumKey1Seed: plain.subarray(32, 64),
      key2Scalar: plain.subarray(64, 96),
      postQuantumKey2Seed: plain.subarray(96),
    };
  }

  /** The first key blob (2026-11-20, wallet spec 7): key1 scalar || postQuantumKey1 seed, pair one alone, 92 bytes, under the key blob key. The masterpod hands it to the wallet as keyBlob once an account has one; pair two is not in it. */
  wrapFirstKeyBlob(secrets: AccountSecrets, keyBlobKey: Uint8Array): Promise<Bytes> {
    return this.encrypt(keyBlobKey, concatBytes(secrets.key1Scalar, secrets.postQuantumKey1Seed));
  }

  /** Pair one out of a keyBlob, for one signature; the caller drops it afterwards. Since 2026-11-20 the blob is an account's first key blob, which holds pair one alone (64 bytes inside), or, for an account that has none yet, the blob with both pairs (128 bytes inside), whose first 64 bytes are pair one. Under the key blob key (deriveKekKeys), not the encryption key, since 2026-11-08; KeyBlobLostError when the blob does not open under it. */
  async pairOneFromKeyBlob(blob: Uint8Array, keyBlobKey: Uint8Array): Promise<PairOne> {
    let plain: Bytes;
    try {
      plain = await this.decrypt(keyBlobKey, blob);
    } catch {
      throw new KeyBlobLostError();
    }
    if (plain.length !== 64 && plain.length !== 128) throw new Error(`keyBlob must open to 64 or 128 bytes, got ${plain.length}`);
    return { key1: this.p256KeyFromScalar(plain.subarray(0, 32)), postQuantumKey1: this.generateMlDsaKey(plain.subarray(32, 64)) };
  }

  /** The break-glass seed, 32 random bytes per anos account, split and deposited as breakglasskey, then wiped. */
  newBreakGlassSeed(): Bytes {
    return this.randomBytes(32);
  }

  /**
   * The two break-glass keys from the seed: breakGlassKey a P-256 scalar =
   * HKDF(seed, 'anos/break-glass-p256/v1', 48) as an integer mod (n - 1),
   * plus 1; breakGlassPostQuantumKey = ML-DSA-87 keygen(HKDF(seed,
   * 'anos/break-glass-mldsa/v1', 32)). HKDF-SHA-256, empty salt.
   */
  async breakGlassKeys(seed: Uint8Array): Promise<BreakGlassKeys> {
    const scalar = await this.derivedScalar(seed, INFO.breakGlassP256);
    const mldsaSeed = await this.hkdf(seed, INFO.breakGlassMldsa, 32);
    return { breakGlassKey: this.p256KeyFromScalar(scalar), breakGlassPostQuantumKey: this.generateMlDsaKey(mldsaSeed) };
  }

  // --- the anos builders ---------------------------------------------------

  /**
   * The creation payload, the test wallet's buildCreateAccountTransaction
   * with the wallet keys from the signing server: the eight public keys in
   * schema order, accountId the SHA-256 of key1 + postQuantumKey1 (the hex
   * strings joined), transactionId the SHA-256 of all eight joined, signed by
   * the six keys here over the RFC 8785 canonical bytes; /api/sign/<n> adds
   * the two wallet signatures.
   */
  buildCreateAccountTransaction(keys: BrowserAccountKeys, walletKeys: WalletPublicKeys, accountType: AccountType): CreateAccountTransaction {
    const publicKeys = Object.fromEntries(
      KEY_ROLES.map((role) => [role, role in keys ? bytesToHex(keys[role as BrowserKeyRole].publicKey) : walletKeys[role as keyof WalletPublicKeys]]),
    ) as Record<KeyRole, string>;
    const payload: CreateAccountPayload = {
      accountId: this.sha256Hex(publicKeys.key1 + publicKeys.postQuantumKey1),
      accountType,
      createdAt: new Date().toISOString(),
      transactionId: this.sha256Hex(KEY_ROLES.map((role) => publicKeys[role]).join('')),
      transactionType: 'accountCreation',
      publicKeys,
    };
    const message = this.canonicalBytes(payload);
    const signatures = Object.fromEntries(BROWSER_KEY_ROLES.map((role) => [role, bytesToHex(this.sign(keys[role], message))]));
    return { payload, signatures };
  }

  /**
   * A transfer of the given type out of `accountId`, chained on
   * `previousTransactionId` (the account's latest transaction, from
   * /get-account), dated `createdAt`: now for a plain, escrow or assisted
   * transfer, the lock plus the offset ahead for a guarded or vault one. The
   * transactionId is the SHA-256 of the canonical payload without it; the
   * payload with it is signed by pair one; /api/sign/<n> adds the wallet pair.
   */
  buildAnosTransferTransaction(
    pairOne: PairOne,
    accountId: string,
    previousTransactionId: string,
    accountIdTo: string,
    amount: bigint,
    transactionType: TransferType,
    createdAt: Date,
  ): AnosTransferTransaction {
    const payload = this.withTransactionId({
      accountId,
      previousTransactionId,
      transactionType,
      amount: amount.toString(),
      accountIdTo,
      createdAt: createdAt.toISOString(),
    });
    return { payload, signatures: this.signAsPairOne(pairOne, payload) };
  }

  /**
   * The break-glass move (2026-11-08, anossoftware spec 4.5): the whole
   * balance of an account whose user keys died with the passkey, out of
   * `accountId` into `accountIdTo`, a new account of the same type, chained
   * on `previousTransactionId` (the account's latest transaction, read with
   * the break-glass envelope), dated `createdAt`: now from a spending or
   * assisted account, the lock plus the offset ahead from a guarded or vault
   * one, as the account's own transfers are dated. Built like the other
   * transfers, then signed by the break-glass pair alone: no pair one and no
   * signing server, since the validators refuse any user-pair signature
   * beside the break-glass pair. Two attestors attest it on the ledger.
   */
  buildBreakGlassTransferTransaction(
    keys: BreakGlassKeys,
    accountId: string,
    previousTransactionId: string,
    accountIdTo: string,
    amount: bigint,
    createdAt: Date,
  ): AnosTransferTransaction {
    const payload = this.withTransactionId({
      accountId,
      previousTransactionId,
      transactionType: 'breakGlassTransfer' as const,
      amount: amount.toString(),
      accountIdTo,
      createdAt: createdAt.toISOString(),
    });
    return { payload, signatures: this.signAsBreakGlass(keys, payload) };
  }

  /** A transfer to the fund staking `amount` (millionths) for `stakeFor`, dated now. */
  buildTransferToFund(pairOne: PairOne, accountId: string, previousTransactionId: string, amount: bigint, stakeFor: StakePurpose): TransferToFundTransaction {
    const payload = this.withTransactionId({
      accountId,
      previousTransactionId,
      transactionType: 'transferToFund' as const,
      amount: amount.toString(),
      accountIdTo: FUND_ACCOUNT_ID,
      createdAt: new Date().toISOString(),
      stakeFor,
    });
    return { payload, signatures: this.signAsPairOne(pairOne, payload) };
  }

  /** A payment to the fund of `amount` (millionths) for `paymentFor`, dated now (anossoftware spec 35). It adds no stake. The date is the moment of the build, in the form the masterpod counts by: ISO 8601 in UTC with milliseconds. */
  buildPaymentToFund(pairOne: PairOne, accountId: string, previousTransactionId: string, amount: bigint, paymentFor: string): PaymentToFundTransaction {
    const payload = this.withTransactionId({
      accountId,
      previousTransactionId,
      transactionType: 'paymentToFund' as const,
      amount: amount.toString(),
      accountIdTo: FUND_ACCOUNT_ID,
      createdAt: new Date().toISOString(),
      paymentFor,
    });
    return { payload, signatures: this.signAsPairOne(pairOne, payload) };
  }

  /** A fund proposal by the guardian whose pair one this is: the fund as accountId, dated now, the payouts as given. */
  buildFundProposal(pairOne: PairOne, guardianId: string, payouts: Payout[]): FundProposalTransaction {
    const payload = this.withTransactionId({
      accountId: FUND_ACCOUNT_ID,
      guardianId,
      transactionType: 'fundProposal' as const,
      createdAt: new Date().toISOString(),
      payouts,
    });
    return { payload, signatures: this.signAsPairOne(pairOne, payload) };
  }

  /** Any follow-up payload: signedAt (now) added, then signed by pair one. The validators compute the follow-up's own id. */
  buildFollowUp<T extends FollowUpPayload>(pairOne: PairOne, payload: T): FollowUp<T> {
    const signed = { ...payload, signedAt: new Date().toISOString() };
    return { payload: signed, signatures: this.signAsPairOne(pairOne, signed) };
  }

  /** P-256 signs sha256(message) in compact r||s form; ML-DSA signs the bytes directly. */
  sign(key: SigningKey, message: Uint8Array): Uint8Array {
    switch (key.algorithm) {
      case 'P-256':
        return p256.sign(message, key.secretKey);
      case 'ML-DSA-87':
        return ml_dsa87.sign(message, key.secretKey);
    }
  }

  /** The fingerprint of a payload (2026-11-20, wallet spec 3): the SHA-256 of its RFC 8785 canonical bytes, the bytes pair one signs and a signing server signs, as lowercase hex. */
  fingerprint(payload: object): string {
    return bytesToHex(sha256(this.canonicalBytes(payload)));
  }

  /** The challenge a passkey answers before a signing server signs (2026-11-20, wallet spec 3): the SHA-256 of SIGNING_PASSKEY_LABEL followed by the fingerprints joined by commas, as hex. One answer so covers every payload whose fingerprint is in the list, and nothing else. */
  signingChallenge(fingerprints: string[]): string {
    return this.sha256Hex(SIGNING_PASSKEY_LABEL + fingerprints.join(','));
  }

  /** The payload with its transactionId: the SHA-256 of the canonical JSON of the payload without it. */
  private withTransactionId<T extends object>(unsigned: T): T & { transactionId: string } {
    return { ...unsigned, transactionId: bytesToHex(sha256(this.canonicalBytes(unsigned))) };
  }

  /** Signatures over the payload's canonical bytes by pair one. */
  private signAsPairOne(pairOne: PairOne, payload: object): TransferSignatures {
    const message = this.canonicalBytes(payload);
    return {
      key1: bytesToHex(this.sign(pairOne.key1, message)),
      postQuantumKey1: bytesToHex(this.sign(pairOne.postQuantumKey1, message)),
    };
  }

  /** Signatures over the payload's canonical bytes by the break-glass pair, and nothing else: the validators' break-glass rule (anossoftware spec 22) refuses a user-pair signature beside them. */
  private signAsBreakGlass(keys: BreakGlassKeys, payload: object): TransferSignatures {
    const message = this.canonicalBytes(payload);
    return {
      breakGlassKey: bytesToHex(this.sign(keys.breakGlassKey, message)),
      breakGlassPostQuantumKey: bytesToHex(this.sign(keys.breakGlassPostQuantumKey, message)),
    };
  }

  // --- attestation (masterpod spec 13.6) ---------------------------------------

  /**
   * A dispute case's secret wrapped to an attestor pod's chat public key:
   * the room key wrap of section 7 (wrapRoomKey: an ephemeral P-256 pair,
   * ML-KEM-1024 encapsulation, HKDF, AES-GCM) over the 96 secret bytes of
   * the case pair (x25519 secret (32) || ml-kem seed (64)): e.public (33) ||
   * ct (1568) || the secret under KEK_room (124) = 1725 bytes. The opener
   * wraps one for every attestor pod, itself included.
   */
  wrapCaseSecret(secret: Uint8Array, chatP256PublicHex: string, chatKemPublicHex: string): Promise<Bytes> {
    if (secret.length !== CASE_SECRET_BYTES) throw new Error(`case secret must be ${CASE_SECRET_BYTES} bytes, got ${secret.length}`);
    return this.wrapRoomKey(secret, chatP256PublicHex, chatKemPublicHex);
  }

  /**
   * The 96 secret bytes of a case pair out of a wrap made for this pod, with
   * its chat keys (the mirror of wrapCaseSecret, as unwrapRoomKey mirrors
   * wrapRoomKey); hybridKeysFromSecret makes the pair. Throws when the
   * bytes were not wrapped for these keys.
   */
  async unwrapCaseSecret(wrapped: Uint8Array, chat: ChatKeys): Promise<Bytes> {
    if (wrapped.length !== CASE_WRAP_BYTES) throw new Error(`wrapped case key must be ${CASE_WRAP_BYTES} bytes, got ${wrapped.length}`);
    const ephemeralPublic = wrapped.subarray(0, P256_PUBLIC_BYTES);
    const cipherText = wrapped.subarray(P256_PUBLIC_BYTES, P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES);
    const sealed = wrapped.subarray(P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES);
    const ss1 = p256.getSharedSecret(chat.p256Secret, ephemeralPublic, true).subarray(1);
    const ss2 = ml_kem1024.decapsulate(cipherText, chat.kemSecret);
    const kek = await this.hkdf(concatBytes(ss1, ss2), INFO.roomKeyWrap, 32);
    const secret = await this.decrypt(kek, sealed);
    if (secret.length !== CASE_SECRET_BYTES) throw new Error(`case secret must open to ${CASE_SECRET_BYTES} bytes, got ${secret.length}`);
    return secret;
  }

  /** A content key, 32 random bytes per evidence file; the file goes under it, the key under the pod's encryption key and to the case key. */
  newContentKey(): Bytes {
    return this.randomBytes(32);
  }

  // --- personal sites (masterpod spec section 43) --------------------------------
  //
  // A personal site has a key pair of the recovery pair's kind, X25519 with
  // ML-KEM-1024 (generateHybridKeys), which its owner's wallet makes. The
  // masterpod is given the public halves (hybridPublicKeyOf). The pair's 96
  // secret bytes are what the owner keeps and what each follower is handed,
  // each copy wrapped to that pod's chat key.

  /** The 96 secret bytes of a site's pair: x25519 secret (32) || ml-kem seed (64). hybridKeysFromSecret makes the pair again from them. */
  siteSecretOf(keys: HybridKeys): Bytes {
    return toBuffer(concatBytes(keys.x25519Secret, keys.kemSeed));
  }

  /** A site's secret wrapped to a pod's chat public key, as a dispute case's secret is wrapped (wrapCaseSecret): 1725 bytes. The owner wraps one for itself when it makes the site, and one for each pod it approves. */
  wrapSiteSecret(secret: Uint8Array, chatP256PublicHex: string, chatKemPublicHex: string): Promise<Bytes> {
    return this.wrapCaseSecret(secret, chatP256PublicHex, chatKemPublicHex);
  }

  /** The 96 secret bytes of a site out of a wrap made for this pod, with its chat keys. Throws when the bytes were not wrapped for these keys. */
  unwrapSiteSecret(wrapped: Uint8Array, chat: ChatKeys): Promise<Bytes> {
    return this.unwrapCaseSecret(wrapped, chat);
  }

  /** The key that the texts of a personal site's posts and of the comments under them are under: HKDF(the site's 96 secret bytes, 'masterpod/site-text/v1', 32). A post's text, or a comment's, goes under it as a chat message goes under a room key (encryptText, decryptText). */
  siteTextKey(secret: Uint8Array): Promise<Bytes> {
    return this.hkdf(secret, INFO.siteText, 32);
  }

  /**
   * The key of one live stream of a personal site: 32 bytes, from the
   * site's 96 secret bytes and the live stream's id. The owner's wallet
   * and the wallet of every follower whom the owner approved derive the
   * same key, and the frames of picture and sound are encrypted with it
   * before they leave the streamer's browser. Neither the masterpod nor
   * the media server has a site's secret, so neither can derive it.
   */
  liveStreamKey(secret: Uint8Array, liveStreamId: string): Promise<Bytes> {
    return this.hkdf(secret, `${INFO.liveStreamKey}${liveStreamId}`, 32);
  }

  /**
   * The key pair that one video of a personal site is encrypted to, from
   * the site's 96 secret bytes and the video's id: a pair of the chat
   * keys' kind, P-256 with ML-KEM-1024. The owner's wallet works it out
   * before it sends the video's file and hands the masterpod the pair's
   * public halves with the upload's start, and the masterpod encrypts the
   * converted video and its still picture to them. The wallet of every
   * follower whom the owner approved holds the site's secret too and
   * works the same pair out, so it can work out the video's key from the
   * video's head (videoKey). The masterpod has no site's secret, so it
   * cannot. Nothing of the pair is kept anywhere: it is worked out anew
   * when it is needed.
   *
   * HKDF-SHA-256 over the secret gives 112 bytes, with an empty salt and
   * the info 'masterpod/site-video/v1/' and the video's id. The first 48
   * become the P-256 secret, by the curve's own rule for making a secret
   * from that many bytes, and the last 64 are the ML-KEM seed. The id is
   * the text that the masterpod hands a video out under, 64 small hex
   * characters, and any other text throws: the same id in capital letters
   * would give another pair.
   */
  async siteVideoPair(secret: Uint8Array, videoIdHex: string): Promise<ChatKeys> {
    if (!/^[0-9a-f]{64}$/.test(videoIdHex)) throw new Error("a video's id must be 64 small hex characters");
    const made = await this.hkdf(secret, `${INFO.siteVideo}${videoIdHex}`, P256_SEED_BYTES + 64);
    return this.chatKeysFrom(p256.utils.randomSecretKey(made.subarray(0, P256_SEED_BYTES)), made.subarray(P256_SEED_BYTES));
  }

  /**
   * The key pair that one video of a chat is encrypted to, from the
   * chat's room key and the video's id: a pair of the chat keys' kind,
   * P-256 with ML-KEM-1024. The sender's wallet works it out before it
   * sends the video's file and hands the masterpod the pair's public
   * halves with the upload's start, and the masterpod encrypts the
   * converted video and its still picture to them. The wallet of every
   * member of the chat holds the room's key too and works the same pair
   * out, so it can work out the video's key from the video's head
   * (videoKey). The masterpod has no room's key but an event room's, so
   * in every other chat it cannot. The
   * message that names the video holds its id and no key. Nothing of the
   * pair is kept anywhere: it is worked out anew when it is needed. The
   * key of a video call is worked out from the room's key in the same
   * way (callKey).
   *
   * HKDF-SHA-256 over the room's key gives 112 bytes, with an empty salt
   * and the info 'masterpod/chat-video/v1/' and the video's id. The first
   * 48 become the P-256 secret, by the curve's own rule for making a
   * secret from that many bytes, and the last 64 are the ML-KEM seed, as
   * for a personal site's video (siteVideoPair). The id is the text that
   * the masterpod hands a video out under, 64 small hex characters, and
   * any other text throws.
   */
  async chatVideoPair(roomKey: Uint8Array, videoIdHex: string): Promise<ChatKeys> {
    if (!/^[0-9a-f]{64}$/.test(videoIdHex)) throw new Error("a video's id must be 64 small hex characters");
    const made = await this.hkdf(roomKey, `${INFO.chatVideo}${videoIdHex}`, P256_SEED_BYTES + 64);
    return this.chatKeysFrom(p256.utils.randomSecretKey(made.subarray(0, P256_SEED_BYTES)), made.subarray(P256_SEED_BYTES));
  }

  /**
   * The key pair that one photo of a chat is encrypted to, from the
   * chat's room key and the photo's id: a pair of the chat keys' kind,
   * P-256 with ML-KEM-1024. The sender's wallet works it out and hands the
   * masterpod the pair's public halves with the photo, and the masterpod
   * encrypts the photo to them once the picture check has passed it. The
   * wallet of every member of the chat holds the room's key too and works
   * the same pair out, so it can decrypt the photo (openChatPhoto). The
   * masterpod has no room's key but an event room's, so in every other
   * chat it cannot. The message that the photo is sent with holds no id
   * and no key. Nothing of the pair is kept anywhere: it is worked out
   * anew when it is needed.
   *
   * HKDF-SHA-256 over the room's key gives 112 bytes, with an empty salt
   * and the info 'masterpod/chat-photo/v1/' and the photo's id. The first
   * 48 become the P-256 secret, by the curve's own rule for making a
   * secret from that many bytes, and the last 64 are the ML-KEM seed, as
   * for a chat's video (chatVideoPair). The id is the text that the
   * masterpod hands a photo out under, 64 small hex characters, and any
   * other text throws.
   */
  async chatPhotoPair(roomKey: Uint8Array, photoIdHex: string): Promise<ChatKeys> {
    if (!/^[0-9a-f]{64}$/.test(photoIdHex)) throw new Error("a photo's id must be 64 small hex characters");
    const made = await this.hkdf(roomKey, `${INFO.chatPhoto}${photoIdHex}`, P256_SEED_BYTES + 64);
    return this.chatKeysFrom(p256.utils.randomSecretKey(made.subarray(0, P256_SEED_BYTES)), made.subarray(P256_SEED_BYTES));
  }

  /**
   * A chat's photo, as /get-chat-photo hands it out behind the photo's
   * id, opened with the photo's pair (chatPhotoPair): the JPEG. The
   * masterpod encrypted it to the pair's public halves in the form of a
   * keeper's size (openKeeper), with a label of its own: e.public (33) ||
   * ct (1568) || iv (12) || the photo under the key || tag (16), which is
   * 1629 bytes more than the photo. The key is HKDF(ss1 || ss2,
   * 'masterpod/chat-photo/v1', 32). The authenticated data is that label
   * and the photo's id (32 bytes), so bytes that are handed out as
   * another photo's do not open. Throws when the pair is not that
   * photo's or the bytes are not that photo.
   */
  async openChatPhoto(locked: Uint8Array, pair: ChatKeys, photoIdHex: string): Promise<Bytes> {
    const head = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES;
    if (locked.length < head + IV_BYTES + TAG_BYTES) throw new Error(`photo too short: ${locked.length} bytes`);
    const ephemeralPublic = locked.subarray(0, P256_PUBLIC_BYTES);
    const cipherText = locked.subarray(P256_PUBLIC_BYTES, head);
    const iv = locked.subarray(head, head + IV_BYTES);
    const sealed = locked.subarray(head + IV_BYTES);
    const ss1 = p256.getSharedSecret(pair.p256Secret, ephemeralPublic, true).subarray(1);
    const ss2 = ml_kem1024.decapsulate(cipherText, pair.kemSecret);
    const key = await this.hkdf(concatBytes(ss1, ss2), CHAT_PHOTO_LABEL, 32);
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['decrypt']);
    const aad = concatBytes(utf8ToBytes(CHAT_PHOTO_LABEL), idBytes(photoIdHex));
    const plaintext = await this.subtle.decrypt({ name: 'AES-GCM', iv: toBuffer(iv), additionalData: toBuffer(aad) }, aesKey, toBuffer(sealed));
    return new Uint8Array(plaintext);
  }

  /**
   * The still picture of a personal site's video or of a chat's, as
   * /get-video hands it out, opened with the video's key (videoKey): the
   * JPEG. The masterpod encrypted it under that key with AES-256-GCM,
   * with twelve bytes of
   * 0xfe as the nonce, which no piece of the video has, and with the
   * label 'masterpod/video/v1' and the video's id as authenticated data:
   * the picture's ciphertext and its tag of 16 bytes. Throws when the key
   * is not that video's, or the bytes are not that video's still picture.
   */
  async openVideoStill(locked: Uint8Array, key: Uint8Array, videoIdHex: string): Promise<Bytes> {
    if (locked.length < TAG_BYTES) throw new Error(`still picture too short: ${locked.length} bytes`);
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['decrypt']);
    const aad = concatBytes(utf8ToBytes(VIDEO_LABEL), hexToBytes(videoIdHex));
    const plain = await this.subtle.decrypt({ name: 'AES-GCM', iv: toBuffer(new Uint8Array(IV_BYTES).fill(0xfe)), additionalData: toBuffer(aad) }, aesKey, toBuffer(locked));
    return new Uint8Array(plain);
  }

  /** The authenticated data of one picture of a personal site's post: the label, the post's id (32 bytes) and the picture's number (one byte). The masterpod encrypts the picture with these bytes, so a picture that comes under another post's address or another number does not open. */
  sitePictureAad(postIdHex: string, number: number): Bytes {
    return toBuffer(concatBytes(utf8ToBytes(SITE_PICTURE_LABEL), hexToBytes(postIdHex), new Uint8Array([number])));
  }

  /** One picture of a personal site's post, as the picture's address hands it out, opened with the site's pair: the masterpod encrypted it to the site's public halves right after the picture check (decryptFromHybrid). Throws when the pair is not the site's or the bytes are not that post's picture of that number. */
  openSitePicture(keys: HybridKeys, postIdHex: string, number: number, locked: Uint8Array): Promise<Bytes> {
    return this.decryptFromHybrid(keys, locked, this.sitePictureAad(postIdHex, number));
  }

  /**
   * One size of a keeper, a photo that a member keeps on their anoPod, as
   * the masterpod hands it out, opened with the pod's chat keys. The
   * masterpod encrypted the picture to the pod's chat public key, in the
   * form of the room key wrap (wrapRoomKey) with a label of the keeper's
   * own and with authenticated data: e.public (33) || ct (1568) || iv (12)
   * || the picture under the key || tag (16), which is 1629 bytes more
   * than the picture, whatever its length. The key is HKDF(ss1 || ss2,
   * 'masterpod/keeper/v1', 32). The authenticated data is that label, the
   * keeper's id (32 bytes) and the size's number (one byte: 1 the small
   * picture of the list, 2 the picture of the keeper's own page, 3 the
   * original), so bytes that are handed out as another keeper's, or as
   * another size, do not open. Throws when the keys are not the pod's or
   * the bytes are not that keeper's picture of that size.
   */
  async openKeeper(locked: Uint8Array, chat: ChatKeys, keeperIdHex: string, size: 1 | 2 | 3): Promise<Bytes> {
    const head = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES;
    if (locked.length < head + IV_BYTES + TAG_BYTES) throw new Error(`keeper too short: ${locked.length} bytes`);
    const ephemeralPublic = locked.subarray(0, P256_PUBLIC_BYTES);
    const cipherText = locked.subarray(P256_PUBLIC_BYTES, head);
    const iv = locked.subarray(head, head + IV_BYTES);
    const sealed = locked.subarray(head + IV_BYTES);
    const ss1 = p256.getSharedSecret(chat.p256Secret, ephemeralPublic, true).subarray(1);
    const ss2 = ml_kem1024.decapsulate(cipherText, chat.kemSecret);
    const key = await this.hkdf(concatBytes(ss1, ss2), KEEPER_LABEL, 32);
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['decrypt']);
    const aad = concatBytes(utf8ToBytes(KEEPER_LABEL), hexToBytes(keeperIdHex), new Uint8Array([size]));
    const plaintext = await this.subtle.decrypt({ name: 'AES-GCM', iv: toBuffer(iv), additionalData: toBuffer(aad) }, aesKey, toBuffer(sealed));
    return new Uint8Array(plaintext);
  }

  // --- anoShare: keepers that a member shares with their anoCircles -----------------
  //
  // An anoCircle, a circle for short, is a list of people that belongs to
  // one member, its owner. A circle has a secret, 96 random bytes that the
  // owner's wallet makes (newCircleSecret). The owner and each person in
  // the circle have a copy of it, each encrypted to that pod's chat keys in
  // the form of a personal site's secret (wrapSiteSecret, unwrapSiteSecret),
  // and the masterpod can decrypt none of the copies. Two keys come from
  // the secret (circleKeys): one for the keys of the keepers that are
  // shared with the circle, and one for the comments on them. A circle's
  // name is for its owner alone, and is encrypted with a key from the
  // owner's anoPod encryption key (circleNameKey).
  //
  // A shared keeper is not copied. The owner's wallet works out the key of
  // each of the keeper's three sizes from that size's head
  // (keeperSizeKey), and for a video keeper the video's key (videoKey),
  // and encrypts them for the circle (sealKeeperKeys). The wallet of a
  // person in the circle decrypts them (openKeeperKeys) and with them a
  // size as the masterpod hands it out from the owner's own file
  // (openKeeperWithKey). It has no private key of the owner's.

  /** The secret of a new circle: 96 random bytes. */
  newCircleSecret(): Bytes {
    return this.randomBytes(CASE_SECRET_BYTES);
  }

  /**
   * The two keys of a circle, 32 bytes each, from the circle's 96 secret
   * bytes, with an empty salt: `keys` is HKDF(secret,
   * 'masterpod/anocircle-keys/v1', 32), under which the keys of a shared
   * keeper are encrypted (sealKeeperKeys), and `text` is HKDF(secret,
   * 'masterpod/anocircle-text/v1', 32), under which a comment is
   * (sealCircleText). Throws when the secret has not its 96 bytes.
   */
  async circleKeys(secret: Uint8Array): Promise<{ keys: Bytes; text: Bytes }> {
    if (secret.length !== CASE_SECRET_BYTES) throw new Error(`a circle's secret must be ${CASE_SECRET_BYTES} bytes, got ${secret.length}`);
    return { keys: await this.hkdf(secret, INFO.circleKeys, 32), text: await this.hkdf(secret, INFO.circleText, 32) };
  }

  /** The key of the names of a member's circles, 32 bytes: HKDF(the anoPod encryption key, 'masterpod/anocircle-name/v1', 32). Only the owner's wallet has it, so only the owner reads a circle's name. */
  circleNameKey(encryptionKey: Uint8Array): Promise<Bytes> {
    return this.hkdf(encryptionKey, INFO.circleName, 32);
  }

  /** A circle's name as the masterpod keeps it, as base64: iv (12) || the name under the names' key || tag (16). The authenticated data is the names' label and the circle's id (32 bytes), so a name that is handed back as another circle's does not decrypt. */
  async sealCircleName(nameKey: Uint8Array, circleIdHex: string, name: string): Promise<string> {
    return this.toBase64(await this.sealWith(nameKey, concatBytes(utf8ToBytes(INFO.circleName), idBytes(circleIdHex)), utf8ToBytes(name)));
  }

  /** The reverse of sealCircleName. Throws when the key is not this pod's names' key or the bytes are not that circle's name. */
  async openCircleName(nameKey: Uint8Array, circleIdHex: string, sealedBase64: string): Promise<string> {
    return this.fromUtf8(await this.openWith(nameKey, concatBytes(utf8ToBytes(INFO.circleName), idBytes(circleIdHex)), this.fromBase64(sealedBase64)));
  }

  /**
   * The key of one size of a keeper, 32 bytes, from the head of that
   * encrypted size and the pod's chat keys. The head is the size's first
   * 1601 bytes, which /get-keeper-heads hands out: e.public (33) || ct
   * (1568). The key is HKDF(ss1 || ss2, 'masterpod/keeper/v1', 32), the
   * key that openKeeper works out for itself, and it decrypts that one
   * size of that one keeper and nothing else.
   *
   * The owner's wallet works it out when a keeper is shared. It encrypts
   * the keys of the three sizes for the circle (sealKeeperKeys), and it
   * hands the masterpod the key of the 720-pixel size for the picture
   * check. The private half of the pod's key is never handed over. Throws
   * when the head has not its 1601 bytes.
   */
  async keeperSizeKey(head: Uint8Array, chat: ChatKeys): Promise<Bytes> {
    const length = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES;
    if (head.length !== length) throw new Error(`the head of a size must be ${length} bytes, got ${head.length}`);
    const ss1 = p256.getSharedSecret(chat.p256Secret, head.subarray(0, P256_PUBLIC_BYTES), true).subarray(1);
    const ss2 = ml_kem1024.decapsulate(head.subarray(P256_PUBLIC_BYTES), chat.kemSecret);
    return this.hkdf(concatBytes(ss1, ss2), KEEPER_LABEL, 32);
  }

  /**
   * The keys of a shared keeper, encrypted for one circle: iv (12) || the
   * keys under the circle's key || tag (16). `keys` is the keys of the
   * keeper's three sizes in their order, the small picture, the 720-pixel
   * size and the original, and for a video keeper the video's key behind
   * them, 32 bytes each: 124 bytes for a photo, 156 for a video. The
   * authenticated data is the label of the circle's key, the circle's id
   * and the keeper's id (32 bytes each), so keys that are handed out as
   * another keeper's, or as another circle's, do not decrypt.
   */
  async sealKeeperKeys(circleKey: Uint8Array, circleIdHex: string, keeperIdHex: string, keys: Uint8Array[]): Promise<Bytes> {
    if (keys.some((key) => key.length !== 32)) throw new Error('each key of a keeper must be 32 bytes');
    return this.sealWith(circleKey, concatBytes(utf8ToBytes(INFO.circleKeys), idBytes(circleIdHex), idBytes(keeperIdHex)), concatBytes(...keys));
  }

  /** The reverse of sealKeeperKeys: the keys, 32 bytes each, in their order. Throws when the circle's key, the circle or the keeper is another one, or when what decrypts is not three or four keys. */
  async openKeeperKeys(circleKey: Uint8Array, circleIdHex: string, keeperIdHex: string, sealed: Uint8Array): Promise<Bytes[]> {
    const plain = await this.openWith(circleKey, concatBytes(utf8ToBytes(INFO.circleKeys), idBytes(circleIdHex), idBytes(keeperIdHex)), sealed);
    if (plain.length !== 96 && plain.length !== 128) throw new Error(`the keys of a keeper must be 96 or 128 bytes, got ${plain.length}`);
    const keys: Bytes[] = [];
    for (let at = 0; at < plain.length; at += 32) keys.push(plain.slice(at, at + 32));
    plain.fill(0);
    return keys;
  }

  /**
   * One size of a keeper, as the masterpod hands it out, decrypted with
   * the key of that size and with no private key: what follows the
   * size's first 1601 bytes is iv (12) || the picture under the key ||
   * tag (16), and the authenticated data is the keeper's label, the
   * keeper's id and the size's number, as in openKeeper. The wallet of a
   * person in a circle decrypts a shared keeper so. Throws when the key
   * is not that size's, or the bytes are not that keeper's picture of
   * that size.
   */
  async openKeeperWithKey(locked: Uint8Array, key: Uint8Array, keeperIdHex: string, size: 1 | 2 | 3): Promise<Bytes> {
    const head = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES;
    if (locked.length < head + IV_BYTES + TAG_BYTES) throw new Error(`keeper too short: ${locked.length} bytes`);
    return this.openWith(key, concatBytes(utf8ToBytes(KEEPER_LABEL), idBytes(keeperIdHex), new Uint8Array([size])), locked.subarray(head));
  }

  /** A comment on a shared keeper as the masterpod keeps it, as base64: iv (12) || the text under the comments' key of the circle || tag (16). The authenticated data is the label of that key and the shared keeper's id (32 bytes), so a comment that is handed out under another shared keeper does not decrypt. */
  async sealCircleText(textKey: Uint8Array, sharedIdHex: string, text: string): Promise<string> {
    return this.toBase64(await this.sealWith(textKey, concatBytes(utf8ToBytes(INFO.circleText), idBytes(sharedIdHex)), utf8ToBytes(text)));
  }

  /** The reverse of sealCircleText. Throws when the key is not that circle's, or the bytes are not a comment on that shared keeper. */
  async openCircleText(textKey: Uint8Array, sharedIdHex: string, sealedBase64: string): Promise<string> {
    return this.fromUtf8(await this.openWith(textKey, concatBytes(utf8ToBytes(INFO.circleText), idBytes(sharedIdHex)), this.fromBase64(sealedBase64)));
  }

  /** AES-256-GCM with a fresh random IV and with authenticated data: iv || ciphertext || tag. */
  private async sealWith(key: Uint8Array, aad: Uint8Array, plain: Uint8Array): Promise<Bytes> {
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['encrypt']);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const sealed = await this.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: toBuffer(aad) }, aesKey, toBuffer(plain));
    return toBuffer(concatBytes(iv, new Uint8Array(sealed)));
  }

  /** The reverse of sealWith. Throws when the key or the authenticated data is another one, and when the bytes were changed. */
  private async openWith(key: Uint8Array, aad: Uint8Array, sealed: Uint8Array): Promise<Bytes> {
    if (sealed.length < IV_BYTES + TAG_BYTES) throw new Error(`ciphertext too short: ${sealed.length} bytes`);
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['decrypt']);
    const plain = await this.subtle.decrypt({ name: 'AES-GCM', iv: toBuffer(sealed.subarray(0, IV_BYTES)), additionalData: toBuffer(aad) }, aesKey, toBuffer(sealed.subarray(IV_BYTES)));
    return new Uint8Array(plain);
  }

  /**
   * Joy's answer to a message in the tool maker, as the masterpod hands
   * it out to a wallet that did not read the answer itself, opened with
   * the pod's chat keys. The masterpod encrypted it to the pod's chat
   * public key when Joy's work had ended, in the form of a keeper's size
   * (openKeeper) with a label of its own, and cannot open it. The key is
   * HKDF(ss1 || ss2, 'masterpod/tool-maker-answer/v1', 32). The
   * authenticated data is that label, the pod's id (32 bytes) and the
   * message's id (16 bytes), so bytes that are handed out as the answer
   * to another message, or as another pod's, do not open. Returns what
   * is inside, as text: JSON with Joy's words, and for an answer that
   * ended how it ended. Throws when the keys are not the pod's or the
   * bytes are not the answer to that message.
   */
  async openToolMakerAnswer(locked: Uint8Array, chat: ChatKeys, anopodIdHex: string, messageIdHex: string): Promise<string> {
    const head = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES;
    if (locked.length < head + IV_BYTES + TAG_BYTES) throw new Error(`answer too short: ${locked.length} bytes`);
    const ss1 = p256.getSharedSecret(chat.p256Secret, locked.subarray(0, P256_PUBLIC_BYTES), true).subarray(1);
    const ss2 = ml_kem1024.decapsulate(locked.subarray(P256_PUBLIC_BYTES, head), chat.kemSecret);
    const key = await this.hkdf(concatBytes(ss1, ss2), TOOL_MAKER_ANSWER_LABEL, 32);
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['decrypt']);
    const aad = concatBytes(utf8ToBytes(TOOL_MAKER_ANSWER_LABEL), hexToBytes(anopodIdHex), hexToBytes(messageIdHex));
    const plaintext = await this.subtle.decrypt({ name: 'AES-GCM', iv: toBuffer(locked.subarray(head, head + IV_BYTES)), additionalData: toBuffer(aad) }, aesKey, toBuffer(locked.subarray(head + IV_BYTES)));
    return this.fromUtf8(new Uint8Array(plaintext));
  }

  /**
   * The key of one anoTool, 32 bytes: HKDF-SHA-256 over the anoPod
   * encryption key, with an empty salt, with the text
   * 'masterpod/tool-key/v1/' followed by the tool's id as the info. The
   * masterpod encrypts every entry of that tool with it, and opens the
   * entries with it during a press that carries it; it is given no other
   * key. Nothing of the anoPod encryption key can be worked out from it,
   * and the key of one tool says nothing about the key of another.
   *
   * The id is the text that the masterpod answers a tool under, 64 small
   * hex characters, and any other text throws. The same id in capital
   * letters would give another key, and the masterpod can tell a wrong
   * key at a save only while it holds a readable copy of the tool's
   * entries. At any other time an entry that is saved under another key
   * makes every later list of that tool fail.
   */
  toolKey(encryptionKey: Uint8Array, toolIdHex: string): Promise<Bytes> {
    if (!/^[0-9a-f]{64}$/.test(toolIdHex)) throw new Error("a tool's id must be 64 small hex characters");
    return this.hkdf(encryptionKey, INFO.toolKey + toolIdHex, 32);
  }

  /**
   * The secret of a new anoCloudTool, 96 random bytes, with the key pair
   * that it is: a pair of the chat keys' kind (generateChatKeys), its
   * P-256 scalar (32) || its ML-KEM-1024 seed (64). An anoCloudTool is
   * used by several members, so its keys cannot come from one anoPod. The
   * masterpod encrypts the tool's photos to the pair's public halves, and
   * the key of the tool's entries is worked out from the secret
   * (cloudToolKey). chatKeysFromSecret makes the pair again. Each person in
   * the tool gets the secret encrypted to their own chat keys, in the form
   * of a personal site's secret (wrapSiteSecret, unwrapSiteSecret).
   */
  newCloudToolSecret(): { secret: Bytes; pair: ChatKeys } {
    const pair = this.generateChatKeys();
    return { secret: toBuffer(concatBytes(pair.p256Secret, pair.kemSeed)), pair };
  }

  /** The key of the entries and documents of one anoCloudTool, 32 bytes: HKDF-SHA-256 over the tool's 96 secret bytes, with an empty salt and the info 'masterpod/anocloudtool-key/v1'. It is to an anoCloudTool what toolKey is to an ordinary anoTool: the masterpod is handed it with every press that reads or writes what the tool saved. The secret cannot be worked out from it, so it opens no photo. */
  cloudToolKey(secret: Uint8Array): Promise<Bytes> {
    return this.hkdf(secret, INFO.cloudToolKey, 32);
  }

  /**
   * The key of one anoTool's typed words, 32 bytes: worked out as the
   * tool's key is (toolKey), with the text 'masterpod/tool-typed/v1/'
   * in the place of that key's own, so it is another key. Typed words
   * are what stands in the boxes of a tool's page, and which entries of
   * a list are ticked, before a button was pressed: the wallet saves
   * them at the masterpod while a member types, encrypted with this key
   * (sealToolTyped), and reads them back with the tool. The key never
   * leaves the wallet: the masterpod keeps bytes that it cannot open.
   * The id is the text that the masterpod answers a tool under, and any
   * other text throws.
   */
  toolTypedKey(encryptionKey: Uint8Array, toolIdHex: string): Promise<Bytes> {
    if (!/^[0-9a-f]{64}$/.test(toolIdHex)) throw new Error("a tool's id must be 64 small hex characters");
    return this.hkdf(encryptionKey, INFO.toolTyped + toolIdHex, 32);
  }

  /**
   * One row of an anoTool's typed words, encrypted with the key of that
   * tool's typed words: AES-256-GCM with a fresh random iv of 12 bytes,
   * iv || ciphertext || tag, which is 28 bytes more than `plain`. Bound
   * into it, as authenticated data, are the label
   * 'masterpod/tool-typed/v1/', whether the row is a form's or a
   * list's, that form's or list's name, and the tool's id (32 bytes): so
   * bytes that are handed back as another tool's row, as another form's
   * or as a list's do not open.
   */
  async sealToolTyped(key: Uint8Array, kind: 'form' | 'list', name: string, toolIdHex: string, plain: Uint8Array): Promise<Bytes> {
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['encrypt']);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const sealed = await this.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: toBuffer(toolTypedAad(kind, name, toolIdHex)) }, aesKey, toBuffer(plain));
    return toBuffer(concatBytes(iv, new Uint8Array(sealed)));
  }

  /** The reverse of sealToolTyped. Throws when the key is not that tool's key of typed words, and when the bytes are not that tool's row of that kind and name. */
  async openToolTyped(key: Uint8Array, kind: 'form' | 'list', name: string, toolIdHex: string, locked: Uint8Array): Promise<Bytes> {
    if (locked.length < IV_BYTES + TAG_BYTES) throw new Error(`typed words too short: ${locked.length} bytes`);
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['decrypt']);
    const plain = await this.subtle.decrypt(
      { name: 'AES-GCM', iv: toBuffer(locked.subarray(0, IV_BYTES)), additionalData: toBuffer(toolTypedAad(kind, name, toolIdHex)) },
      aesKey,
      toBuffer(locked.subarray(IV_BYTES)),
    );
    return new Uint8Array(plain);
  }

  /**
   * The key of one size of an anoTool's photo, 32 bytes, from the head of
   * that encrypted size and the pod's chat keys. An entry of a tool can
   * hold one photo, in two or three sizes, and the masterpod encrypted
   * each size to the pod's chat public key in the form of a keeper's size
   * (openKeeper), with the label of a tool's photo. The head of a size is
   * its first 1601 bytes: e.public (33) || ct (1568). The key is
   * HKDF(ss1 || ss2, 'masterpod/tool-photo/v1', 32), and it opens that
   * one size of that one photo and nothing else.
   *
   * In an anoCloudTool the photo is encrypted to the tool's own key pair,
   * and that pair (newCloudToolSecret) stands in the place of the pod's
   * chat keys here and in openToolPhoto.
   *
   * The wallet works it out for two things. It opens a size itself with
   * it (openToolPhoto). And when a member makes a tool's photo a keeper,
   * the wallet hands the masterpod the key of each size of that photo, in
   * the press: the masterpod cannot open a size without it, and it is
   * never handed the private half of the pod's key. Throws when the head
   * has not its 1601 bytes.
   */
  async toolPhotoKey(head: Uint8Array, chat: ChatKeys): Promise<Bytes> {
    const length = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES;
    if (head.length !== length) throw new Error(`the head of a size must be ${length} bytes, got ${head.length}`);
    const ss1 = p256.getSharedSecret(chat.p256Secret, head.subarray(0, P256_PUBLIC_BYTES), true).subarray(1);
    const ss2 = ml_kem1024.decapsulate(head.subarray(P256_PUBLIC_BYTES), chat.kemSecret);
    return this.hkdf(concatBytes(ss1, ss2), TOOL_PHOTO_LABEL, 32);
  }

  /**
   * The key of one encrypted video, worked out from the video's head, its
   * first 1,601 bytes, which /get-video hands out: e.public (33) || ct
   * (1568), the form of a keeper's size. The masterpod made the key for
   * that one video when it saved it, encrypted the video's pieces under
   * it and kept no copy. It is HKDF(ss1 || ss2, 'masterpod/video/v1',
   * 32), and it opens that one video and nothing else. `chat` is the key
   * pair that the video was encrypted to: the pod's own chat keys for a
   * video keeper, for a personal site's video the pair of that one video
   * (siteVideoPair), and for a chat's video the pair of that one video
   * (chatVideoPair).
   *
   * The wallet opens no video itself. It hands this key to the masterpod
   * at the start of a play (/start-video-play), which decrypts the video
   * with it while the browser's player asks for it, and deletes it when
   * the play is over. The private half of the pod's key is never handed
   * over. Throws when the head has not its 1601 bytes.
   */
  async videoKey(head: Uint8Array, chat: ChatKeys): Promise<Bytes> {
    const length = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES;
    if (head.length !== length) throw new Error(`the head of a video must be ${length} bytes, got ${head.length}`);
    const ss1 = p256.getSharedSecret(chat.p256Secret, head.subarray(0, P256_PUBLIC_BYTES), true).subarray(1);
    const ss2 = ml_kem1024.decapsulate(head.subarray(P256_PUBLIC_BYTES), chat.kemSecret);
    return this.hkdf(concatBytes(ss1, ss2), VIDEO_LABEL, 32);
  }

  /**
   * The key of one blob of the anoStore, worked out from the blob's head,
   * its 1,601 bytes, which /get-anotool and /list-anostore-saves hand out:
   * e.public (33) || ct (1568), the form of a video's head. A blob is
   * everything that one added tool has saved at one moment. The masterpod
   * made the key for that one blob when the tool had not been used for an
   * hour, encrypted the tool's records under it and kept no copy. It is
   * HKDF(ss1 || ss2, 'masterpod/anostore-blob/v1', 32), a video's key with
   * a label of its own (videoKey), and it opens that one blob and nothing
   * else. `chat` is the key pair that the blob was encrypted to: the pod's
   * own chat keys for a tool that one member has alone, and for an
   * anoCloudTool the tool's own pair, which the wallets of the people in
   * it work out of the tool's secret (chatKeysFromSecret), as for the
   * tool's photos.
   *
   * The wallet opens no blob itself. It hands this key to the masterpod,
   * which decrypts the blob with it and writes the tool's records as rows
   * again: at the first opening of the tool after the hour
   * (/open-anostore-data), and when the member has an earlier save
   * restored (/restore-anostore-save). The private half of the pair is
   * never handed over. Throws when the head has not its 1601 bytes.
   */
  async storeBlobKey(head: Uint8Array, chat: ChatKeys): Promise<Bytes> {
    const length = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES;
    if (head.length !== length) throw new Error(`the head of a blob must be ${length} bytes, got ${head.length}`);
    const ss1 = p256.getSharedSecret(chat.p256Secret, head.subarray(0, P256_PUBLIC_BYTES), true).subarray(1);
    const ss2 = ml_kem1024.decapsulate(head.subarray(P256_PUBLIC_BYTES), chat.kemSecret);
    return this.hkdf(concatBytes(ss1, ss2), STORE_BLOB_LABEL, 32);
  }

  /**
   * One size of an anoTool's photo, as the masterpod hands it out, opened
   * with the pod's chat keys: e.public (33) || ct (1568) || iv (12) ||
   * the picture under the key || tag (16), which is 1629 bytes more than
   * the picture. The key is the one of toolPhotoKey. The authenticated
   * data is the label 'masterpod/tool-photo/v1', the entry's id (32
   * bytes) and the size's number (one byte: 1 the small picture of a
   * list, 2 the picture of 720 pixels, 3 the full photo), so bytes that
   * are handed out as another entry's, as another size or as a keeper's
   * do not open. Throws when the keys are not the pod's or the bytes are
   * not that entry's picture of that size.
   */
  async openToolPhoto(locked: Uint8Array, chat: ChatKeys, entryIdHex: string, size: 1 | 2 | 3): Promise<Bytes> {
    const head = P256_PUBLIC_BYTES + KEM_CIPHERTEXT_BYTES;
    if (locked.length < head + IV_BYTES + TAG_BYTES) throw new Error(`photo too short: ${locked.length} bytes`);
    const key = await this.toolPhotoKey(locked.subarray(0, head), chat);
    const iv = locked.subarray(head, head + IV_BYTES);
    const sealed = locked.subarray(head + IV_BYTES);
    const aesKey = await this.subtle.importKey('raw', toBuffer(key), 'AES-GCM', false, ['decrypt']);
    const aad = concatBytes(utf8ToBytes(TOOL_PHOTO_LABEL), hexToBytes(entryIdHex), new Uint8Array([size]));
    const plaintext = await this.subtle.decrypt({ name: 'AES-GCM', iv: toBuffer(iv), additionalData: toBuffer(aad) }, aesKey, toBuffer(sealed));
    return new Uint8Array(plaintext);
  }
}
