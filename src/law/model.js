/**
 * Canonical laws are duplet graphs with language-neutral unit identities.
 * `unit()` records are temporary converter input; `documentUnits()` derives
 * the flat, finite display view. Parent/level are never stored as invariants.
 */
import { LawGraph, literal, valueOf } from './graph.js';
import { cleanLine, cleanText, slug } from './text.js';
import { ONTOLOGY, vocabulary } from './vocabulary.js';

/** Converter staging record. */
export function unit({ id, kind, num, heading, text, parent = null, level }) {
  const value = { id, kind };
  if (num) {
    value.num = cleanLine(num);
  }
  if (heading) {
    value.heading = cleanLine(heading);
  }
  if (text) {
    value.text = cleanText(text);
  }
  return { ...value, parent, level };
}

/** Published aliases retain their collision prefixes; source positions define identity. */
export function finalizeUnits(units) {
  const hasChildren = new Set(units.map((item) => item.parent));
  const lastIndex = new Map(units.map((item, index) => [item.id, index]));
  const kept = units.filter(
    (item, index) =>
      lastIndex.get(item.id) === index || item.text || hasChildren.has(item.id)
  );
  const seen = new Set();
  const renamed = new Map();
  const positions = new Map();
  return kept.map((item) => {
    const ordinal = (positions.get(item.kind) ?? 0) + 1;
    const position = item.position ?? String(ordinal);
    positions.set(item.kind, ordinal);
    const parent = renamed.get(item.parent) ?? item.parent;
    let id = item.id;
    if (seen.has(id)) {
      const base = parent ? `${parent}-${item.id}` : item.id;
      id = base;
      for (let suffix = 2; seen.has(id); suffix += 1) {
        id = `${base}-${suffix}`;
      }
      renamed.set(item.id, id);
    }
    seen.add(id);
    return { ...item, id, parent, position: String(position) };
  });
}

export function lawId(id, language) {
  return language && id.endsWith(`/${language}`)
    ? id.slice(0, -language.length - 1)
    : id;
}

export const unitNode = (law, kind, position) =>
  `${law}/units/${encodeURIComponent(position)}/${encodeURIComponent(kind)}`;

function editionFields(fields) {
  const keys = [
    'jurisdiction',
    'source',
    'language',
    'sourceUrl',
    'downloadUrl',
    'version',
    'retrievedAt',
    'sha256',
    'legal',
  ];
  return Object.fromEntries(keys.map((key) => [key, fields[key] ?? null]));
}

function targetResolver(nodes, sourceNodes, sourceUrl) {
  return (target, publisher) => {
    const url = publisher && sourceUrl ? new URL(target, sourceUrl) : null;
    const fragment = target.startsWith('#')
      ? target.slice(1)
      : url?.hash && url.href.split('#')[0] === sourceUrl.split('#')[0]
        ? url.hash.slice(1)
        : null;
    const local = fragment === null ? target : decodeURIComponent(fragment);
    const known = sourceNodes.get(local) ?? nodes.get(local);
    if (known) {
      return known;
    }
    return (
      url?.href ??
      (/^(?:#|\/)/u.test(target) && sourceUrl
        ? new URL(target, sourceUrl).href
        : target)
    );
  };
}

function addUnit(graph, item, node, { law, language, nodes, resolveTarget }) {
  graph.node(node);
  graph.relate(node, 'in-law', law);
  for (const kind of item.kinds ?? [item.kind]) {
    graph.relate(node, 'kind', kind);
  }
  const parents = item.parents ?? (item.parent ? [item.parent] : []);
  for (const parent of parents) {
    graph.relate(node, 'parent', nodes.get(parent) ?? parent);
  }
  for (const [field, relation] of [
    ['num', 'num'],
    ['heading', 'label'],
    ['text', 'text'],
  ]) {
    if (item[field]) {
      graph.relate(node, `${relation}-${language}`, literal(item[field]));
    }
  }
  for (const { relation, target, publisher } of item.references ?? []) {
    graph.relate(
      node,
      relation ?? 'refers-to',
      resolveTarget(target, publisher)
    );
  }
}

function addProvenance(graph, law, language, edition, anchors) {
  const editionNode = `${law}/editions/${language}`;
  graph.node(editionNode);
  graph.relate(editionNode, 'edition-of', law);
  for (const fact of graph
    .facts()
    .filter(
      (fact) => fact.subject === law || Object.hasOwn(anchors, fact.subject)
    )) {
    graph.relate(editionNode, 'asserts', fact.id);
  }
  for (const key of ['sourceUrl', 'sha256']) {
    if (edition[key]) {
      graph.relate(editionNode, key, literal(edition[key]));
    }
  }
  for (const [field, relation] of [
    ['status', 'legal-status'],
    ['mirror', 'mirror-policy'],
  ]) {
    if (edition.legal?.[field]) {
      graph.relate(editionNode, relation, edition.legal[field]);
    }
  }
  if (edition.legal?.basisUrl) {
    graph.relate(editionNode, 'legal-basis', edition.legal.basisUrl);
  }
}

/** Create a graph from converter units, preserving arbitrary extra relations. */
export function lawDocument(fields) {
  const { id, language = 'und', units = [] } = fields;
  const law = fields.law ?? lawId(id, language);
  const graph = new LawGraph(fields.links);
  graph.node(law);
  graph.relate(law, 'ontology', ONTOLOGY);
  graph.relate(law, `label-${language}`, literal(cleanLine(fields.title)));
  const staged = finalizeUnits(
    units.map((item) => ({
      ...item,
      kind: vocabulary.kindAliases?.[slug(item.kind)] ?? item.kind,
    }))
  );
  const nodes = new Map(
    staged.map((item) => [
      item.id,
      item.node ?? unitNode(law, item.kind, item.position),
    ])
  );
  if (new Set(nodes.values()).size !== staged.length) {
    throw new Error('Duplicate structural position');
  }
  const sourceNodes = new Map(
    staged
      .filter((item) => item.sourceAnchor)
      .map((item) => [item.sourceAnchor, nodes.get(item.id)])
  );
  const resolveTarget = targetResolver(nodes, sourceNodes, fields.sourceUrl);
  const anchors = {};
  for (const item of staged) {
    const node = nodes.get(item.id);
    addUnit(graph, item, node, { law, language, nodes, resolveTarget });
    anchors[node] = item.id;
  }
  const edition = {
    ...editionFields(fields),
    language,
    downloadUrl: fields.downloadUrl ?? fields.sourceUrl ?? null,
    order: staged.map((item) => nodes.get(item.id)),
    anchors,
  };
  addProvenance(graph, law, language, edition, anchors);
  return {
    ontology: ONTOLOGY,
    law,
    id,
    language,
    editions: { [language]: edition },
    links: graph.toJSON(),
  };
}

/** Upgrade old mirror JSON at the read boundary, keeping its URL and anchors. */
export function upgradeDocument(document) {
  if (document.ontology) {
    return document;
  }
  return lawDocument(document);
}

/** Edition scopes preserve differing publication structures inside a shared graph. */
export function graphForEdition(document, language = document.language) {
  const graph = new LawGraph(document.links);
  const selected = new Set(
    graph.objects(`${document.law}/editions/${language}`, 'asserts')
  );
  const scoped = new Set(
    graph
      .facts()
      .filter((fact) => fact.predicate === 'asserts')
      .map((fact) => fact.object)
  );
  return new LawGraph(
    document.links.filter(
      (link) => !scoped.has(link.id) || selected.has(link.id)
    )
  );
}

/** Language-specific metadata and flat display view; never a new law identity. */
export function documentView(input, language = input.language) {
  const document = upgradeDocument(input);
  const edition = document.editions[language];
  if (!edition) {
    throw new Error(`No ${language} edition of ${document.law}`);
  }
  const graph = graphForEdition(document, language);
  const title =
    valueOf(graph.objects(document.law, `label-${language}`)[0]) ??
    document.law;
  return {
    ...document,
    ...edition,
    id: `${document.law}/${language}`,
    title,
    units: documentUnits(document, language, graph),
  };
}

/** Shortest distance from any root; a rootless cycle is displayed at depth zero. */
function levelsFor(graph, order) {
  const ids = new Set(order);
  const levels = new Map();
  const children = new Map();
  const queue = [];
  for (const node of order) {
    const parents = graph
      .objects(node, 'parent')
      .filter((parent) => ids.has(parent));
    if (!parents.length) {
      levels.set(node, 0);
      queue.push(node);
    }
    for (const parent of parents) {
      const entries = children.get(parent) ?? [];
      entries.push(node);
      children.set(parent, entries);
    }
  }
  for (let index = 0; index < queue.length; index += 1) {
    for (const node of children.get(queue[index]) ?? []) {
      if (!levels.has(node)) {
        levels.set(node, levels.get(queue[index]) + 1);
        queue.push(node);
      }
    }
  }
  return levels;
}

export function documentUnits(input, language = input.language, existingGraph) {
  const document = upgradeDocument(input);
  const edition = document.editions[language];
  if (!edition) {
    throw new Error(`No ${language} edition of ${document.law}`);
  }
  const graph = existingGraph ?? graphForEdition(document, language);
  const levels = levelsFor(graph, edition.order);
  return edition.order.map((node) => {
    const kinds = graph.objects(node, 'kind');
    const label = (relation) =>
      valueOf(graph.objects(node, `${relation}-${language}`)[0]);
    return {
      id: edition.anchors[node] ?? node,
      node,
      kind: kinds.includes(decodeURIComponent(node.split('/').pop()))
        ? decodeURIComponent(node.split('/').pop())
        : (kinds[0] ?? 'unit'),
      kinds,
      num: label('num'),
      heading: label('label'),
      text: label('text'),
      parents: graph.objects(node, 'parent'),
      level: levels.get(node) ?? 0,
      references: graph
        .facts(node)
        .filter(
          (fact) =>
            !['kind', 'in-law'].includes(fact.predicate) &&
            !/^(?:label|text|num)-/u.test(fact.predicate)
        )
        .map(({ predicate, object }) => ({
          relation: predicate,
          target: object,
        })),
    };
  });
}

function validateEdition(document, language, problems) {
  const view = documentView(document, language);
  const graph = graphForEdition(document, language);
  for (const key of ['id', 'jurisdiction', 'source', 'language', 'title']) {
    if (!view[key]) {
      problems.push(`missing ${key}`);
    }
  }
  if (!/^https?:\/\//u.test(view.sourceUrl ?? '')) {
    problems.push('sourceUrl must be an absolute http(s) URL');
  }
  if (!view.units.length) {
    problems.push('document has no units');
  }
  const ids = new Set(view.order);
  if (ids.size !== view.order.length) {
    problems.push('duplicate unit id');
  }
  for (const node of view.order) {
    if (!graph.links.has(node)) {
      problems.push(`unknown unit ${node}`);
    }
    for (const parent of graph.objects(node, 'parent')) {
      if (
        !graph.links.has(parent) &&
        (!parent.includes('/') || parent.startsWith(`${document.law}/units/`))
      ) {
        problems.push(`unit ${node} has unknown parent ${parent}`);
      }
    }
  }
}

/** All nodes are indexed first, so parent order is immaterial and cycles are legal. */
export function validateDocument(input) {
  const problems = [];
  if (!input?.id) {
    return [
      'missing id',
      ...(!input?.units?.length ? ['document has no units'] : []),
    ];
  }
  try {
    const document = upgradeDocument(input);
    if (document.ontology !== ONTOLOGY) {
      problems.push(`Unknown ontology ${document.ontology}`);
    }
    if (!Object.keys(document.editions).length) {
      problems.push('document has no editions');
    }
    for (const language of Object.keys(document.editions)) {
      validateEdition(document, language, problems);
    }
  } catch (error) {
    problems.push(error.message);
  }
  return problems;
}

export function documentText(document, language) {
  return documentUnits(document, language)
    .map((item) =>
      [[item.num, item.heading].filter(Boolean).join(' '), item.text]
        .filter(Boolean)
        .join('\n')
    )
    .filter(Boolean)
    .join('\n\n');
}

export function unitId(kind, num) {
  return `${slug(kind)}-${slug(num)}`;
}
