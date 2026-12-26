/**
 * Stands between the web app and the API. Passes everything through until a test adds a rule. Tests
 * do that with support/faults.ts; they run in other processes, so rules come and go over HTTP.
 */
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer, request as send, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { pipeline } from 'node:stream';
import { json } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';

/** `POST` adds a rule and answers with its id. `GET` and `DELETE` with that id answer with a `RuleState`. */
export const RULES_PATH = '/__rules';

export type Fault = { kind: 'refuse' } | { kind: 'delay'; ms: number } | { kind: 'answer'; status: number } | { kind: 'drop-reply' };

export interface NewRule {
  /** The address in `x-client-ip`. The cached public reads have none, so those need `company`. */
  visitor?: string;
  /** The Company's slug in the path, whoever calls. */
  company?: string;
  method?: string;
  /** Source of a regular expression for the path after `/api`, without the query. */
  path?: string;
  /** Without one the rule only keeps the list of calls. */
  fault?: Fault;
}

export interface RuleState {
  /** Every call that matched, in order: `GET /companies/acme/overview`. */
  requests: string[];
  /** How many of them have no answer yet. */
  running: number;
}

type Rule = NewRule & RuleState;

/** `connection` and `keep-alive` are about one connection, and here there are two. */
const isAboutConnection = (header: string) => /^(connection|keep-alive)$/i.test(header);

/** The names and values in turn, as they came, so that two cookies stay two headers. */
function answerHeaders(answer: IncomingMessage): string[] {
  const { rawHeaders } = answer;
  return rawHeaders.filter((_, i) => !isAboutConnection(rawHeaders[i - (i % 2)]!));
}

export async function startFaultProxy(port: number, apiUrl: string): Promise<Server> {
  const rules = new Map<string, Rule>();

  function rulesFor(request: IncomingMessage, path: string): Rule[] {
    const company = /^\/(?:public|companies)\/([^/]+)/.exec(path)?.[1];
    return [...rules.values()].filter(
      (rule) =>
        (rule.visitor === undefined || rule.visitor === request.headers['x-client-ip']) &&
        (rule.company === undefined || rule.company === company) &&
        (rule.method === undefined || rule.method === request.method) &&
        (rule.path === undefined || new RegExp(rule.path).test(path)),
    );
  }

  function passOn(request: IncomingMessage, response: ServerResponse, dropReply = false): void {
    const target = new URL(request.url!, apiUrl);
    const headers = Object.fromEntries(Object.entries(request.headers).filter(([name]) => !isAboutConnection(name)));
    // A connection of its own for every call: a reused one can be closed by the API just as the call goes out.
    const call = send(target, { method: request.method, headers: { ...headers, host: target.host }, agent: false }, (answer) => {
      if (dropReply) {
        answer.resume().on('close', () => request.socket.destroy());
        return;
      }
      response.writeHead(answer.statusCode!, answerHeaders(answer));
      pipeline(answer, response, () => {});
    });
    call.on('error', () => request.socket.destroy());
    response.on('close', () => call.destroy());
    request.pipe(call);
  }

  async function handleCall(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const path = new URL(request.url!, apiUrl).pathname.replace(/^\/api(?=\/)/, '');
    const matching = rulesFor(request, path);
    for (const rule of matching) {
      rule.requests.push(`${request.method} ${path}`);
      rule.running++;
      response.on('close', () => rule.running--);
    }
    // The oldest rule with a fault wins.
    const fault = matching.find((rule) => rule.fault)?.fault;
    if (fault?.kind === 'refuse') return void request.socket.destroy();
    if (fault?.kind === 'answer') {
      const body = JSON.stringify({ statusCode: fault.status, message: 'Made up by the fault proxy' });
      return void response.writeHead(fault.status, { 'content-type': 'application/json' }).end(body);
    }
    if (fault?.kind === 'delay') await sleep(fault.ms);
    if (!request.socket.destroyed) passOn(request, response, fault?.kind === 'drop-reply');
  }

  async function handleRules(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const answer = (status: number, body: object) =>
      void response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (request.method === 'POST') {
      const rule = (await json(request)) as NewRule;
      if (!rule.visitor && !rule.company) return answer(400, { message: 'A rule needs a visitor or a company: without one it reaches every test.' });
      const id = randomUUID();
      rules.set(id, { ...rule, requests: [], running: 0 });
      return answer(201, { id });
    }
    const id = request.url!.slice(RULES_PATH.length + 1);
    const rule = rules.get(id);
    if (!rule) return answer(404, { message: `There is no rule "${id}".` });
    if (request.method === 'DELETE') rules.delete(id);
    answer(200, { requests: rule.requests, running: rule.running } satisfies RuleState);
  }

  const server = createServer((request, response) => {
    const handle = request.url!.startsWith(RULES_PATH) ? handleRules : handleCall;
    handle(request, response).catch((error: unknown) => {
      console.error(`${request.method} ${request.url}`, error);
      request.socket.destroy();
    });
  });
  server.listen(port);
  await once(server, 'listening');
  return server;
}
