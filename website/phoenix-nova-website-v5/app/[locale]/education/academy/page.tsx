import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { env } from "cloudflare:workers";
import { NovaHallEntry } from "@/components/nova-hall-entry";
import { educationAlternates } from "@/lib/education-publication";
import { approvedAoyuArtEnabled } from "@/lib/nova-hall-art";
import { novaHallLoginHref } from "@/lib/nova-hall-login";

type Props = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "zh" && locale !== "en") return {};
  const title = locale === "zh" ? "启明堂 · Nova Hall" : "Nova Hall · Phoenix Nova";
  const description = locale === "zh"
    ? "启明堂以课程、导师与 ASKWISE 学习支持，陪伴学生探索、思考与成长。"
    : "Nova Hall brings courses, tutor support and ASKWISE together for learning, exploration and growth.";
  return {
    title,
    description,
    alternates: educationAlternates(locale, "academy"),
    robots: { index: false, follow: false, nocache: true },
  };
}

export default async function NovaHallPage({ params }: Props) {
  const { locale } = await params;
  if (locale !== "zh" && locale !== "en") notFound();
  const settings = env as unknown as Record<string, unknown>;
  const loginHref = novaHallLoginHref(locale, settings.NOVA_HALL_LOGIN_ORIGIN, (await headers()).get("x-phoenix-request-origin"));
  return <NovaHallEntry locale={locale} approvedArt={await approvedAoyuArtEnabled(settings)} loginHref={loginHref} />;
}
