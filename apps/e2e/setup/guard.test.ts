import { describe, expect, it } from 'vitest';
import { assertE2eName, assertLocalhost } from './guard.ts';

describe('the setup only touches E2E data on this computer', () => {
  it.each(['farraza_e2e', 'farraza_e2e_queue', 'farraza-e2e-bucket'])('accepts %s', (name) => {
    expect(() => assertE2eName(name)).not.toThrow();
  });

  it.each(['hiring', 'farraza-dev-bucket', 'postgres', 'my_farraza_e2e', 'farraza_e2eish', 'farraza_e2e"; DROP DATABASE hiring; --', ''])(
    'refuses the name "%s"',
    (name) => {
      expect(() => assertE2eName(name)).toThrow(/not an E2E name/);
    },
  );

  it.each(['http://localhost:9000', 'postgres://hiring:hiring@localhost:5432/farraza_e2e', 'smtp://localhost:1025'])('accepts %s', (url) => {
    expect(() => assertLocalhost(url)).not.toThrow();
  });

  it.each(['https://farraza.app', 'postgres://u:p@ep-x.neon.tech/farraza_e2e', 'http://localhost.example.com', 'http://localhost@example.com', 'localhost:5432'])(
    'refuses the address %s',
    (url) => {
      expect(() => assertLocalhost(url)).toThrow(/only runs against localhost/);
    },
  );
});
