const channels = new Map([['teacher','STAFF'],['student','STUDENT'],['guardian','FAMILY']]);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

const identityKey = value => typeof value === 'string' && value.length > 0 && value.length <= 500 &&
  value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);

export function createNovaHallActorResolver({binderPool}) {
  if (typeof binderPool?.query !== 'function') throw new Error('Nova Hall requires an authorized context binder pool');
  return async ({issuer,subject}) => {
    if (!identityKey(issuer) || !identityKey(subject)) return null;
    const {rows} = await binderPool.query(
      'SELECT principal_id,person_id,channel,family_id,workspace FROM auth.resolve_novahall_actor($1,$2)',
      [issuer,subject],
    );
    if (rows.length !== 1) return null;
    const {principal_id:principalId,person_id:personId,channel,family_id:familyId,workspace} = rows[0];
    if (!channels.has(workspace) || channels.get(workspace) !== channel ||
        !uuid.test(principalId) || !uuid.test(personId) ||
        (channel === 'FAMILY' ? !uuid.test(familyId) : familyId !== null)) return null;
    return {principalId,personId,channel,familyId,workspace};
  };
}
