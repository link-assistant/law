import { describe, it, expect } from 'test-anywhere';
import { readFileSync } from 'node:fs';
import {
  LawGraph,
  literal,
  valueOf,
  walkRelations,
  graphToLino,
  graphFromLino,
} from '../src/law/graph.js';
import {
  lawDocument,
  documentView,
  documentUnits,
  validateDocument,
  unitNode,
} from '../src/law/model.js';
import {
  mergeDocuments,
  selectEdition,
  translationCheck,
  kernelEquivalent,
  kernelProve,
} from '../src/law/editions.js';
import { ONTOLOGY, vocabulary } from '../src/law/vocabulary.js';
import { compileProfile } from '../src/law/convert/profiles.js';
import { fromLino } from '../src/law/lino.js';
import { toDocument } from '../src/law/pipeline.js';
import { renderDocumentPages } from '../src/law/render.js';

const metadata = {
  id: 'eu/test/en',
  law: 'eu/test',
  language: 'en',
  jurisdiction: 'EU',
  source: 's',
  title: 'Test law',
  sourceUrl: 'https://publisher.test/law',
  sha256: 'source-bytes',
  legal: {
    status: 'public-domain',
    mirror: 'allowed',
    basis: 'Publisher permission',
    basisUrl: 'https://publisher.test/permission',
  },
};
const make = (units, extra = {}) =>
  lawDocument({ ...metadata, units, ...extra });
const article = (id, extra = {}) => ({
  id,
  kind: 'article',
  num: `Article ${id}`,
  text: `Text ${id}`,
  ...extra,
});

describe('duplet law graph regression', () => {
  it('accepts forward, multiple and cyclic parents, several kinds and arbitrary relations', () => {
    const document = make([
      article('a', {
        parents: ['b', 'c'],
        kinds: ['article', 'definition', 'transitional-rule'],
        references: [{ relation: 'amends', target: 'eu/gdpr/article-17' }],
      }),
      article('b', { parent: 'a' }),
      article('c', { parent: 'c' }),
    ]);
    expect(validateDocument(document)).toEqual([]);
    expect(document.ontology).toBe(ONTOLOGY);
    expect(document.model).toBe(undefined);
    expect(document.units).toBe(undefined);
    const [a, b, c] = documentUnits(document);
    expect(a.parents).toEqual([b.node, c.node]);
    expect(a.kinds).toEqual(['article', 'definition', 'transitional-rule']);
    expect(
      a.references.some(
        (ref) =>
          ref.relation === 'amends' && ref.target === 'eu/gdpr/article-17'
      )
    ).toBe(true);
    expect(
      walkRelations(new LawGraph(document.links), a.node).nodes.length
    ).toBe(3);
    expect(
      documentUnits({ ...document, links: [...document.links].reverse() })
    ).toEqual(documentUnits(document));
    expect(renderDocumentPages(document)[0].content).toContain(
      'amends: eu/gdpr/article-17'
    );
  });

  it('bounds finite traversal and reports truncation', () => {
    const graph = new LawGraph();
    graph.relate('a', 'parent', 'b');
    graph.relate('b', 'parent', 'a');
    expect(walkRelations(graph, 'a', 'parent', 1)).toEqual({
      nodes: ['a'],
      truncated: true,
    });
    expect(() => walkRelations(graph, 'a', 'parent', Infinity)).toThrow(
      /limit/u
    );
    expect(walkRelations(graph, 'a')).toEqual({
      nodes: ['a', 'b'],
      truncated: false,
    });
  });

  it('keeps printed numbers and link insertion order out of structural identity', () => {
    const first = make([
      article('article-iv', { num: 'Article IV' }),
      article('article-4', { num: 'Article 4' }),
    ]);
    const translated = make(
      [article('第四条', { num: '第四条' }), article('条四', { num: '条四' })],
      { language: 'zh', id: 'eu/test/zh' }
    );
    expect(documentUnits(first).map((item) => item.node)).toEqual(
      documentUnits(translated).map((item) => item.node)
    );
    expect(documentUnits(first)[0].node).toBe(
      unitNode('eu/test', 'article', '1')
    );
    const explicit = make([
      article('b', { position: 'second' }),
      article('a', { position: 'first' }),
    ]);
    const reordered = make([
      article('a', { position: 'first' }),
      article('b', { position: 'second' }),
    ]);
    expect(new Set(documentUnits(explicit).map((item) => item.node))).toEqual(
      new Set(documentUnits(reordered).map((item) => item.node))
    );
  });

  it('round-trips real duplets including multiline prose and cycles through Links Notation', () => {
    const graph = new LawGraph();
    graph.node('self');
    graph.relate('self', 'parent', 'self');
    const text = `Quoted ' and " and \` and (words)\nSecond line`;
    graph.relate('self', 'label-en', literal(text));
    const back = graphFromLino(graphToLino(graph));
    expect(back.toJSON()).toEqual(graph.toJSON());
    expect(valueOf(back.objects('self', 'label-en')[0])).toBe(text);
    expect(() => graphFromLino('bad: a b c')).toThrow(/duplets/u);
    expect(
      () =>
        new LawGraph([
          { id: 'x', source: 'a', target: 'b' },
          { id: 'x', source: 'a', target: 'c' },
        ])
    ).toThrow(/Conflicting/u);
  });
});

describe('language-neutral editions', () => {
  it('merges English, French and Chinese labels with independent provenance', () => {
    const english = make([article('a'), article('b', { parent: 'a' })]);
    const editions = [
      english,
      ...['fr', 'zh'].map((language) =>
        make(
          [
            article('one', { heading: `${language} heading` }),
            article('two', { parent: 'one', text: `${language} text` }),
          ],
          {
            id: `eu/test/${language}`,
            language,
            title: `${language} title`,
            sha256: `${language}-bytes`,
          }
        )
      ),
    ];
    const merged = mergeDocuments(editions);
    expect(Object.keys(merged.editions)).toEqual(['en', 'fr', 'zh']);
    for (const edition of editions) {
      expect(translationCheck(english, edition).lossless).toBe(true);
    }
    expect(documentView(merged, 'fr').title).toBe('fr title');
    expect(documentView(merged, 'zh').sha256).toBe('zh-bytes');
    expect(documentUnits(merged, 'zh')[1].text).toBe('zh text');
    expect(new LawGraph(merged.links).objects(merged.law, 'ontology')).toEqual([
      ONTOLOGY,
    ]);
    expect(() =>
      mergeDocuments([english, make([article('a')], { sha256: 'conflict' })])
    ).toThrow(/Conflicting/u);
  });

  it('rejects translations with missing structural links', () => {
    const a = make([article('a'), article('b', { parent: 'a' })]);
    const b = make([article('a'), article('b')], {
      id: 'eu/test/fr',
      language: 'fr',
    });
    expect(translationCheck(a, b).lossless).toBe(false);
    expect(translationCheck(a, b).missing.length).toBe(1);
  });

  it('checks semantic links and order, and isolates edition-specific topology', () => {
    const english = make([
      article('a'),
      article('b', {
        parent: 'a',
        references: [{ relation: 'amends', target: 'eu/other/article-17' }],
      }),
    ]);
    const french = make([article('a'), article('b')], {
      id: 'eu/test/fr',
      language: 'fr',
    });
    const merged = mergeDocuments([english, french]);
    expect(documentUnits(merged, 'en')[1].parents.length).toBe(1);
    expect(documentUnits(merged, 'fr')[1].parents).toEqual([]);
    expect(translationCheck(english, french).missing.length).toBe(2);
    const recovered = selectEdition(merged, 'fr');
    expect(Object.keys(recovered.editions)).toEqual(['fr']);
    expect(documentUnits(recovered)[1].references).toEqual([]);
    const updated = make([article('a'), article('b')], { sha256: 'new' });
    expect(validateDocument(mergeDocuments([updated, recovered]))).toEqual([]);
    const reversed = make([
      article('b', { position: '2' }),
      article('a', { position: '1' }),
    ]);
    expect(translationCheck(updated, reversed).lossless).toBe(false);
  });

  it('reads model-1 mirrors without changing their anchors or provenance', () => {
    const view = documentView({
      ...metadata,
      model: 1,
      units: [article('article-17')],
    });
    expect(view.law).toBe('eu/test');
    expect(view.units[0].id).toBe('article-17');
    expect(view.sha256).toBe(metadata.sha256);
    expect(view.legal).toEqual(metadata.legal);
  });
});

describe('publisher references and data profiles', () => {
  it('retains explicit forward, cross-law and amendment links from HTML', () => {
    const document = toDocument(
      {
        ...metadata,
        key: 'eu/test/en',
        id: 'eu/test',
        format: 'html',
        profile: 'ge',
        pages: [metadata.sourceUrl],
      },
      {
        pages: [
          '<p id="one">Article 1. First</p><p>See <a href="#two">Article 2</a> and <a data-law-relation="amends" href="https://publisher.test/other#17">another act</a>.</p><p id="two">Article 2. Second</p><p>See <a href="https://publisher.test/law#one">Article 1</a> and <a href="other.html#5">a related law</a>.</p>',
        ],
      }
    );
    const [a, b] = documentUnits(document);
    expect(
      a.references.some(
        (ref) => ref.relation === 'refers-to' && ref.target === b.node
      )
    ).toBe(true);
    expect(
      b.references.some(
        (ref) => ref.relation === 'refers-to' && ref.target === a.node
      )
    ).toBe(true);
    expect(
      a.references.some(
        (ref) =>
          ref.relation === 'amends' &&
          ref.target === 'https://publisher.test/other#17'
      )
    ).toBe(true);
    expect(
      b.references.some(
        (ref) => ref.target === 'https://publisher.test/other.html#5'
      )
    ).toBe(true);
    const pages = renderDocumentPages(document, { shardBytes: 1 });
    expect(pages.find((page) => page.path === '1.html').content).toContain(
      'href="2.html#article-2"'
    );
  });

  it('aligns localized chapter kinds before comparing translation topology', () => {
    const headings = {
      en: 'CHAPTER I',
      nl: 'HOOFDSTUK I',
      mt: 'KAPITOLU I',
      ro: 'CAPITOLUL I',
    };
    const editions = Object.entries(headings).map(([language, heading]) =>
      toDocument(
        {
          ...metadata,
          id: 'eu/test',
          key: `eu/test/${language}`,
          language,
          format: 'html',
          profile: 'eu-oj',
        },
        {
          pages: [
            `<p class="oj-ti-section-1">${heading}</p><p class="oj-ti-art">1</p><p>Text</p>`,
          ],
        }
      )
    );
    for (const edition of editions) {
      expect(documentUnits(edition)[0].node).toBe(
        unitNode('eu/test', 'chapter', '1')
      );
      expect(translationCheck(editions[0], edition).lossless).toBe(true);
    }
  });

  it('loads the published vocabularies and compiles custom profiles as data', () => {
    const data = fromLino(readFileSync('data/vocabulary.lino', 'utf8'), {
      listKeys: [
        'jurisdictions',
        'formats',
        'convertible',
        'listKeys',
        'kinds',
      ],
    });
    expect(vocabulary).toEqual(data);
    const profile = compileProfile({
      rules: {
        heading: {
          kind: 'article',
          pattern: { expression: '^Provision (?<num>\\d+)$', flags: 'u' },
          leaf: true,
        },
      },
    });
    expect(profile.rules[0].pattern.test('Provision 5')).toBe(true);
    expect(() => compileProfile({ parse: 'unknown' })).toThrow(
      /Unknown profile operation/u
    );
  });

  it('uses the upstream kernel JSON contract with finite proof bounds', () => {
    const calls = [];
    const kernel = {
      run: (request) => {
        calls.push(request);
        return { ok: true };
      },
    };
    const document = make([article('a', { parent: 'a' })]);
    kernelEquivalent(kernel, document, 'eu/test', 'eu/test');
    kernelProve(kernel, document, 'a: a a', { steps: 20 });
    expect(calls[0].command).toBe('equivalent');
    expect(typeof calls[0].a).toBe('string');
    expect(calls[1].max_facts).toBe(20);
    expect(() =>
      kernelProve(kernel, document, '', { steps: Infinity })
    ).toThrow(/budget/u);
  });
});
