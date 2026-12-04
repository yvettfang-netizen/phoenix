import {readFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {openCat4Practice} from './practice.mjs';

const [database, bank, ...unexpected] = process.argv.slice(2);
if (!database || !bank || ![database,bank].every(isAbsolute) || unexpected.length) {
  throw new Error('Supply absolute paths to the CAT4 database file and reviewed bank JSON');
}
process.umask(0o077);
const practice = openCat4Practice(database);
try {
  const metadata = practice.install(JSON.parse(readFileSync(bank,'utf8')));
  console.log(JSON.stringify(metadata));
} finally {
  practice.close();
}
