import { once } from 'node:events';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { buffer } from 'node:stream/consumers';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startFaultProxy } from '../setup/fault-proxy.ts';
import { Faults } from './faults.ts';

/** Stands in for the API: keeps every call it gets and answers with what `answer` returns. */
let api: Server;
let proxy: Server;
let proxyUrl: string;
let received: { call: string; headers: IncomingMessage['headers']; body: Buffer }[];

const urlOf = (server: Server) => `http://localhost:${(server.address() as AddressInfo).port}`;

beforeAll(async () => {
  api = createServer(async (request, response) => {
    received.push({ call: `${request.method} ${request.url}`, headers: request.headers, body: await buffer(request) });
    response.writeHead(201, [
      ['content-type', 'application/json'],
      ['set-cookie', '__Host-sid=one; Path=/; Secure'],
      ['set-cookie', 'other=two'],
    ].flat());
    response.end(JSON.stringify({ done: request.url }));
  });
  api.listen(0);
  await once(api, 'listening');
  proxy = await startFaultProxy(0, urlOf(api));
  proxyUrl = urlOf(proxy);
});
beforeEach(() => void (received = []));
afterAll(() => {
  proxy.close();
  api.close();
});

describe('with no rules', () => {
  it('passes the call to the API and its answer back unchanged', async () => {
    const image = Buffer.from([0x89, 0x50, 0x00, 0xff]);
    const response = await fetch(`${proxyUrl}/api/companies/acme/logo?size=2`, {
      method: 'POST',
      headers: { cookie: '__Host-sid=abc', 'x-client-ip': '10.0.0.1', 'content-type': 'image/png' },
      body: image,
    });

    expect(response.status).toBe(201);
    expect(response.headers.getSetCookie()).toEqual(['__Host-sid=one; Path=/; Secure', 'other=two']);
    expect(await response.json()).toEqual({ done: '/api/companies/acme/logo?size=2' });

    expect(received).toHaveLength(1);
    expect(received[0]!.call).toBe('POST /api/companies/acme/logo?size=2');
    expect(received[0]!.headers).toMatchObject({ cookie: '__Host-sid=abc', 'x-client-ip': '10.0.0.1', 'content-type': 'image/png' });
    expect(received[0]!.body).toEqual(image);
  });
});

describe('a rule', () => {
  let faults: Faults;
  beforeEach(() => void (faults = new Faults(proxyUrl)));
  afterEach(() => faults.removeAll().catch(() => {}));

  /** A call as the web app sends it for this visitor. */
  const call = (method: string, path: string, visitor?: string) =>
    fetch(`${proxyUrl}/api${path}`, { method, headers: visitor ? { 'x-client-ip': visitor } : {} });
  const calls = () => received.map((one) => one.call);

  it('"refuse" ends the call before the API sees it', async () => {
    const rule = await faults.refuse({ visitor: '10.0.0.1' });
    await expect(call('POST', '/companies', '10.0.0.1')).rejects.toThrow('fetch failed');
    expect(calls()).toEqual([]);
    expect(await rule.requests()).toEqual(['POST /companies']);
  });

  it('"answer" gives a status of its own, without the API', async () => {
    await faults.answer({ visitor: '10.0.0.1' }, 502);
    expect((await call('GET', '/companies', '10.0.0.1')).status).toBe(502);
    expect(calls()).toEqual([]);
  });

  it('"delay" holds the call back, then passes it on', async () => {
    await faults.delay({ visitor: '10.0.0.1' }, 300);
    const answer = call('GET', '/companies', '10.0.0.1');
    await call('GET', '/companies', '10.0.0.2');
    expect(received.map(({ headers }) => headers['x-client-ip'])).toEqual(['10.0.0.2']);
    expect((await answer).status).toBe(201);
    expect(received.map(({ headers }) => headers['x-client-ip'])).toEqual(['10.0.0.2', '10.0.0.1']);
  });

  it('"drop the reply" lets the API do the work once, and nobody else notices', async () => {
    const rule = await faults.dropReply({ visitor: '10.0.0.1' });
    // Both visitors share the web app's connections to the proxy, as here.
    for (let round = 1; round <= 20; round++) {
      const [lost, ...others] = await Promise.allSettled([
        call('POST', '/companies', '10.0.0.1'),
        ...Array.from({ length: 5 }, () => call('POST', '/companies', '10.0.0.2').then((response) => response.json())),
      ]);
      expect(lost).toMatchObject({ status: 'rejected' });
      expect(others.map(({ status }) => status)).toEqual(Array(5).fill('fulfilled'));
    }
    expect(received.filter(({ headers }) => headers['x-client-ip'] === '10.0.0.1')).toHaveLength(20);
    expect(received).toHaveLength(120);
    expect(await rule.requests()).toHaveLength(20);
  });

  it('for a Company matches its public and its Members\' calls, and no other Company\'s', async () => {
    const rule = await faults.answer({ company: 'acme' }, 500);
    expect((await call('GET', '/public/acme/branding')).status).toBe(500);
    expect((await call('GET', '/companies/acme/jobs', '10.0.0.1')).status).toBe(500);
    expect((await call('GET', '/public/acme-2/branding')).status).toBe(201);
    expect((await call('GET', '/companies', '10.0.0.1')).status).toBe(201);
    expect(await rule.requests()).toEqual(['GET /public/acme/branding', 'GET /companies/acme/jobs']);
  });

  it('can be about one method and path', async () => {
    const rule = await faults.answer({ visitor: '10.0.0.1', method: 'PATCH', path: /\/jobs\/[^/]+$/ }, 500);
    expect((await call('GET', '/companies/acme/jobs/engineer', '10.0.0.1')).status).toBe(201);
    expect((await call('PATCH', '/companies/acme', '10.0.0.1')).status).toBe(201);
    expect((await call('PATCH', '/companies/acme/jobs/engineer?a=b', '10.0.0.1')).status).toBe(500);
    expect(await rule.requests()).toEqual(['PATCH /companies/acme/jobs/engineer']);
  });

  it('stops when it is removed, and still knows its requests', async () => {
    const rule = await faults.refuse({ visitor: '10.0.0.1' });
    await expect(call('GET', '/companies', '10.0.0.1')).rejects.toThrow();
    await rule.remove();
    expect((await call('GET', '/companies', '10.0.0.1')).status).toBe(201);
    expect(await rule.requests()).toEqual(['GET /companies']);
  });

  it('is refused without a visitor or a Company, because it would reach every test', async () => {
    await expect(faults.refuse({ visitor: undefined! })).rejects.toThrow('needs a visitor or a company');
    expect((await call('GET', '/companies', '10.0.0.1')).status).toBe(201);
  });

  it('that was never used fails the test that made it', async () => {
    const used = await faults.refuse({ visitor: '10.0.0.1' });
    await faults.answer({ visitor: '10.0.0.1', method: 'PUT', path: /typo/ }, 500);
    await expect(call('GET', '/companies', '10.0.0.1')).rejects.toThrow();
    await expect(faults.removeAll()).rejects.toThrow('No call matched this rule: answer 500 to PUT /typo/ of visitor 10.0.0.1');
    expect(await used.requests()).toHaveLength(1);
    expect((await call('GET', '/companies', '10.0.0.1')).status).toBe(201);
  });
});

describe('watching', () => {
  it('lists the calls from now on, leaves them alone, and may see none', async () => {
    const faults = new Faults(proxyUrl);
    await fetch(`${proxyUrl}/api/before`, { headers: { 'x-client-ip': '10.0.0.1' } });
    const watch = await faults.watch({ visitor: '10.0.0.1' });
    const nothing = await faults.watch({ company: 'acme' });
    const refused = await faults.refuse({ visitor: '10.0.0.1', path: /second/ });

    expect((await fetch(`${proxyUrl}/api/first`, { headers: { 'x-client-ip': '10.0.0.1' } })).status).toBe(201);
    await expect(fetch(`${proxyUrl}/api/second`, { headers: { 'x-client-ip': '10.0.0.1' } })).rejects.toThrow();

    expect(await watch.requests()).toEqual(['GET /first', 'GET /second']);
    expect(await refused.requests()).toEqual(['GET /second']);
    expect(await nothing.settled()).toEqual([]);
    await faults.removeAll();
  });

  it('"settled" waits for a call that is still running and for the ones after it', async () => {
    const faults = new Faults(proxyUrl);
    const watch = await faults.watch({ visitor: '10.0.0.1' });
    await faults.delay({ visitor: '10.0.0.1', path: /slow/ }, 1_300);
    const headers = { 'x-client-ip': '10.0.0.1' };
    const page = fetch(`${proxyUrl}/api/slow`, { headers }).then(() => fetch(`${proxyUrl}/api/after`, { headers }));
    await expect.poll(() => watch.requests()).toHaveLength(1);
    expect(await watch.settled()).toEqual(['GET /slow', 'GET /after']);
    await page;
    await faults.removeAll();
  });
});
