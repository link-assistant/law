/** Multilingual graph union and topology checks. Labels never define unit identity. */
import { LawGraph, graphToLino } from './graph.js';
import { upgradeDocument, graphForEdition } from './model.js';

const structuralFacts = (document) => {
  const graph = graphForEdition(document);
  const order = document.editions[document.language].order;
  const subjects = new Set([document.law, ...order]);
  return [
    ...graph
      .facts()
      .filter(
        ({ subject, predicate }) =>
          subjects.has(subject) && !/^(?:label|text|num)-/u.test(predicate)
      )
      .map(({ subject, predicate, object }) =>
        JSON.stringify([subject, predicate, object])
      ),
    JSON.stringify(['order', ...order]),
  ].sort();
};

/** Checks structural fidelity, not equivalence of the legal prose. */
export function translationCheck(left, right) {
  const a = upgradeDocument(left);
  const b = upgradeDocument(right);
  const leftFacts = new Set(structuralFacts(a));
  const rightFacts = new Set(structuralFacts(b));
  const missing = [...leftFacts].filter((fact) => !rightFacts.has(fact));
  const extra = [...rightFacts].filter((fact) => !leftFacts.has(fact));
  return {
    lossless: a.law === b.law && !missing.length && !extra.length,
    missing,
    extra,
  };
}

export function selectEdition(document, language) {
  if (!document.editions[language]) {
    throw new Error(`No ${language} edition of ${document.law}`);
  }
  const graph = graphForEdition(document, language);
  const edition = `${document.law}/editions/${language}`;
  const links = graph.toJSON().filter((link) => {
    const qualifier = graph.links.get(link.source);
    const subject = qualifier?.id.startsWith('relation:')
      ? qualifier.source
      : link.source;
    return (
      !subject.startsWith(`${document.law}/editions/`) || subject === edition
    );
  });
  return {
    ...document,
    language,
    id: `${document.law}/${language}`,
    editions: { [language]: document.editions[language] },
    links,
  };
}

/** Union edition graphs while rejecting conflicting publication metadata. */
export function mergeDocuments(inputs) {
  if (!inputs.length) {
    throw new Error('No editions to merge');
  }
  const documents = inputs.map(upgradeDocument);
  const first = documents[0];
  const graph = new LawGraph();
  const editions = {};
  for (const document of documents) {
    if (document.law !== first.law || document.ontology !== first.ontology) {
      throw new Error('Cannot merge different laws or ontologies');
    }
    for (const [language, edition] of Object.entries(document.editions)) {
      if (
        editions[language] &&
        JSON.stringify(editions[language]) !== JSON.stringify(edition)
      ) {
        throw new Error(`Conflicting ${language} editions of ${first.law}`);
      }
      editions[language] = edition;
    }
    for (const link of document.links) {
      graph.add(link);
    }
  }
  return { ...first, editions, links: graph.toJSON() };
}

/** Optional bridge to the upstream WASM loader's run(JSON) API. No executable is fetched. */
export function kernelEquivalent(kernel, document, a, b) {
  return kernel.run({
    command: 'equivalent',
    network: graphToLino(new LawGraph(document.links)),
    a,
    b,
    mode: 'named',
  });
}

export function kernelBisimilar(kernel, left, right) {
  return kernel.run({
    command: 'bisimilar',
    a: graphToLino(new LawGraph(left.links)),
    b: graphToLino(new LawGraph(right.links)),
    mode: 'named',
  });
}

export function kernelRender(kernel, document, lexicon, base) {
  return kernel.run({
    command: 'render',
    network: graphToLino(new LawGraph(document.links)),
    lexicon,
    base,
  });
}

export function kernelProve(kernel, document, goal, { steps = 1000 } = {}) {
  if (!Number.isSafeInteger(steps) || steps < 1 || steps > 10000) {
    throw new Error('Proof step budget must be between 1 and 10000');
  }
  return kernel.run({
    command: 'prove',
    network: graphToLino(new LawGraph(document.links)),
    goal,
    max_facts: steps,
    max_rounds: 64,
    max_depth: 16,
  });
}
