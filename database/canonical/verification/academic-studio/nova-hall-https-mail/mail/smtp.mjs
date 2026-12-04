import {isIP} from 'node:net';
import nodemailer from 'nodemailer';
import {normalizeMailAddress} from './mail-address.mjs';

const hostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const singleLine = value => typeof value === 'string' && value.length > 0 && value.length <= 1024 && !/[\r\n\u0000]/.test(value);

function deliveryError(error) {
  const failure = new Error('SMTP submission failed');
  failure.permanent = Number.isInteger(error?.responseCode) && error.responseCode >= 500 && error.responseCode < 600;
  return failure;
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
    auth:{user, pass:password}, disableFileAccess:true, disableUrlAccess:true,
    dnsTimeout:5000, connectionTimeout:10000, greetingTimeout:10000, socketTimeout:20000,
    logger:false, debug:false,
    tls:{servername:tlsName, minVersion:'TLSv1.2', rejectUnauthorized:true, ...(ca ? {ca} : {})},
  });

  return {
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
