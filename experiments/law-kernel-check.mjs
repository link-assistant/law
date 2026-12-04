// Run against an already downloaded upstream package; never builds Rust or fetches executables.
// node experiments/law-kernel-check.mjs /path/to/package/kernel.mjs
import { pathToFileURL } from 'node:url';
import { lawDocument } from '../src/law/model.js';
import {
  kernelEquivalent,
  kernelBisimilar,
  kernelProve,
  kernelRender,
} from '../src/law/editions.js';
import { graphToLino, LawGraph } from '../src/law/graph.js';
const { loadKernel } = await import(pathToFileURL(process.argv[2]));
const kernel = await loadKernel();
const document = lawDocument({
  id: 'eu/test/en',
  language: 'en',
  title: 'Circular law',
  units: [
    { id: 'a', kind: 'article', parent: 'b' },
    { id: 'b', kind: 'article', parent: 'a' },
  ],
});
const graph = new LawGraph(document.links);
const parent = graph.facts('eu/test/units/1/article', 'parent')[0];
const goal = graphToLino(new LawGraph([graph.links.get(parent.id)]));
const equivalent = kernelEquivalent(kernel, document, 'eu/test', 'eu/test');
const bisimilar = kernelBisimilar(kernel, document, {
  ...document,
  links: [...document.links].reverse(),
});
const names = new Set(
  document.links.flatMap(({ id, source, target }) => [id, source, target])
);
const lexicon = graphToLino(
  new LawGraph(
    [...names].map((name) => ({
      id: `fr.${name}`,
      source: `fr/${name}`,
      target: name,
    }))
  )
);
const rendered = kernelRender(kernel, document, lexicon, 'fr');
const proof = kernelProve(kernel, document, goal);
console.log(
  JSON.stringify(
    {
      version: kernel.run({ command: 'version' }),
      equivalent,
      bisimilar,
      rendered: {
        ok: rendered.ok,
        lossless: rendered.lossless,
        complete: rendered.complete,
        renamed: rendered.renamed,
        structural_hash: rendered.structural_hash,
      },
      proof,
    },
    null,
    2
  )
);
if (
  equivalent.verdict !== 'proven' ||
  proof.verdict !== 'proven' ||
  !bisimilar.bisimilar ||
  !rendered.lossless ||
  !rendered.complete
) {
  process.exitCode = 1;
}
