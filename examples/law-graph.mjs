// Offline, synthetic legislation demonstrating multiple parents and translations.
// node examples/law-graph.mjs /tmp/law-graph-site
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { lawDocument, documentUnits, documentView } from '../src/law/model.js';
import { mergeDocuments, translationCheck } from '../src/law/editions.js';
import { renderDocumentPages } from '../src/law/render.js';
import { renderViewerPage, renderCatalogPage } from '../src/law/site.js';

const output = process.argv[2] ?? '/tmp/law-graph-site';
const labels = {
  en: [
    'Duplet law example (synthetic)',
    'Definitions',
    'Application',
    'Amendment',
    'This provision defines a term used by Article 7.',
    'Article 5 applies here; both provisions reference each other.',
    'This provision is an amendment, a definition and a transitional rule.',
  ],
  fr: [
    'Exemple de loi (fictive)',
    'Définitions',
    'Application',
    'Modification',
    'Cette disposition définit un terme utilisé par l’article 7.',
    'L’article 5 s’applique ici ; les dispositions se réfèrent mutuellement.',
    'Cette disposition est une modification, une définition et une règle transitoire.',
  ],
  zh: [
    '法律图谱示例（虚构）',
    '定义',
    '适用',
    '修正',
    '本条定义第七条使用的术语。',
    '第五条适用于此；两条互相引用。',
    '本条既是修正、定义，也是过渡规则。',
  ],
};
const documents = Object.entries(labels).map(([language, words]) =>
  lawDocument({
    id: `demo/act/${language}`,
    language,
    title: words[0],
    jurisdiction: 'EU',
    source: 'synthetic-example',
    sourceUrl: 'https://example.org/synthetic-law',
    retrievedAt: '2026-12-04T00:00:00Z',
    legal: {
      status: 'public-domain',
      mirror: 'allowed',
      basis: 'Synthetic demonstration text, not legislation',
      attribution: 'Law graph example',
    },
    units: [
      {
        id: 'article-5',
        kind: 'article',
        num: 'Article 5',
        heading: words[1],
        text: words[4],
        parent: 'article-7',
        references: [{ target: 'article-7' }],
      },
      {
        id: 'article-7',
        kind: 'article',
        num: 'Article 7',
        heading: words[2],
        text: words[5],
        parent: 'article-5',
        references: [{ relation: 'applies-to', target: 'article-5' }],
      },
      {
        id: 'amendment-x',
        kind: 'amendment',
        kinds: ['amendment', 'definition', 'transitional-rule'],
        num: 'Amendment X',
        heading: words[3],
        text: words[6],
        parents: ['article-5', 'article-7'],
        references: [{ relation: 'amends', target: 'eu/gdpr/article-17' }],
      },
    ],
  })
);
const merged = mergeDocuments(documents);
await mkdir(join(output, 'assets'), { recursive: true });
await mkdir(join(output, 'data'), { recursive: true });
await mkdir(join(output, 'laws/demo'), { recursive: true });
await writeFile(
  join(output, 'laws/demo/act.json.gz'),
  gzipSync(JSON.stringify(merged))
);
const entries = [];
for (const document of documents) {
  const view = documentView(document);
  const directory = join(output, 'laws', document.id);
  await mkdir(directory, { recursive: true });
  for (const page of renderDocumentPages(document, {
    root: '../../../../',
    json: '../../act.json.gz',
  })) {
    await writeFile(join(directory, page.path), page.content);
  }
  entries.push({
    key: document.id,
    id: document.law,
    language: document.language,
    title: view.title,
    jurisdiction: 'EU',
    status: 'ok',
    mode: 'mirror',
    html: `laws/${document.id}/`,
    json: 'laws/demo/act.json.gz',
  });
}
const generatedAt = '2026-12-04T00:00:00Z';
await writeFile(
  join(output, 'catalog.json'),
  JSON.stringify({ generatedAt, entries })
);
await writeFile(
  join(output, 'index.html'),
  renderCatalogPage(entries, { generatedAt })
);
await writeFile(join(output, 'view.html'), renderViewerPage());
for (const name of ['vocabulary.lino', 'profiles.lino']) {
  await copyFile(`data/${name}`, join(output, 'data', name));
}
await copyFile('src/web/law.css', join(output, 'assets/law.css'));
await build({
  entryPoints: ['src/web/viewer.js'],
  outfile: join(output, 'assets/viewer.js'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
});
console.log(
  JSON.stringify({
    output,
    units: documentUnits(merged).length,
    languages: Object.keys(merged.editions),
    translation: translationCheck(documents[0], documents[2]),
  })
);
