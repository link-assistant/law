# Laws as duplet graphs

[Issue 4](https://github.com/link-assistant/law/issues/4) proposes five migration
steps following the meta-ontology audit. The originating audit is context, not a
required sub-issue. The issue has no comments or required sub-issues; PR 7 had no
conversation comments, inline comments or reviews when work began.

## Requirements and evidence

| Requirement                                                                                      | Implementation                                                                                                                         | Verification                                                                                                                                    |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Duplets, multiple structural and semantic parents, forward references, cycles and multiple kinds | `graph.js`, `model.js`: all units indexed before relations; no canonical parent/level record                                           | `law-graph.test.js`: multiple, mutual and self parents, arbitrary relations, insertion-order independence, finite traversal                     |
| Cross-references, amendments and viewer links                                                    | Explicit publisher HTML/XML links; `refers-to`, `amends`, `applies-to` and arbitrary predicates; local, cross-law and shard navigation | Publisher forward/mutual/relative-link regression and cross-shard assertions; browser checks and screenshots below                              |
| One law across languages, labels and topology checks                                             | `editions.js`: union graphs, scoped publication assertions, per-language text and provenance, `translationCheck`                       | English/French/Chinese graph merge; reject dropped parents, semantic links or changed order; shared-storage and previous-edition recovery tests |
| Data-driven jurisdiction/format/kind vocabulary and HTML profiles                                | `data/vocabulary.lino`, `data/profiles.lino`, shared Node/browser data loaders                                                         | Vocabulary round-trip, custom profile compilation, original conversion fixtures, registry validation, browser bundle loads both data files      |
| Deterministic identity and versioned ontology                                                    | Law + source structural position + canonical kind; ontology link `law/ontology/duplets-v2`                                             | Printed Roman/Chinese labels do not change nodes; explicit positions survive reorder; no numeric model version                                  |
| Preserve existing behavior                                                                       | Legacy anchor aliases, source hashes and legal metadata, mirror/live modes, budgets, sharding, recovery from model-1 or shared graphs  | Existing conversion/pipeline/site tests and new multilingual recovery regression                                                                |
| Optional upstream kernel queries and lossless lexicon rendering                                  | Caller-supplied WASM `run(JSON)` bridge, no runtime download or Rust build                                                             | Actual upstream WASM artifact: equivalent/prove proven, bisimilar true, render complete and lossless; evidence below                            |

## Schema and migration

A law and each unit are named self-duplets. An assertion is two duplets:
`(unit parent)` and `((unit parent) parentUnit)`. The same representation supports
`kind`, `num-en`, `label-fr`, `text-zh`, `refers-to`, `amends` and additional
relations. Qualifier and assertion link names are deterministic SHA-256 names of
their endpoint pairs, with reserved `relation:` and `assertion:` prefixes.
References may point forward or outside the current law. There is no recursive
parent expansion. Bounded breadth-first traversal visits each node once.
`graphToLino` / `graphFromLino` round-trip named duplets, including literal text
containing quotes and newlines.

The JSON envelope has `ontology`, `law`, `language`, `editions` and `links`.
`law` is language-neutral, for example `eu/gdpr`. An edition's transport `id`
remains `eu/gdpr/en`; it does not create another law node. Each edition retains
its source URL, download URL, source hash, retrieval time, legal terms, ordered
unit nodes and published anchor aliases. Legal status, mirror policy and legal
basis URL are also graph facts. Each edition asserts its own structural facts,
so differing publication structures do not silently become each other's parents.

Canonical unit names are `<law>/units/<position>/<kind>`. Converters assign a
source-order position within each canonical kind. Callers with an existing
structural address can supply `position` explicitly. Printed numbers, transliterated
labels and anchor collision suffixes do not determine canonical identity. Original
anchor aliases retain the established parent-prefix/collision behavior so incoming
links keep working. Data-driven kind aliases align multilingual heading kinds.
A structural change is reported by the topology check; we do not invent alignments
for translations that split or omit provisions.

Source converters still use a stack for hierarchical publisher formats. This is
temporary input to `lawDocument`, which accepts `parents`, `kinds`, `position` and
`references: [{ relation, target }]` in addition to those converter fields.
Use `documentUnits(graph, language)` or `documentView(graph, language)` from
`src/law/model.js` to derive a flat display view. Use `LawGraph` from
`src/law/graph.js` for arbitrary queries or additions. `upgradeDocument` reads
model-1 mirrors at the boundary, retaining anchors and provenance.

The site stores **one** `laws/<law>.json.gz` with all editions. Catalog entries
point to that file, while HTML stays at `laws/<law>/<language>/`. The viewer
selects the requested edition and accepts both canonical-node and legacy-anchor
hashes. When a referenced law lacks the current language, it selects English or
another available edition. Recovery selects only the failed edition from the
previous shared graph before merging it with fresh editions.

`translationCheck` compares ordered structure and semantic links after excluding
language labels. It checks topology, not the legal meaning of translated prose.
The optional kernel adapters provide `equivalent`, `bisimilar`, `render` and
bounded `prove` queries for callers needing kernel-level verification. No
translation or legal-equivalence claim is inferred from a successful structural check.

## Reproduction and automated verification

A minimal regression is a document whose first article has parents `b` and `c`,
whose second article points back to the first, and whose third article is its own
parent. A single-parent record cannot preserve this structure and the original
validator rejects forward parents. `tests/law-graph.test.js` now verifies this
case, multiple kinds and cross-law amendment links without dropping any relation.

```bash
npm ci --ignore-scripts
node --test --test-timeout=30000 tests/law-*.test.js
npm run law:validate
npm run lint
npm run format:check
npm run check:duplication
node examples/law-graph.mjs
python3 -m http.server 8765 --directory /tmp/law-graph-site
```

Open `view.html?doc=demo%2Fact%2Fen`, `view.html?doc=demo%2Fact%2Ffr` or
`view.html?doc=demo%2Fact%2Fzh`. The example is synthetic text, not legislation.
It contains mutual and self-contained reference cycles, two parents, three kinds,
and an amendment link to another law. Its output contains one compressed graph
and three static edition directories. The viewer's live-source link is only for
real registry sources; this offline example supplies no remote publisher.

Playwright verification checked three rendered units and seven reference links,
followed links in both directions, loaded French and Chinese text, and accepted a
canonical-node hash. The browser reported zero console errors. English and
Chinese screenshots show the same graph with language-specific labels:

![English graph viewer](../../screenshots/duplet-law-en.png)

![Chinese graph viewer](../../screenshots/duplet-law-zh.png)

## Actual upstream WASM experiment

The npm kernel package was unpublished (E404), so the experiment used the
upstream `npm-package` build artifact with source commit
[`4ae4730c7a603ce50154af0a8de41a9347b69df5`](https://github.com/link-foundation/meta-ontology/commit/4ae4730c7a603ce50154af0a8de41a9347b69df5).
The tarball checksum matches its release manifest:
`79d7b2a894f1d3357cc548b3943fa8a4a38d008fc53b6d9320555c3bb480e4bd`.
[Release manifest](data/kernel-release.json) and
[actual results](data/kernel-check.json) are committed as evidence.
The reusable probe is `experiments/law-kernel-check.mjs`:

```bash
node --max-old-space-size=256 experiments/law-kernel-check.mjs /path/to/package/kernel.mjs
```

It checks a cyclic parent network, bisimilarity after reversing link insertion
order, a complete bijective lexicon rewrite (`lossless: true`, `complete: true`),
and proof of a parent assertion. Proof requests cap facts, rounds and depth.
The default application needs no kernel executable or additional build step.

## CI dependency repairs

The initial Security run failed before this change on `cross-spawn` in both npm
lockfiles and `tar` in the universal example. Evidence is in run
[47422608573](https://github.com/link-assistant/law/actions/runs/47422608573),
log lines 395–406 and 607–684. Both lockfiles refresh `cross-spawn`; the app pins
the patched tar major through an override and declares its Node.js 22 minimum.
Root audit is clean; the app retains seven moderate transitive advisories below
the existing high-severity gate. Full runtime, OS, packaging and security checks
remain in the existing CI workflows.
