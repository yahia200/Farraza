/** Everything the setup creates, empties or drops must pass both checks first. */

export function assertE2eName(name: string): void {
  if (!/^farraza[_-]e2e([_-][a-z0-9_-]+)?$/.test(name)) {
    throw new Error(`Refused: "${name}" is not an E2E name. Databases and buckets must start with farraza_e2e or farraza-e2e.`);
  }
}

export function assertLocalhost(address: string): void {
  const host = URL.canParse(address) ? new URL(address).hostname : '';
  if (host !== 'localhost') {
    throw new Error(`Refused: the E2E suite only runs against localhost, not "${host || address}".`);
  }
}
