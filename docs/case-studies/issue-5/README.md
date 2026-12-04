# Issue #5: package identity and first npm release

Issue: <https://github.com/link-assistant/law/issues/5>.
Implementation: <https://github.com/link-assistant/law/pull/6>.

## Work plan and acceptance evidence

The issue and all issue/PR conversation comments, inline comments and reviews
were read on 2026-12-04. There are no required sub-issues or additional comments.
The related hive-mind-control-center issue #8 describes the same inherited
package identity; it does not request changes to that repository here.

| Requirement                                                | Implementation plan                                                                                       | Verification                                                                                                                           |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Use the repository-specific `@link-assistant/law` identity | Rename the manifest, both root lockfile names, README and pending changesets; correct repository metadata | Package metadata regression tests, package archive inspection and CI versioning dry run                                                |
| Preserve the release path and existing functionality       | Keep both CLI commands and derive release names from package metadata                                     | CLI tests, OIDC exchange URL test and release workflow tests                                                                           |
| Explain and support the initial token publish              | Document granular token publish access, bypass 2FA, scope access and the exact workflow/repository        | Offline 404 bootstrap and rejected-token regression tests                                                                              |
| Configure trusted publishing, delete the token and re-run  | Provide exact commands and success checks                                                                 | Live publish and token-free release require package-owner credentials and the rename on `main`; unfinished until those actions succeed |
| Prepare PR #6                                              | Add one changeset, update PR, review diff, verify CI and wait for automated reviews                       | Local checks pass; live CI and review results are recorded in PR #6                                                                    |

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
- After the fix, 76 focused tests pass: package metadata and both CLI paths,
  preflight (including missing/rejected bootstrap credentials in report/release
  mode), publish diagnostics, Changesets formatting/versioning and workflow
  release wiring. Command:

  ```bash
  node --test --test-timeout=30000 tests/package-metadata.test.js tests/release-preflight.test.js tests/publish-failure-classifier.test.js tests/changeset-config.test.js tests/workflow-reliability.test.js
  ```

- `npm run check` passes (repository lint, formatting and duplication at 7.95%).
- `npm pack --dry-run --ignore-scripts --json` produces
  `@link-assistant/law@0.11.31`, with both CLI commands and the registry in
  the 29-file runtime package (59,809 compressed bytes at inspection).
- `changeset status` resolves all six pending fragments to
  `@link-assistant/law@0.12.0`; there are no references to a missing package.
  The existing minor fragment determines this bump. The PR adds one patch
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
