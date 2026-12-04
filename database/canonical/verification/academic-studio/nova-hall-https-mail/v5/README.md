# V5 controlled HTTPS pilot

The V5 runner binds `127.0.0.1` and serves `https://localhost:<port>`. Its HTTPS certificate must include the DNS SAN `localhost`. The Core issuer uses `https://127.0.0.1:<port>/canonical-identity` with an IP SAN for `127.0.0.1`. Separate hostnames isolate host-only authentication cookies. The HTTPS helper verifies server identity and CA and exposes the negotiated TLS protocol for evidence. The probe does not modify operating system trust.

Start Node with `NODE_EXTRA_CA_CERTS` pointing at the private Core issuing CA file. The browser needs trust for both origins. Register the exact V5 callback `${origin}/__pilot/oidc/callback` in Core. Provider calls fail if the certificate is untrusted or metadata endpoints fall outside the configured Core origin.

The V5 assembly runs the existing Canonical teaching and family handlers with their current startup checks, separate app and Binder pools, and per-request role binding. The workspace routes use the approved role from the OIDC session. Core serves the password forms. The current teaching provider and the verification workspace require loopback. OIDC session transactions and V5 cookies use process-local state in this fixture. A private DNS ingress for the complete Academy service needs a reviewed composition under those contracts and a shared backing store for multiple V5 instances. This assembly binds only loopback and validates the exact HTTPS request authority.

Run the transport and workspace tests from the `nova-hall-https-mail` directory with Node 24 and OpenSSL. On Windows, the test looks in Git for Windows first. Set `NOVA_V5_OPENSSL` to use another OpenSSL executable.

```powershell
node --test v5/transport-https.test.mjs v5/browser-routes.test.mjs
```

## Release candidate behind trusted ingress

`startV5Ingress` in `serve-v5-ingress.mjs` assembles the browser entrypoints,
OIDC relying party and the private Canonical providers. The composed host owns
the app and binder pools, current subject-to-role resolver, private media and
lesson-guide callbacks, and built workbench. The process serves a private HTTPS
socket at `127.0.0.1` and requires a proxy client certificate from the
configured dedicated client CA. Configure the trusted proxy to send the intended
public Host and preserve the browser's Origin. The service ignores forwarded
authority headers. It verifies the expected server DNS name and certificate when
making a private Core call, and never resolves its backchannel from public DNS.

Use distinct trusted HTTPS browser hostnames for Core and V5. Register the exact
V5 callback `/__pilot/oidc/callback` with Core. Core serves browser
authentication and recovery on its own host and retains token exchange details
on its private machine channel. Product assets come from the same workbench
build as the release. There is no fixture bootstrap or content rewrite.

```js
const v5 = await startV5Ingress({
  checkout,
  origin: 'https://learning.example.org',
  issuer: 'https://identity.example.org/canonical-identity',
  callbackUri: 'https://learning.example.org/__pilot/oidc/callback',
  clientId, clientSecret, coreBackchannel: {port: corePort, ca: coreCa},
  tls: {key, cert, ca: upstreamServerCa},
  proxyClientCa, port,
  resolveActor, appPool, binderPool, mediaStore, resolveLesson09TeacherGuide,
  workbench, singleProcessSessions: true,
});
```

The authenticated workbench renderer receives `{workspace, locale}`.
Its asset callback receives the exact requested path. Both return Web
`Response` objects. The route allowlist serves `/__pilot/assets/workbench.js`,
`/__pilot/assets/workbench.css`, `/academy/pcm-recorder.js` and the official
brand image. The brand image may be served publicly. Role views and their
workbench code require a live matching session. Canonical APIs continue to use
`/api/academy/*` and `/api/family-learning`.

`singleProcessSessions: true` acknowledges process-local login transactions
and sessions. Restart or failover clears them. The assembly does not support
multi-instance V5 until transaction and session persistence are composed and
verified. It leaves externally hosted showcase pages and rollout decisions to
the composed host.

```powershell
node --test v5/ingress.test.mjs
```
