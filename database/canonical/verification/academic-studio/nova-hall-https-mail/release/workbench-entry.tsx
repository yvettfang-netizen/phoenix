import {createRoot} from 'react-dom/client';
import {AcademyOnlineWorkspace} from './components/academy-online-workspace';
import {AcademyAssignmentWorkspace} from './components/academy-assignment-workspace';
import {AcademyReportsWorkspace} from './components/academy-reports-workspace';
import {AcademyStudentHome} from './components/academy-student-home';
import {FamilyLearningP1} from './components/family-learning-p1';
import './components/family-center-v2.css';

const mount = document.getElementById('nova-hall-workspace');
const role = mount?.dataset.workspace;
const locale = mount?.dataset.locale;

if (mount && (locale === 'zh' || locale === 'en')) {
  const workbench = role === 'guardian' ? <FamilyLearningP1 locale={locale}/> :
    role === 'student' && mount.dataset.cat4Enabled === 'true' ? <AcademyStudentHome locale={locale} approvedAoyuArt={mount.dataset.aoyuArtEnabled === 'true'}/> :
    role === 'teacher' || role === 'student' ? <>
      <AcademyOnlineWorkspace locale={locale} workspace={role}/>
      <AcademyAssignmentWorkspace locale={locale} workspace={role}/>
      {role === 'teacher' && <AcademyReportsWorkspace locale={locale}/>}
    </> : null;
  if (workbench) createRoot(mount).render(workbench);
}
