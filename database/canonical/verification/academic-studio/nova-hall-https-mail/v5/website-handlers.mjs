import {registerHooks} from 'node:module';
import {join,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

export async function loadWebsiteHandlers(checkout) {
  const website = pathToFileURL(join(checkout,'website/phoenix-nova-website-v5/lib') + sep);
  const askwise = pathToFileURL(join(checkout,'askwise/askwise-learning-engine/src/lib/engine') + sep);
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const parent = context.parentURL;
      if ((parent?.startsWith(website.href) || parent?.startsWith(askwise.href)) &&
          /^\.\/[a-z0-9-]+$/.test(specifier)) {
        return next(`${specifier}.ts`, context);
      }
      return next(specifier, context);
    },
  });
  try {
    const {handleAcademyPilot} = await import(new URL('academy-pilot-request.ts',website));
    const {handleFamilyLearningPilot} = await import(new URL('family-learning.ts',website));
    const {suggestTeacherFeedback} = await import(new URL('teacher-feedback.ts',askwise));
    return {handleAcademyPilot,handleFamilyLearningPilot,suggestFeedback:suggestTeacherFeedback};
  } finally {
    hook.deregister();
  }
}
