import {isIP} from 'node:net';
import nodemailer from 'nodemailer';
import {normalizeMailAddress} from './mail-address.mjs';

const hostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const singleLine = value => typeof value === 'string' && value.length > 0 && value.length <= 1024 && !/[\r\n\u0000]/.test(value);
const gmailHost = 'smtp.gmail.com';
const gmailAlternateHost = 'smtp.googlemail.com';
const gmailMailbox = /^[a-z0-9]+(?:\.[a-z0-9]+)*@gmail\.com$/;

function deliveryError(error) {
  const failure = new Error('SMTP submission failed');
  failure.permanent = Number.isInteger(error?.responseCode) && error.responseCode >= 500 && error.responseCode < 600;
  return failure;
}

function preflightFailure(error) {
  if (error?.code === 'EAUTH') return 'AUTHENTICATION_REJECTED';
  if (error?.code === 'ETLS' || (typeof error?.code === 'string' && error.code.startsWith('ERR_TLS_'))) {
    return 'TLS_UNAVAILABLE';
  }
  return 'CONNECTION_FAILED';
}

export function createSmtpTransport({host, port, mode, servername, ca, user, password}) {
  if (typeof host !== 'string' || host.length > 253 || !(isIP(host) || hostname.test(host)) ||
    !Number.isInteger(port) || port < 1 || port > 65535 || !['tls','starttls'].includes(mode) ||
    !singleLine(user) || !singleLine(password)) {
    throw new Error('Invalid authenticated SMTP configuration');
  }
  const tlsName = servername ?? (isIP(host) ? null : host);
  if (!tlsName || tlsName.length > 253 || isIP(tlsName) || !hostname.test(tlsName)) {
    throw new Error('A DNS name is required for SMTP certificate verification');
  }
  const client = nodemailer.createTransport({
    host, port, secure:mode === 'tls', requireTLS:mode === 'starttls', ignoreTLS:false,
    auth:{user, pass:password}, forceAuth:true, disableFileAccess:true, disableUrlAccess:true,
    dnsTimeout:5000, connectionTimeout:10000, greetingTimeout:10000, socketTimeout:20000,
    logger:false, debug:false,
    tls:{servername:tlsName, minVersion:'TLSv1.2', rejectUnauthorized:true, ...(ca ? {ca} : {})},
  });

  return {
    async preflight() {
      try {
        // Nodemailer's verify opens an authenticated TLS session without sending a message.
        await client.verify();
        return {status:'AUTHENTICATED'};
      } catch (error) {
        // A provider reply can contain host details or a mailbox. Return only a stable reason.
        return {status:'FAILED',reason:preflightFailure(error)};
      }
    },
    async send({from, to, subject, text, messageId}) {
      if (typeof from !== 'string' || typeof to !== 'string' ||
        normalizeMailAddress(from) !== from || normalizeMailAddress(to) !== to ||
        !singleLine(subject) || !singleLine(messageId) || typeof text !== 'string') {
        throw new Error('Invalid SMTP message');
      }
      try {
        const result = await client.sendMail({
          from:{address:from, name:'Phoenix'}, to:{address:to, name:''},
          envelope:{from, to:[to]}, subject, text, messageId,
          disableFileAccess:true, disableUrlAccess:true,
        });
        if (result.accepted?.length !== 1 || result.accepted[0].toLowerCase() !== to || result.rejected?.length) {
          throw new Error('SMTP receiver did not accept the sole approved recipient');
        }
      } catch (error) {
        // The provider response may contain a recipient address or service details.
        throw deliveryError(error);
      }
    },
  };
}

export function createGmailSmtpTransport({sender,password,host = gmailHost,port = 465,loopbackForwardPort}) {
  if (normalizeMailAddress(sender) !== sender || !gmailMailbox.test(sender)) {
    throw new Error('An exact Gmail sender mailbox is required');
  }
  if (host !== gmailHost && host !== gmailAlternateHost) throw new Error('Invalid Gmail SMTP host');
  if (port !== 465 && port !== 587) throw new Error('Gmail SMTP requires port 465 or 587');
  const forwarded = loopbackForwardPort !== undefined;
  if (forwarded && host !== gmailHost) throw new Error('The alternate Gmail SMTP host requires a direct connection');
  if (forwarded && (!Number.isInteger(loopbackForwardPort) || loopbackForwardPort < 1024 || loopbackForwardPort > 65535)) {
    throw new Error('Invalid Gmail loopback forwarding port');
  }
  // Google displays the app password in groups. Accept the copied display form.
  const appPassword = typeof password === 'string' && password.replaceAll(' ','');
  if (!/^[a-zA-Z0-9]{16}$/.test(appPassword || '')) throw new Error('A Gmail app password is required');

  const mode = port === 465 ? 'tls' : 'starttls';
  const route = forwarded ? 'loopback-forward' : 'direct';
  const transport = createSmtpTransport({host:forwarded ? '127.0.0.1' : host,
    port:forwarded ? loopbackForwardPort : port,mode,servername:gmailHost,user:sender,password:appPassword});
  return {
    async preflight() {
      return {...await transport.preflight(),route,mode};
    },
    async send(message) {
      if (message?.from !== sender) {
        const failure = new Error('Gmail submission sender does not match the configured account');
        failure.permanent = true;
        throw failure;
      }
      return transport.send(message);
    },
  };
}
