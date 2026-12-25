import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { TimeoutError, firstValueFrom, timeout } from 'rxjs';
import { LOG_MAX_ENTRIES, LOG_STRING_MAX } from '../constants';
import { LanguageService } from './language.service';

/** What every call resolves to: the status and the parsed body, `ok` for 2xx. Never throws on an HTTP error. */
export interface ApiResponse<T = unknown> {
  ok: boolean;
  status: number;
  body: T;
}

/** A refused request: { error }. */
export interface ApiError {
  error: string;
}

/** What postLines resolves to for an answer with status 200 (wallet spec 4.18; 2026-11-24): how many lines of JSON came, and whether the answer was read to its end. `whole` is false when the connection broke in the middle, and when nothing came for the time limit. */
export interface LinesRead {
  lines: number;
  whole: boolean;
}

/** One line of the activity log. */
export interface LogEntry {
  time: string;
  method: 'GET' | 'POST';
  path: string;
  status: number;
  body: unknown;
}

/**
 * The activity log (wallet spec 8.2, Log), and the one place every HTTP
 * call of the wallet goes through so it can be logged: the newest 40 calls,
 * path, status and answer, polls excepted (they pass `quiet`). Every path is
 * on the wallet's own origin: /api/masterpod/..., /api/anos/<n>/...,
 * /api/keyholder/<n>/..., /api/sign/<n>. A post or a get may carry a time
 * limit (`timeoutMs`; the keyholder deposit does, a read from a validator,
 * both signing calls, since the likes and comments (wallet spec 20) a
 * read of a post's comments, and since the site payments (wallet spec 21)
 * the start of a payment on a site and the question whether it is
 * complete): past it the call answers like a
 * network error,
 * status 0, with api.noAnswer as its reason. Since 2026-11-24 (wallet spec
 * 4.18) one kind of call is read while it is still arriving, postLines:
 * an answer that the masterpod writes line by line, which is the answer
 * of /ask-joy, the answer to a press of an anoTool's button that asks an
 * AI model or has a layout made, and the answer of /ask-tool-maker, a
 * message in the tool maker. Since the photo upload upgrade one kind of
 * call carries a photo as bytes, upload: a form (multipart/form-data)
 * with the signed request in one part and the photo in another; a
 * question to an AI model that carries a photo goes as such a form
 * through postLines. And one kind of call is answered with bytes,
 * postForBytes: the request for a photo of a chat, which the masterpod
 * answers with the encrypted photo as it is.
 */
@Injectable({ providedIn: 'root' })
export class LogService {
  private readonly http = inject(HttpClient);
  private readonly lang = inject(LanguageService);

  /** The newest calls first, at most LOG_MAX_ENTRIES. */
  readonly entries = signal<LogEntry[]>([]);

  /** The log as text, for the Log page. */
  readonly text = computed(() =>
    this.entries()
      .map((e) => `${e.time}  ${e.method} ${e.path}  ->  ${e.status}\n${JSON.stringify(e.body, shorten, 2)}`)
      .join('\n\n'),
  );

  clear(): void {
    this.entries.set([]);
  }

  /** POST `body` as JSON to `path` on this origin. `timeoutMs`, when given, caps the wait: a call that has not answered by then is `{ ok: false, status: 0 }` with api.noAnswer as its reason. */
  async post<T>(path: string, body: unknown, quiet = false, timeoutMs?: number): Promise<ApiResponse<T>> {
    const result = await this.request<T>(() => {
      const call = this.http.post<T>(path, body, { observe: 'response' });
      return timeoutMs === undefined ? call : call.pipe(timeout(timeoutMs));
    }, timeoutMs);
    if (!quiet) this.record('POST', path, result);
    return result;
  }

  /**
   * POST a form to `path` on this origin: `multipart/form-data`, the
   * format in which a browser sends a file together with other fields.
   * The browser writes the parts and the line that tells them apart, so
   * no type is named here. A keeper's photo, the picture of a press of
   * an anoTool's button and a chat's photo travel so, as bytes, beside
   * the signed request that names them. `timeoutMs` caps the wait as it does for a post: a
   * call that has not answered by then is `{ ok: false, status: 0 }` with
   * api.noAnswer as its reason. The Log gets the call's path, status and
   * answer, and nothing of the form. With `quiet` it gets the call only
   * when the call was not answered with a 2xx: the parts of a video's
   * file travel so, hundreds of them for one video.
   */
  async upload<T>(path: string, form: FormData, timeoutMs: number, quiet = false): Promise<ApiResponse<T>> {
    const result = await this.request<T>(() => this.http.post<T>(path, form, { observe: 'response' }).pipe(timeout(timeoutMs)), timeoutMs);
    if (!quiet || !result.ok) this.record('POST', path, result);
    return result;
  }

  /**
   * POST `body` as JSON to `path` on this origin, for an answer that is
   * bytes and no JSON: the request for a photo of a chat, which the
   * masterpod answers with the photo's id and the encrypted photo. A 2xx
   * resolves with the answer's bytes as they came; the type that the
   * answer names is not looked at. A refusal is JSON, as every refusal
   * is, and resolves as it does for post(): `{ ok: false, status }` with
   * the backend's body. `timeoutMs` caps the wait as it does for a post.
   * The Log gets the call only when it was not answered with a 2xx, and
   * never the bytes of a photo.
   */
  async postForBytes(path: string, body: unknown, timeoutMs: number): Promise<ApiResponse<Uint8Array>> {
    let result: ApiResponse<Uint8Array>;
    try {
      const res = await firstValueFrom(this.http.post(path, body, { observe: 'response', responseType: 'arraybuffer' }).pipe(timeout(timeoutMs)));
      result = { ok: true, status: res.status, body: new Uint8Array(res.body ?? new ArrayBuffer(0)) };
    } catch (err) {
      let reason: unknown;
      let status = 0;
      if (err instanceof TimeoutError) {
        reason = { error: this.lang.words().api.noAnswer(Math.round(timeoutMs / 1000)) };
      } else if (err instanceof HttpErrorResponse) {
        status = err.status;
        reason = err.status === 0 ? { error: this.lang.words().api.network } : err.error;
        // HttpClient hands the body of a refusal over as bytes too, since bytes were asked for: it is read as the JSON that it is.
        if (reason instanceof ArrayBuffer) {
          const text = new TextDecoder().decode(reason);
          try {
            reason = JSON.parse(text);
          } catch {
            reason = text;
          }
        }
      } else {
        throw err;
      }
      result = { ok: false, status, body: reason as Uint8Array };
    }
    if (!result.ok) this.record('POST', path, result);
    return result;
  }

  /** GET `path` on this origin. `timeoutMs`, when given, caps the wait as it does for a post: a call that has not answered by then is `{ ok: false, status: 0 }` with api.noAnswer as its reason. */
  async get<T>(path: string, quiet = false, timeoutMs?: number): Promise<ApiResponse<T>> {
    const result = await this.request<T>(() => {
      const call = this.http.get<T>(path, { observe: 'response' });
      return timeoutMs === undefined ? call : call.pipe(timeout(timeoutMs));
    }, timeoutMs);
    if (!quiet) this.record('GET', path, result);
    return result;
  }

  /**
   * POST `body` to `path` on this origin, as JSON or, when `body` is a
   * form, as that form (upload above says what a form is), and read the
   * answer while
   * it arrives (wallet spec 4.18; 2026-11-24): for a backend that writes
   * its answer as a stream of lines, each line one JSON object
   * (application/x-ndjson), which is what /ask-joy does. Each line is
   * handed to `onLine` as soon as it is whole. An empty line is passed
   * over, and so is a line that is no JSON. The call goes through the
   * browser's own fetch: HttpClient hands an answer over only once it has
   * ended.
   *
   * An answer with another status than 200 is a refusal, as for post():
   * `{ ok: false, status }` with the backend's body. For a 200 the call
   * resolves when the answer has ended, with how many lines came and
   * whether it was read to its end (LinesRead).
   *
   * `silenceMs` is how long nothing may arrive. Past it the call is given
   * up: before the answer began that is `{ ok: false, status: 0 }` with
   * api.noAnswer as its reason; in the middle of an answer it ends the
   * reading with `whole` false. The Log gets one entry for the call, with
   * its status and the two numbers, and none of the lines' own text.
   *
   * `leave`, when given, ends the call from outside, as the tool maker
   * does when the member leaves its page: the connection is closed.
   * Before the answer began the call then resolves as one that the
   * network did not carry, with status 0, and in the middle of an answer
   * the reading ends with `whole` false; the caller knows that it left.
   */
  async postLines(path: string, body: unknown, onLine: (line: unknown) => void, silenceMs: number, leave?: AbortSignal): Promise<ApiResponse<LinesRead>> {
    const result = await this.readLines(path, body, onLine, silenceMs, leave);
    this.record('POST', path, result);
    return result;
  }

  private async readLines(path: string, body: unknown, onLine: (line: unknown) => void, silenceMs: number, leave?: AbortSignal): Promise<ApiResponse<LinesRead>> {
    const stop = new AbortController();
    // The caller's own way to end the call: its signal ends this call's connection, as the watch on silence does.
    const left = () => stop.abort();
    if (leave?.aborted) stop.abort();
    else leave?.addEventListener('abort', left, { once: true });
    let silent = false;
    let watch: ReturnType<typeof setTimeout> | undefined;
    // The watch on silence: started now, and again each time something arrives.
    const heard = () => {
      clearTimeout(watch);
      watch = setTimeout(() => {
        silent = true;
        stop.abort();
      }, silenceMs);
    };
    heard();
    try {
      let res: Response;
      try {
        // A form goes as it is, and the browser names its type with the line that tells its parts apart; everything else goes as JSON.
        res = await fetch(path, body instanceof FormData ? { method: 'POST', body, signal: stop.signal } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal });
      } catch {
        const reason = silent ? this.lang.words().api.noAnswer(Math.round(silenceMs / 1000)) : this.lang.words().api.network;
        return { ok: false, status: 0, body: { error: reason } as unknown as LinesRead };
      }
      if (res.status !== 200 || res.body === null) {
        const text = await res.text().catch(() => '');
        let refusal: unknown = text;
        try {
          refusal = JSON.parse(text);
        } catch {
          // Not JSON: the text itself, as HttpClient hands it over.
        }
        return { ok: false, status: res.status, body: refusal as LinesRead };
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let lines = 0;
      let rest = '';
      const take = (line: string) => {
        if (line.trim() === '') return;
        let value: unknown;
        try {
          value = JSON.parse(line);
        } catch {
          return;
        }
        lines += 1;
        onLine(value);
      };
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          heard();
          rest += decoder.decode(value, { stream: true });
          let end = rest.indexOf('\n');
          while (end !== -1) {
            take(rest.slice(0, end));
            rest = rest.slice(end + 1);
            end = rest.indexOf('\n');
          }
        }
      } catch {
        return { ok: true, status: 200, body: { lines, whole: false } };
      }
      // A last line that came with no line break after it.
      take(rest + decoder.decode());
      return { ok: true, status: 200, body: { lines, whole: true } };
    } finally {
      clearTimeout(watch);
      leave?.removeEventListener('abort', left);
    }
  }

  private async request<T>(call: () => import('rxjs').Observable<import('@angular/common/http').HttpResponse<T>>, timeoutMs?: number): Promise<ApiResponse<T>> {
    try {
      const res = await firstValueFrom(call());
      return { ok: true, status: res.status, body: res.body as T };
    } catch (err) {
      if (err instanceof TimeoutError) {
        return { ok: false, status: 0, body: { error: this.lang.words().api.noAnswer(Math.round((timeoutMs ?? 0) / 1000)) } as T };
      }
      if (!(err instanceof HttpErrorResponse)) throw err;
      const reason = err.status === 0 ? { error: this.lang.words().api.network } : err.error;
      return { ok: false, status: err.status, body: reason as T };
    }
  }

  private record(method: LogEntry['method'], path: string, result: ApiResponse<unknown>): void {
    const entry: LogEntry = { time: new Date().toLocaleTimeString(this.lang.tag()), method, path, status: result.status, body: result.body };
    this.entries.update((entries) => [entry, ...entries].slice(0, LOG_MAX_ENTRIES));
  }
}

/** The one-line reason of a refused answer. */
export function reasonOf(res: ApiResponse<unknown>): string {
  const body = res.body as Partial<ApiError> | null;
  return `HTTP ${res.status}${body && typeof body.error === 'string' ? ': ' + body.error : ''}`;
}

/** JSON.stringify replacer that cuts long strings (images, keys) in the log. */
function shorten(_key: string, value: unknown): unknown {
  return typeof value === 'string' && value.length > LOG_STRING_MAX ? `${value.slice(0, LOG_STRING_MAX)}… (${value.length} chars)` : value;
}
