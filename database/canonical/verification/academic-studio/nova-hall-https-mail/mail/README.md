# Phoenix Core SMTP delivery

The mail service submits single-recipient invitation and password reset messages through an authenticated SMTP relay. It supports implicit TLS and mandatory STARTTLS. The relay certificate must chain to a trusted CA and match its configured DNS name.

Install the pinned dependencies in this folder with `npm ci --ignore-scripts`. Run `npm test` for the durable queue and SMTP transport checks. Use the parent HTTPS pilot runner for the browser flow with the local HTTPS and TLS SMTP fixture.

## Core wiring

The broker constructs `createMailOutbox` with the Core SQLite handle, exact HTTPS issuer, approved sender, approved `{email, sub}` pairs, a persistent random 32-byte encryption key, and `createSmtpTransport`. The approved sender must be registered with the relay. Sender and recipient addresses are lowercase, plain mailbox addresses. Keep the 32-byte key and SMTP service credentials in secret-managed files. Restore the original encryption key with the Core database; an incorrect key stops startup before the queue changes.

- `createSmtpTransport({host, port, mode, servername, ca, user, password})` accepts `mode` of `tls` (typically 465) or `starttls` (typically 587) and requires service authentication. `servername` is required if `host` is an IP. `ca` is optional for a private CA. Omitting it uses the Node runtime trust store.

- `createGmailSmtpTransport({sender, password, host, port, loopbackForwardPort})` authenticates as the configured Gmail mailbox and requires the same `From` for each submission. Use the account's app password from a private file. The provider port is 465 for implicit TLS or 587 for required STARTTLS. Direct connections default to `smtp.gmail.com` and accept `smtp.googlemail.com` as an explicit alternate. Set `loopbackForwardPort` only when an approved forward listens on that port at `127.0.0.1` and forwards the connection to the selected `smtp.gmail.com` port. The client verifies the `smtp.gmail.com` certificate on every route. [Gmail SMTP](https://developers.google.com/workspace/gmail/imap/imap-smtp) · [Google app passwords](https://support.google.com/accounts/answer/185833)

- `preflight()` checks connection, TLS and authentication without submitting mail. It reports a redacted status and failure reason. Gmail also reports the connection route and TLS mode. A successful preflight indicates that the relay accepted authentication. Delivery evidence comes from the submission and the recipient's inbox.
- In the same SQLite transaction as a token write, `enqueue({sub,email,kind,link,expiresAt})` saves the encrypted message. `invalidate(sub, kind?)` removes pending superseded or consumed messages in the corresponding Core transaction.
- `start({intervalMs,onError})` polls after startup. `dispatchDue()` can also run a batch and returns aggregate sent, retry and discard counts. `await stop()` completes any in-flight delivery before the database closes.

The SMTP relay may accept a message just before a process or network interruption. A retry carries the same `Message-ID`. The link still goes through Core's single-use and expiry checks whether a recipient sees one or multiple copies.
