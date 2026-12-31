/** Calls straight to the API, as one person with a visitor address of their own. */
import { API_URL, FULL_API_URL, WEB_URL } from '../setup/settings.ts';
import { apiVisitorHeaders, newVisitorAddress } from './visitor.ts';

const SESSION_COOKIE = '__Host-sid';

export interface Answer<T = any> {
  status: number;
  /** The parsed JSON, the text when it isn't JSON, or null when there is none. */
  body: T;
}

export class ApiClient {
  readonly address: string;
  /** The headers of the last answer. Not in `Answer`, which tests compare as a whole. */
  lastHeaders = new Headers();
  private session: string | null = null;
  private url = API_URL;

  constructor(address = newVisitorAddress()) {
    this.address = address;
  }

  /** The same person, signed in, on the second API, for which the Beta is full. Both have the same data. */
  onFullBeta(): ApiClient {
    const client = new ApiClient(this.address);
    client.session = this.session;
    client.url = FULL_API_URL;
    return client;
  }

  /**
   * Sends one call and returns the answer, whatever its status. `path` starts after `/api`. The body
   * goes as JSON, or as multipart when it is a `FormData`.
   */
  async call<T = any>(method: string, path: string, body?: unknown): Promise<Answer<T>> {
    const isForm = body instanceof FormData;
    const response = await fetch(`${this.url}/api${path}`, {
      method,
      redirect: 'manual',
      headers: {
        ...apiVisitorHeaders(this.address),
        ...(this.session && { cookie: `${SESSION_COOKIE}=${this.session}` }),
        // For a form, fetch sets the type itself: only it knows the boundary between the parts.
        ...(body !== undefined && !isForm && { 'content-type': 'application/json' }),
      },
      body: body === undefined || isForm ? body : JSON.stringify(body),
    });
    this.lastHeaders = response.headers;
    this.keepSession(response);
    return { status: response.status, body: parse(await response.text()) };
  }

  /** For the preparation of a test: returns the body, and throws unless the call succeeded. */
  async ok<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    const answer = await this.call<T>(method, path, body);
    if (answer.status < 200 || answer.status > 299) {
      throw new Error(`${method} ${path} answered ${answer.status}: ${JSON.stringify(answer.body)}`);
    }
    return answer.body;
  }

  /** For `context.addCookies()`: the browser is then signed in as this person. */
  browserCookies() {
    if (!this.session) throw new Error('This person is not signed in.');
    // Not `url`: Playwright then takes `secure` from its http, and Chromium refuses a `__Host-` cookie without it.
    const site = { domain: new URL(WEB_URL).hostname, path: '/' };
    return [{ name: SESSION_COOKIE, value: this.session, ...site, httpOnly: true, secure: true, sameSite: 'Lax' as const }];
  }

  private keepSession(response: Response): void {
    const cookie = response.headers.getSetCookie().find((header) => header.startsWith(`${SESSION_COOKIE}=`));
    // Signing out sends the cookie back empty.
    if (cookie) this.session = cookie.slice(SESSION_COOKIE.length + 1).split(';')[0] || null;
  }
}

function parse(text: string): any {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
