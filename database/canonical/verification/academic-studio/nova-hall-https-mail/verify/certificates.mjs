import {execFileSync} from 'node:child_process';
import {X509Certificate, createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

export function createVerificationCertificates(openssl, directory, {coreDns} = {}) {
  const run = (...arguments_) => execFileSync(openssl, arguments_, {cwd:directory, windowsHide:true, stdio:'pipe'});
  const caConfig = `[req]
prompt = no
distinguished_name = name
x509_extensions = ca
[name]
commonName = Nova Hall temporary verification CA
[ca]
basicConstraints = critical, CA:true, pathlen:0
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
`;
  writeFileSync(join(directory, 'ca.cnf'), caConfig, {mode:0o600});
  run('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-sha256',
    '-config', 'ca.cnf', '-keyout', 'ca.key', '-out', 'ca.pem');

  const caPath = join(directory, 'ca.pem');
  const ca = readFileSync(caPath);
  const issue = (name, dns, ip) => {
    const san = [dns && `DNS:${dns}`, ip && `IP:${ip}`].filter(Boolean).join(',');
    const config = `[req]
prompt = no
distinguished_name = name
[name]
commonName = ${dns ?? ip}
[leaf]
basicConstraints = critical, CA:false
keyUsage = critical, digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = ${san}
authorityKeyIdentifier = keyid, issuer
subjectKeyIdentifier = hash
`;
    writeFileSync(join(directory, `${name}.cnf`), config, {mode:0o600});
    run('req', '-new', '-newkey', 'rsa:2048', '-nodes', '-sha256', '-config', `${name}.cnf`,
      '-keyout', `${name}.key`, '-out', `${name}.csr`);
    run('x509', '-req', '-in', `${name}.csr`, '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial',
      '-days', '2', '-sha256', '-extfile', `${name}.cnf`, '-extensions', 'leaf', '-out', `${name}.pem`);
    const cert = readFileSync(join(directory, `${name}.pem`));
    const key = readFileSync(join(directory, `${name}.key`));
    const spki = new X509Certificate(cert).publicKey.export({type:'spki',format:'der'});
    return {key, cert, ca, pin:createHash('sha256').update(spki).digest('base64')};
  };
  return {ca, caPath, core:issue('core', coreDns, coreDns ? null : '127.0.0.1'), v5:issue('v5', 'localhost', null),
    mail:issue('mail', 'localhost', null)};
}
