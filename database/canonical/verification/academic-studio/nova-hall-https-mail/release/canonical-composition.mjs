import assert from 'node:assert/strict';
import {constants} from 'node:fs';
import {lstat,open,realpath} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import pg from 'pg';
import {createIsolatedAcademyMediaStore} from '../../../../forward-candidates/academic-studio/runtime/academy-media-store.mjs';
import {createNovaHallActorResolver} from '../v5/nova-hall-actor.mjs';

const {Pool} = pg;
const identifier = /^[a-z][a-z0-9_]{0,62}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const actorSignature = 'auth.resolve_novahall_actor(text,text)';

async function readPrivateFile(path,maxBytes) {
  assert(typeof path === 'string' && isAbsolute(path),'an absolute private file is required');
  const file = await open(path,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const stat = await file.stat();
    assert(stat.isFile() && stat.size > 0 && stat.size <= maxBytes,'invalid private file');
    if (process.platform !== 'win32') assert.equal(stat.mode & 0o077,0,'private file permissions are required');
    const bytes = Buffer.alloc(stat.size);
    const {bytesRead} = await file.read(bytes,0,bytes.length,0);
    assert.equal(bytesRead,bytes.length,'private file changed during the read');
    return bytes.toString('utf8');
  } finally {
    await file.close();
  }
}

async function privateDirectory(path) {
  assert(typeof path === 'string' && isAbsolute(path),'an absolute private directory is required');
  const stat = await lstat(path);
  assert(stat.isDirectory(),'private directory must be a real directory');
  if (process.platform !== 'win32') {
    assert.equal(stat.mode & 0o077,0,'private directory permissions are required');
    assert.equal(stat.uid,process.getuid(),'private directory must belong to the V5 service account');
  }
  return realpath(path);
}

async function createGuideResolver(directory) {
  const root = await privateDirectory(directory);
  return async ({classId,courseVersionId}) => {
    if (!uuid.test(classId ?? '') || !uuid.test(courseVersionId ?? '')) return undefined;
    const path = join(root,`${classId.toLowerCase()}_${courseVersionId.toLowerCase()}.json`);
    try {
      return JSON.parse(await readPrivateFile(path,256 * 1024));
    } catch (error) {
      if (error?.code === 'ENOENT') return undefined;
      throw error;
    }
  };
}

async function credentials(value) {
  assert(identifier.test(value?.user ?? ''),'invalid PostgreSQL login role');
  const password = (await readPrivateFile(value.passwordFile,1024)).trim();
  assert(password.length > 0 && !/[\r\n\u0000]/.test(password),'invalid PostgreSQL password file');
  return {user:value.user,password};
}

function canonicalPool(options,role) {
  const pool = new Pool({...options,options:`-c role=${role}`});
  pool.on('error',() => console.error('Nova Hall Canonical idle connection closed.'));
  return pool;
}

async function verifyActorPermissions(appPool,binderPool) {
  const query = `SELECT
    has_function_privilege(current_user,to_regprocedure($1),'EXECUTE') AS active_allowed,
    has_function_privilege(session_user,to_regprocedure($1),'EXECUTE') AS login_allowed`;
  const [app,binder] = await Promise.all([appPool.query(query,[actorSignature]),binderPool.query(query,[actorSignature])]);
  assert(app.rows[0]?.active_allowed === false && app.rows[0]?.login_allowed === false &&
    binder.rows[0]?.active_allowed === true,'ACADEMY_RUNTIME_ACTOR_PERMISSIONS_INVALID');
}

export async function connectNovaHall({configFile} = {}) {
  const config = JSON.parse(await readPrivateFile(configFile,64 * 1024));
  const database = config.database;
  assert(identifier.test(database?.name ?? '') && typeof database.socketDirectory === 'string' &&
    isAbsolute(database.socketDirectory) && Number.isInteger(database.port) &&
    database.port > 0 && database.port <= 65535,'invalid local Canonical database settings');

  const [app,binder,mediaDirectory,resolveLesson09TeacherGuide] = await Promise.all([
    credentials(config.app),credentials(config.binder),
    privateDirectory(config.mediaDirectory),createGuideResolver(config.guideDirectory),
  ]);
  assert.notEqual(app.user,binder.user,'Canonical app and binder require separate logins');
  const mediaStore = await createIsolatedAcademyMediaStore(mediaDirectory);
  const options = {host:database.socketDirectory,port:database.port,database:database.name,max:4,
    connectionTimeoutMillis:5000,statement_timeout:15000,application_name:'novahall-v5'};
  const appPool = canonicalPool({...options,...app},'phoenix_canonical_app');
  const binderPool = canonicalPool({...options,...binder},'phoenix_canonical_context_binder');
  const close = async () => { await Promise.all([appPool.end(),binderPool.end()]); };
  try {
    await verifyActorPermissions(appPool,binderPool);
    const resolveActor = createNovaHallActorResolver({binderPool});
    return {appPool,binderPool,resolveActor,mediaStore,resolveLesson09TeacherGuide,close};
  } catch (error) {
    await close();
    throw error;
  }
}
