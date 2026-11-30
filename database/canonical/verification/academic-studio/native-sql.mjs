import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const [port,database,manifest]=process.argv.slice(2);
assert.match(port,/^\d+$/);
assert(['postgres','phoenix_canonical_dev','phoenix_academy_recovery'].includes(database));
const {Client}=createRequire(manifest)('pg');
const client=new Client({
  host:'127.0.0.1', port:Number(port), database,
  user:'phoenix_bootstrap', password:process.env.PGPASSWORD,
  connectionTimeoutMillis:5000, statement_timeout:30000,
});
try {
  await client.connect();
  const result=await client.query({text:readFileSync(0,'utf8'), rowMode:'array',
    types:{getTypeParser:()=>value=>value}});
  for(const {rows} of Array.isArray(result)?result:[result]){
    for(const row of rows)console.log(row.join('|'));
  }
} catch(error) {
  console.error(error.code??'SQL',String(error.message).replaceAll(process.env.PGPASSWORD,'[REDACTED]'));
  process.exitCode=1;
} finally {
  await client.end().catch(()=>{});
}
