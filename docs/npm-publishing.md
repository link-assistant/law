# Publishing @link-assistant/law

The npm package is `@link-assistant/law`, owned by this repository,
`link-assistant/law`. Both publishing jobs use `.github/workflows/release.yml`.
Package names come from `package.json`; the release scripts do not need a
hardcoded name. Keep the root lockfile and pending changesets in sync with it.

## First publish

1. Merge the package rename PR before releasing from `main`. Publishing the
   inherited template name would collide with other repositories using it.
2. As an npm account allowed to create packages in the `@link-assistant` scope,
   create a **granular access token** with **read and write (publish and stage)** package permissions
   and **bypass 2FA** enabled. Include the `@link-assistant` scope, so the token
   can create the new package. Organization-management permissions alone do not
   grant package publishing access. See npm's
   [token creation instructions](https://docs.npmjs.com/creating-and-viewing-access-tokens/).
3. Store the token through GitHub's secret prompt:

   ```bash
   gh secret set NPM_TOKEN --repo link-assistant/law
   ```

4. Re-run the failed **Checks and release** run only if its commit already has
   the rename. Otherwise start a release from current `main`:

   ```bash
   gh workflow run release.yml --repo link-assistant/law --ref main \
     -f release_mode=instant -f bump_type=patch \
     -f description='Bootstrap @link-assistant/law publishing'
   gh run list --repo link-assistant/law --workflow release.yml --limit 5
   ```

   Wait for that run to finish. Both release jobs receive the secret as
   `NODE_AUTH_TOKEN`; `actions/setup-node` supplies npm's registry configuration.
   Do not assume the initial version: pending changesets or an earlier release
   attempt may have advanced it.

5. Confirm the new name and repository are visible:

   ```bash
   npm view @link-assistant/law name version repository.url
   ```

## Switch to trusted publishing

After the first publish, sign in interactively as a package maintainer with 2FA
enabled. Use npm 11.15.0 or newer for `npm trust`. The bootstrap token with bypass
2FA cannot configure trust; use `npm login` and complete the browser/2FA prompt:

```bash
npm login
npm trust github @link-assistant/law --file release.yml \
  --repo link-assistant/law --allow-publish -y
npm trust list @link-assistant/law
```

Alternatively, configure the package's trusted publisher on npmjs.com:
organization **link-assistant**, repository **law**, workflow **release.yml**,
and allow **npm publish**. The workflow filename is just `release.yml`.
See [npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust/) and
[trusted publishing](https://docs.npmjs.com/trusted-publishers/).

Remove the repository secret after configuring trust, then run another release
from current `main` so npm must use OIDC:

```bash
gh secret delete NPM_TOKEN --repo link-assistant/law
gh workflow run release.yml --repo link-assistant/law --ref main \
  -f release_mode=instant -f bump_type=patch \
  -f description='Verify npm trusted publishing without a token'
gh run list --repo link-assistant/law --workflow release.yml --limit 5
```

Confirm **Release Preflight** reports `npm OIDC package exchange verified`, the
release publishes a new version, and **Smoke-test published npm package** passes.
A re-run of an already published version alone does not prove token-free
publishing. Revoke the bootstrap token on npmjs.com when no longer needed.

## Diagnosing failures

Reproduce the original blocker by running release preflight without a bootstrap
token for a nonexistent package: the package-specific OIDC exchange returns 404. That response can also mean the trusted publisher is missing or mismatched.
Check the package identity, repository and workflow before retrying.

Preflight's token probe checks authentication; the actual publish is the check
of scope permissions and bypass 2FA. A successful `whoami` alone does not prove
that the token can create or publish this package.

Pull requests run preflight in advisory report mode, so missing credentials do
not block code checks. On `main` and manual instant releases, missing or rejected
credentials fail with the required setup steps. Do not disable that gate.

The offline regressions are `tests/package-metadata.test.js` (identity and
pending changesets), `tests/release-preflight.test.js` (404 with and without a
token, rejected tokens, and OIDC exchange), and
`tests/workflow-reliability.test.js` (both publishing jobs' token wiring).
