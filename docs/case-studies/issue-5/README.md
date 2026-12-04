# Issue #5: package identity and first npm release

Issue: <https://github.com/link-assistant/law/issues/5>.
Implementation: <https://github.com/link-assistant/law/pull/6>.

## Work plan and acceptance evidence

The issue and all issue/PR conversation comments, inline comments and reviews
were read on 2026-12-04, including the subsequent CI-failure report. There are no
required sub-issues, submitted reviews or inline review comments.
The related hive-mind-control-center issue #8 describes the same inherited
package identity; it does not request changes to that repository here.

| Requirement                                                | Implementation plan                                                                                          | Verification                                                                                                                           |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Use the repository-specific `@link-assistant/law` identity | Rename the manifest, both root lockfile names, README and pending changesets; correct repository metadata    | Package metadata regression tests, package archive inspection and CI versioning dry run                                                |
| Preserve the release path and existing functionality       | Keep both CLI commands and derive release names from package metadata                                        | CLI tests, OIDC exchange URL test and release workflow tests                                                                           |
| Explain and support the initial token publish              | Document granular token publish access, bypass 2FA, scope access and the exact workflow/repository           | Offline 404 bootstrap and rejected-token regression tests                                                                              |
| Configure trusted publishing, delete the token and re-run  | Provide exact commands and success checks                                                                    | Live publish and token-free release require package-owner credentials and the rename on `main`; unfinished until those actions succeed |
| Prepare PR #6                                              | Add one patch changeset, update PR, review diff, verify CI and wait for automated reviews                    | Local checks pass; live CI and review results are recorded in PR #6                                                                    |
| Fix both npm audit jobs                                    | Update cross-spawn in both locks; override the example's tar to v8 and backport the node-gyp input migration | Both unchanged high-severity audit commands pass; offline archive tests cover each tar consumer                                        |
| Fix broken documentation links                             | Replace the removed Changesets common-questions page with its current FAQ                                    | Verify the upstream contents API and the full CI link check                                                                            |
| Fix the release pipeline status                            | Re-run the runtime/OS matrix after GitHub's macOS runner-acquisition failure                                 | Preserve the runner annotation; require the full matrix and terminal gate to pass on the final commit                                  |

## Root cause and evidence

`package.json`, the root lockfile and five pending changesets inherited
`@link-foundation/example-package-name`. The repository URL also still points
to the template. Renaming only the manifest would leave Changesets referring
to a package that no longer exists.

The complete log of release run
[40106024533](https://github.com/link-assistant/law/actions/runs/40106024533)
is preserved locally in `ci-logs/release-40106024533.log` (ignored logs):

- Lines 145–146: release mode with an empty `NPM_TOKEN`.
- Line 152: npm OIDC package exchange rejected with HTTP 404.
- Lines 158–160: preflight refuses publication and exits 1.

The existing release workflow already passes `NPM_TOKEN` as `NODE_AUTH_TOKEN`
in both publishing jobs. Its preflight already accepts the token fallback
after a 404 and reports missing credentials without failing pull requests.
No bypass of release credential checks is needed. The 404 diagnostic now links
to [the publishing runbook](../../npm-publishing.md) and specifies the required
token permissions. The publish-failure diagnostic also replaces obsolete
classic-token advice with the granular-token sequence.

## Verification

- Before the rename, the updated focused tests failed in three places: manifest
  identity, pending changeset identity and the OIDC exchange URL
  (`ci-logs/issue-5-before.log`, lines 57–86).
- After the fix, 90 focused tests pass: package metadata and both CLI paths,
  preflight (including missing/rejected bootstrap credentials in report/release
  mode), publish diagnostics, Changesets formatting/versioning, workflow
  release wiring, security/link policies and the node-gyp patch guard. Command:

  ```bash
  node --test --test-timeout=30000 tests/node-gyp-tar-patch.test.js tests/package-metadata.test.js tests/release-preflight.test.js tests/publish-failure-classifier.test.js tests/changeset-config.test.js tests/workflow-reliability.test.js tests/security-workflow.test.js tests/links-workflow.test.js
  ```

- `npm run check` passes (repository lint, formatting and duplication at 7.71%).
- `npm pack --dry-run --ignore-scripts --json` produces
  `@link-assistant/law@0.11.31`, with both CLI commands and the registry in
  the 36-file runtime package (65,950 compressed bytes at inspection), including
  the graph vocabularies merged from `main`.
- `changeset status` resolves all seven pending fragments to
  `@link-assistant/law@1.0.0`; there are no references to a missing package.
  The graph migration's existing major fragment determines this bump. The PR adds one patch
  fragment instead of manually changing the version.
- The public npm metadata endpoint returned HTTP 404 for
  `@link-assistant/law` on 2026-12-04. The response is preserved locally in
  `ci-logs/npm-law-metadata.json.log`. No `NPM_TOKEN` or `NODE_AUTH_TOKEN` is present
  in the execution environment, and `gh secret list --repo link-assistant/law`
  lists no secrets.
- The runbook's command syntax and login requirements were checked against
  [npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust/),
  [trusted publishing](https://docs.npmjs.com/trusted-publishers/) and
  [granular token creation](https://docs.npmjs.com/creating-and-viewing-access-tokens/).
  In particular, trust configuration requires interactive 2FA; the bypass-2FA
  token used for the bootstrap publish cannot perform that step.

## External completion limits

The repository secret list is empty. No npm publishing credential is available
for the first publish or trusted-publisher configuration. Work is restricted
to the prepared PR branch, so merging the rename into `main` is also outside
this run. These are unfinished operational acceptance criteria, even if PR
checks pass. Keep the PR unmerged and follow the publishing runbook after
the rename lands.

## CI failure follow-up

The failing runs all target `8361f421c82de5b1f7a462cb785f637ef5b2c060`
and were created at 2026-12-04 20:13:27 UTC, after that commit. The latest
`origin/main` is already an ancestor of the PR branch. Full retrieved logs are
preserved locally under `ci-logs/`:

- `security-47416375866.log`, lines 4761–4768 and 4975–5043: cross-spawn
  7.0.6 has a critical Windows command-injection advisory in both projects;
  the example also has high-severity tar 7.x extraction advisories. Updating
  cross-spawn to 7.1.2 clears the root audit. All high/critical advisories in
  the example are fixed with tar 8.1.2. Seven moderate advisories in the existing
  electron-builder/minimatch/glob dependency chain remain below the existing CI
  threshold; the audit policy is unchanged.
- `links-47416375990.log`, lines 303–307: `.changeset/README.md` references
  the removed `docs/common-questions.md`. The upstream repository now provides
  `docs/faq.md`; no checker exclusions are needed.
- `checks-release-pipeline-145370493141.log`, lines 258–260: the matrix's
  `test` result fails the terminal gate. The individual macOS/Node job has
  no execution log or steps. Its check-run annotation says: "The job was not
  acquired by Runner of type hosted even after multiple attempts", with a
  notice about macOS arm64 capacity. The gate correctly reports this failure;
  its behavior and the runtime/OS coverage are preserved.

Tar v8 removes the writable-stream extraction API that node-gyp uses for remote
headers. A plain override reproduces `TypeError: extract needs input or file`
in the new offline HTTP integration test (`example-tar8-before.log`). The
postinstall backport follows
[node-gyp PR #3396](https://github.com/nodejs/node-gyp/pull/3396): pass the
pipeline's async source as `input`. The patch is idempotent and fails explicitly
on unexpected source, so dependency updates cannot silently break native builds.
All five example tests then pass (`example-tar8-after.log`), including header
checksum rejection, electron-builder extraction/archive options, and both
Capacitor platform templates. CI runs them after installing the example.

The existing credential policy already matches the requested manual-action
handling: PR preflight reports missing npm credentials without blocking checks;
release-mode preflight fails explicitly with token/trusted-publisher setup
instructions. The operational requirements in the preceding section remain
unfinished until an npm maintainer performs them after merge.

The first CI follow-up run (`47429682593`) also caught two added changesets:
`final-changesets-145388930383.log`, lines 220–229. This repository requires
exactly one added fragment per PR, so the archive-tooling notes are combined
with the identity fragment. The existing Changesets validator verifies the
final committed PR diff against `origin/main` before pushing.

The next matrix run (`47434261974`) exposed the repository's existing
install-script policy: the example's new root `hasInstallScript` lock entry
also needs an explicit `allowScripts` decision. Deno/Linux log
`matrix-145399671660.log`, lines 1495–1507, and both Windows runtime logs
identify `tests/issue-228-regressions.test.js` as the failure. Add the example's
own package name to its allowlist and update the regression's expected list.
That existing 12-test file fails before the entry and passes after it under
Node, Bun and Deno (`install-policy-*-after.log`).

Before finalization, `main` advanced to `b518964` with the graph migration.
Merge that history and rename its pending major changeset to the new package
identity. The Node/Linux job on the previous head had already simulated that
fresh merge and reproduced the stale changeset name:
`final-node-linux-145405495202.log`, lines 1598–1605. Consolidate the overlapping
example overrides into one `tar: ^8.1.2` entry. After integration, the 22 package,
install-policy and backport tests pass, both high-severity npm audits pass,
and Changesets calculates `1.0.0` without editing the version manually.
