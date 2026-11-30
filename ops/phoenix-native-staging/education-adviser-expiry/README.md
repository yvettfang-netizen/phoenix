# Education adviser assignment expiry

This candidate contains the Education runtime and its Workbench projection dependency from the private gateway. It maps the specific Canonical adviser-assignment rejection at ticket issuance or redemption to HTTP 403 and preserves HTTP 503 for infrastructure errors.

The runtime module matches the version tested in private Staging on Canonical 0037. The existing Service Project Workbench workflow verifies the module bytes and runs focused tests for the HTTP status, failed connection disposal and request ID propagation.

```sh
sha256sum --strict -c SHA256SUMS
node --test test/education-adviser-expiry.test.mjs
```
