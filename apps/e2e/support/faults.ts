/**
 * Breaks, slows down or lists the web app's calls to the API, for one visitor or one Company. Take it
 * from the `faults` fixture (support/browser.ts), which removes the rules when the test ends and fails
 * a test whose fault was never used:
 *
 *   const lost = await faults.dropReply({ visitor: visitorAddress, method: 'POST', path: /\/close$/ });
 *   ...
 *   await lost.remove(); // the API is back
 *
 *   const calls = await faults.watch({ company: acme.slug, path: /^\/public\// });
 *   await page.goto(`/${acme.slug}`);
 *   expect(await calls.settled()).toEqual([`GET /public/${acme.slug}`, ...]);
 *
 * Calls made with `ApiClient` go straight to the API, so no rule reaches them.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import { RULES_PATH, type Fault, type NewRule, type RuleState } from '../setup/fault-proxy.ts';
import { PROXY_URL } from '../setup/settings.ts';

/**
 * Which calls a rule is about. The cached public reads (a Job, a Company's Jobs, its branding) carry
 * no visitor: use `company` for those. `path` is matched after `/api` and without the query.
 */
export type Calls = ({ visitor: string; company?: string } | { company: string; visitor?: string }) & { method?: string; path?: RegExp };

const QUIET_MS = 1_000;

export class Rule {
  private removed?: RuleState;
  private readonly address: string;
  /** For messages: `refuse GET /jobs$/ of visitor 10.0.0.1`. */
  readonly description: string;

  constructor(address: string, description: string) {
    this.address = address;
    this.description = description;
  }

  /** The calls that matched so far, in order: `['GET /companies/acme/overview']`. */
  async requests(): Promise<string[]> {
    return (await this.state()).requests;
  }

  /**
   * The calls that matched, once all have their answer and no new one came for a second. For an exact
   * count: nothing else can show that a call too many isn't still coming.
   */
  async settled(): Promise<string[]> {
    let last = await this.state();
    for (let quietSince = Date.now(); Date.now() - quietSince < QUIET_MS; ) {
      await sleep(50);
      const now = await this.state();
      if (now.running > 0 || now.requests.length !== last.requests.length) quietSince = Date.now();
      last = now;
    }
    return last.requests;
  }

  /** From now on these calls pass through again. */
  async remove(): Promise<void> {
    this.removed ??= await this.ask('DELETE');
  }

  private async state(): Promise<RuleState> {
    return this.removed ?? this.ask('GET');
  }

  private async ask(method: string): Promise<RuleState> {
    const response = await fetch(this.address, { method });
    if (!response.ok) throw new Error(`The fault proxy answered ${response.status}: ${await response.text()}`);
    return response.json() as Promise<RuleState>;
  }
}

export class Faults {
  private readonly rulesUrl: string;
  private readonly rules: { rule: Rule; mustBeUsed: boolean }[] = [];

  constructor(proxyUrl = PROXY_URL) {
    this.rulesUrl = `${proxyUrl}${RULES_PATH}`;
  }

  /** The connection ends and the API never sees the call. */
  refuse = (calls: Calls) => this.add(calls, 'refuse', { kind: 'refuse' });

  /** The call reaches the API this much later. */
  delay = (calls: Calls, ms: number) => this.add(calls, `delay by ${ms} ms`, { kind: 'delay', ms });

  /** The web app gets this status, and the API never sees the call. */
  answer = (calls: Calls, status: number) => this.add(calls, `answer ${status} to`, { kind: 'answer', status });

  /** The API does the work, and its reply is lost. */
  dropReply = (calls: Calls) => this.add(calls, 'drop the reply to', { kind: 'drop-reply' });

  /** Only lists the calls, from now on. */
  watch = (calls: Calls) => this.add(calls, 'watch');

  /** For the fixture. Throws when a fault was never used: its test proved nothing. */
  async removeAll(): Promise<void> {
    const rules = this.rules.splice(0);
    await Promise.all(rules.map(({ rule }) => rule.remove()));
    for (const { rule, mustBeUsed } of rules) {
      if (mustBeUsed && (await rule.requests()).length === 0) throw new Error(`No call matched this rule: ${rule.description}`);
    }
  }

  private async add({ visitor, company, method, path }: Calls, what: string, fault?: Fault): Promise<Rule> {
    const response = await fetch(this.rulesUrl, {
      method: 'POST',
      body: JSON.stringify({ visitor, company, method, path: path?.source, fault } satisfies NewRule),
    });
    const answer = (await response.json()) as { id: string; message?: string };
    if (!response.ok) throw new Error(answer.message);
    const whose = [visitor && `visitor ${visitor}`, company && `Company ${company}`].filter(Boolean).join(' and ');
    const rule = new Rule(`${this.rulesUrl}/${answer.id}`, `${what} ${method ?? 'any call'} ${path ?? ''} of ${whose}`.replace(/ +/g, ' '));
    this.rules.push({ rule, mustBeUsed: fault !== undefined });
    return rule;
  }
}
