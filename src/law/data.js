/** Load the same .lino data from disk in JS runtimes and from the site in browsers. */
export async function readLawData(name) {
  const base = globalThis.document
    ? new URL('data/', globalThis.document.baseURI)
    : new URL('../../data/', import.meta.url);
  const url = new URL(name, base);
  if (url.protocol === 'file:') {
    // Keep this runtime-only import out of browser bundles.
    const filesystem = 'node:fs/promises';
    return (await import(filesystem)).readFile(url, 'utf8');
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not load law data ${name}: HTTP ${response.status}`);
  }
  return response.text();
}
