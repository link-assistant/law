/** Duplet storage. An assertion is ((subject predicate) object), never a triple. */
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { Parser } from 'links-notation';
import { quote } from './lino.js';

const pairName = (prefix, source, target) =>
  `${prefix}:${bytesToHex(sha256(JSON.stringify([source, target])))}`;
export const literal = (value) => `literal:${JSON.stringify(value)}`;
export const valueOf = (value) =>
  value?.startsWith('literal:') ? JSON.parse(value.slice(8)) : value;

export class LawGraph {
  constructor(links = []) {
    this.links = new Map();
    this.outgoing = new Map();
    for (const link of links) {
      this.add(link);
    }
  }

  add({ id, source, target }) {
    if (
      ![id, source, target].every((part) => typeof part === 'string' && part)
    ) {
      throw new Error('Duplets require nonempty string id, source and target');
    }
    const before = this.links.get(id);
    if (before) {
      if (before.source !== source || before.target !== target) {
        throw new Error(`Conflicting duplet ${id}`);
      }
      return id;
    }
    this.links.set(id, { id, source, target });
    const outgoing = this.outgoing.get(source) ?? [];
    outgoing.push(id);
    this.outgoing.set(source, outgoing);
    return id;
  }

  /** A named self-link represents a unit or law without a separate node type. */
  node(id) {
    return this.add({ id, source: id, target: id });
  }

  relate(subject, predicate, object) {
    const qualifier = pairName('relation', subject, predicate);
    this.add({ id: qualifier, source: subject, target: predicate });
    const id = pairName('assertion', qualifier, object);
    return this.add({ id, source: qualifier, target: object });
  }

  facts(subject, predicate) {
    const qualifiers =
      subject === undefined
        ? [...this.links.values()].filter((link) =>
            link.id.startsWith('relation:')
          )
        : (this.outgoing.get(subject) ?? []).map((id) => this.links.get(id));
    return qualifiers
      .flatMap((qualifier) => {
        if (
          !qualifier.id.startsWith('relation:') ||
          (predicate && qualifier.target !== predicate)
        ) {
          return [];
        }
        return (this.outgoing.get(qualifier.id) ?? []).map((id) => ({
          id,
          subject: qualifier.source,
          predicate: qualifier.target,
          object: this.links.get(id).target,
        }));
      })
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  objects(subject, predicate) {
    return this.facts(subject, predicate)
      .map((fact) => fact.object)
      .sort();
  }

  toJSON() {
    return [...this.links.values()];
  }
}

/** A bounded breadth-first walk, safe on shared, mutual and self references. */
export function walkRelations(
  graph,
  start,
  predicate = 'parent',
  limit = 10000
) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10000) {
    throw new Error('Traversal limit must be between 1 and 10000');
  }
  const pending = [start];
  const scheduled = new Set(pending);
  const seen = new Set();
  for (let index = 0; index < pending.length && seen.size < limit; index += 1) {
    const node = pending[index];
    if (seen.has(node)) {
      continue;
    }
    seen.add(node);
    for (const next of graph.objects(node, predicate)) {
      if (!scheduled.has(next) && pending.length <= limit) {
        scheduled.add(next);
        pending.push(next);
      }
    }
  }
  return {
    nodes: [...seen],
    truncated: pending.some((node) => !seen.has(node)),
  };
}

export function graphToLino(graph) {
  return graph
    .toJSON()
    .map(
      ({ id, source, target }) =>
        `${quote(id)}: ${quote(source)} ${quote(target)}`
    )
    .join('\n');
}

export function graphFromLino(text) {
  const links = new Parser().parse(text).map((link) => {
    if (
      !link.id ||
      link.values?.length !== 2 ||
      link.values.some((part) => part.values?.length)
    ) {
      throw new Error('Expected named duplets: id: source target');
    }
    return {
      id: link.id,
      source: link.values[0].id,
      target: link.values[1].id,
    };
  });
  return new LawGraph(links);
}
