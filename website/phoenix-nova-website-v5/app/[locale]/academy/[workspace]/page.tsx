import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { env } from "cloudflare:workers";
import { SiteFooter, SiteHeader } from "@/components/v5-site";
import { RealmVisualBanner } from "@/components/four-realms-v21";
import { realmVisualEnabled, realmArtEnabled } from "@/lib/four-realms-v21";
import { AcademyOnlineWorkspace, type AcademyWorkspace } from "@/components/academy-online-workspace";
import { AcademyAssignmentWorkspace } from "@/components/academy-assignment-workspace";
import { familyP1Auth, familyP1Enabled, readCustomerSession } from "@/lib/family-p1-session";

type Props = { params: Promise<{ locale: string; workspace: string }> };

export const dynamic = "force-dynamic";

const copy = {
  zh: {
    teacherTitle: "启明堂｜教师工作区",
    studentTitle: "启明堂｜学生工作区",
    teacherDescription: "在现有凤启家序边界内，管理已获授权班级的线上课堂安排。",
    studentDescription: "使用已获授权的课堂编号进入线上课堂。",
  },
  en: {
    teacherTitle: "Nova Hall | Teacher Workspace",
    studentTitle: "Nova Hall | Student Workspace",
    teacherDescription: "Manage online lesson arrangements for authorised classes within the existing Family OS boundary.",
    studentDescription: "Use an authorised lesson reference to enter an online class.",
  },
} as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, workspace } = await params;
  if ((locale !== "zh" && locale !== "en") || (workspace !== "teacher" && workspace !== "student")) return {};
  const text = copy[locale];
  const teacher = workspace === "teacher";
  return {
    title: teacher ? text.teacherTitle : text.studentTitle,
    description: teacher ? text.teacherDescription : text.studentDescription,
    robots: { index: false, follow: false, nocache: true },
  };
}

export default async function AcademyWorkspacePage({ params }: Props) {
  const { locale, workspace } = await params;
  if (locale !== "zh" && locale !== "en") notFound();
  if (workspace !== "teacher" && workspace !== "student") notFound();

  const settings = env as unknown as Record<string, unknown>;
  if (!familyP1Enabled(settings, process.env.NODE_ENV) || settings.ACADEMY_PILOT_ENABLED !== "true") notFound();
  const config = familyP1Auth(settings);
  if (!config) notFound();
  try {
    const session = await readCustomerSession(
      new Request(`${config.origin}/api/customer-auth/session`, { headers: await headers() }),
      config,
      { touch: false },
    );
    if (!session) redirect(`/${locale}/account`);
  } catch {
    redirect(`/${locale}/account`);
  }

  return (
    <div>
      <SiteHeader locale={locale} page="education" appearance="v3" />
      <main>
        {realmVisualEnabled(settings)&&<div style={{maxWidth:1100,margin:"20px auto",padding:"0 16px"}}><RealmVisualBanner locale={locale} realm="hall" approvedArt={realmArtEnabled(settings)}/></div>}
        <AcademyOnlineWorkspace locale={locale} workspace={workspace as AcademyWorkspace} />
        <AcademyAssignmentWorkspace locale={locale} workspace={workspace as AcademyWorkspace} />
      </main>
      <SiteFooter locale={locale} appearance="v3" consultationPath="/education#consultation" />
    </div>
  );
}
