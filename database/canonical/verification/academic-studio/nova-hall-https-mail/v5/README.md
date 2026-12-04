# V5 controlled HTTPS pilot

The V5 runner binds `127.0.0.1` and serves `https://localhost:<port>`. Its HTTPS certificate must include the DNS SAN `localhost`. The Core issuer uses `https://127.0.0.1:<port>/canonical-identity` with an IP SAN for `127.0.0.1`. Separate hostnames isolate host-only authentication cookies. The HTTPS helper verifies server identity and CA and exposes the negotiated TLS protocol for evidence. The probe does not modify operating system trust.

Start Node with `NODE_EXTRA_CA_CERTS` pointing at the private Core issuing CA file. The browser needs trust for both origins. Register the exact V5 callback `${origin}/__pilot/oidc/callback` in Core. Provider calls fail if the certificate is untrusted or metadata endpoints fall outside the configured Core origin.

The V5 assembly runs the existing Canonical teaching and family handlers with their current startup checks, separate app and Binder pools, and per-request role binding. The workspace routes use the approved role from the OIDC session. Core serves the password forms. The current teaching provider and the verification workspace require loopback. OIDC session transactions and V5 cookies use process-local state in this fixture. A private DNS ingress for the complete Academy service needs a reviewed composition under those contracts and a shared backing store for multiple V5 instances. This assembly binds only loopback and validates the exact HTTPS request authority.

Run the transport and workspace tests from the `nova-hall-https-mail` directory with Node 24 and OpenSSL. On Windows, the test looks in Git for Windows first. Set `NOVA_V5_OPENSSL` to use another OpenSSL executable.

```powershell
node --test v5/transport-https.test.mjs v5/browser-routes.test.mjs
```
