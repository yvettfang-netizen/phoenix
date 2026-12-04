import type {ComponentPropsWithoutRef} from 'react';

function workbenchHref(href: string | undefined) {
  if (!href) return href;
  const workspace = /^\/(zh|en)\/academy\/(teacher|student)$/.exec(href);
  if (workspace) return `/__pilot/${workspace[1]}/${workspace[2]}`;
  const account = /^\/(zh|en)\/account$/.exec(href);
  if (account) return `/__pilot/${account[1]}/login`;
  const education = /^\/(zh|en)\/education$/.exec(href);
  if (education) return `/${education[1]}/education/academy`;
  return href;
}

export default function WorkbenchLink({href, ...attributes}: ComponentPropsWithoutRef<'a'>) {
  return <a {...attributes} href={workbenchHref(href)}/>;
}
