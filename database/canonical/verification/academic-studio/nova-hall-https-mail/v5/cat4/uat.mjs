import {cat4WorkspaceLink, createCat4Handler} from './browser.mjs';
import {openCat4Practice} from './practice.mjs';

const origin = 'https://uat.phoenixnova.com.cn';
const cohortId = '01930000-0000-7000-8000-000000000053';
const members = {teacher:'real-teacher',student:'real-student'};

export function openUatCat4(databasePath) {
  const practice = openCat4Practice(databasePath);
  return {
    forCore(core) {
      return createCat4Handler({origin, practice, cohortId, members, async resolveUser(request) {
        const cookie = request.headers.get('cookie');
        if (!cookie) return null;
        const session = await core.handleAuth(new Request(origin+'/core-pilot/session',{headers:{cookie}}));
        if (!session.ok) throw new Error('Could not verify the UAT role');
        return (await session.json()).user;
      }});
    },
    workspaceLink(path,workspace) {
      if (workspace === 'student' && !practice.studentStatus(cohortId).activeVersion) return '';
      return cat4WorkspaceLink(path,workspace);
    },
    close:() => practice.close(),
  };
}
