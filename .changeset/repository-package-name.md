---
'@link-assistant/law': patch
---

Publish this repository as `@link-assistant/law` instead of the shared template placeholder. Align package and lockfile metadata, pending release fragments, documentation, and npm OIDC regression coverage with the repository-specific name.

Refresh the locked development dependency `cross-spawn` in the root package and example app to resolve critical Windows command-injection advisories found by CI.

Use patched tar 8 in the example's build tooling, migrate node-gyp's streaming extraction, and verify archive consumers across desktop platforms without lowering the security audit threshold.

Scope the root Bun suite to its own tests and apply the install-script policy check to dependencies, keeping the example's lifecycle hook and archive suite in its dedicated workflow.
