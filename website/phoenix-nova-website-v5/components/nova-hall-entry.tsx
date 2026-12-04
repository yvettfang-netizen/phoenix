import { SiteFooter, SiteHeader, type Locale } from "@/components/v5-site";
import { AoyuWorldArt } from "@/components/aoyu-world-art";
import styles from "./nova-hall-entry.module.css";

export function NovaHallEntry({ locale, approvedArt, loginHref }: { locale: Locale; approvedArt: boolean; loginHref?: string }) {
  const zh = locale === "zh";
  const t = (cn: string, en: string) => zh ? cn : en;

  return (
    <div className={styles.page} lang={zh ? "zh-Hans" : "en"} data-nova-hall-entry>
      <SiteHeader locale={locale} page="education" appearance="v3" />
      <main>
        <section className={styles.hero} aria-labelledby="nova-hall-title">
          <div className={styles.heroInner}>
            <div className={styles.heroCopy}>
              <p className={styles.brand}>PHOENIX NOVA™</p>
              <p className={styles.kicker}>{t("启明堂 · NOVA HALL", "NOVA HALL · PHOENIX NOVA™")}</p>
              <h1 id="nova-hall-title">{t("启明堂", "Nova Hall")}</h1>
              <p className={styles.guardian}>{t("鳌鱼 · 问思洲 ASKWISE", "Aoyu · ASKWISE")}</p>
              <p className={styles.lead}>{t("在探索中学习，在思考中成长。", "Learn through exploration. Grow through reflection.")}</p>
              <p className={styles.description}>{t(
                "以课程与导师支持为基础，陪伴学生理解问题、练习表达，并在持续学习中建立自己的节奏。",
                "Courses, tutor support and ASKWISE help learners understand questions, practise expression and build a steady rhythm for learning."
              )}</p>
              <ul className={styles.values} aria-label={t("启明堂学习体验", "Nova Hall learning experience")}>
                {["教育", "探索", "思考", "成长"].map((item, index) => (
                  <li key={item}>
                    <span>0{index + 1}</span>
                    {t(item, ["LEARN", "EXPLORE", "REFLECT", "GROW"][index])}
                  </li>
                ))}
              </ul>
            </div>
            <div className={styles.heroVisual}>
              <AoyuWorldArt enabled={approvedArt} locale={locale} />
              {approvedArt && <p className={styles.artCaption}>{t("鳌鱼守护问思之旅", "Aoyu accompanies a journey of inquiry")}</p>}
            </div>
          </div>
        </section>

        <section className={styles.entry} id="nova-hall-access" aria-labelledby="entry-title" data-testid="nova-hall-access">
          <div className={styles.entryIntro}>
            <p className={styles.sectionKicker}>WELCOME TO NOVA HALL</p>
            <h2 id="entry-title">{t("欢迎进入启明堂", "Welcome to Nova Hall")}</h2>
            <p>{t("使用 Phoenix Core 统一身份，按账号权限进入对应的工作台。", "Sign in with Phoenix Core to reach the workspace authorised for your account.")}</p>
          </div>

          <div className={styles.accessGrid}>
            <section className={`${styles.accessCard} ${styles.accountCard}`} aria-labelledby="account-title">
              <p className={styles.cardKicker}>{t("统一账户", "UNIFIED ACCOUNT")}</p>
              <h3 id="account-title">{loginHref ? t("启明堂登录", "Nova Hall sign-in") : t("登录即将开放", "Sign-in opening soon")}</h3>
              {loginHref ? (
                <a className={styles.loginButton} href={loginHref} referrerPolicy="no-referrer" data-testid="nova-hall-login">{t("统一账户登录", "Sign in with Phoenix Nova")}</a>
              ) : (
                <>
                  <button className={styles.loginButton} type="button" disabled aria-describedby="login-status" data-testid="nova-hall-login" data-state="coming-soon">
                    {t("统一账户登录", "Sign in with Phoenix Nova")}
                  </button>
                  <p className={styles.loginStatus} id="login-status" role="status">{t("登录入口待接通", "Sign-in is not connected yet")}</p>
                </>
              )}
            </section>

            <article className={styles.accessCard} data-testid="nova-hall-student-access">
              <p className={styles.cardKicker}>STUDENT</p>
              <h3>{t("学生学习空间", "Student learning space")}</h3>
              <p>{t("沿用现有 ASKWISE 作答、课程与恢复能力。", "Uses the existing ASKWISE answers, courses and recovery capabilities.")}</p>
              <span className={styles.roleStatus}>{loginHref ? t("按个人学习权限进入", "Access follows your learning permissions") : t("服务端授权接通后开放", "Opens after server-side authorization is connected")}</span>
            </article>

            <article className={styles.accessCard} data-testid="nova-hall-teacher-access">
              <p className={styles.cardKicker}>TEACHER</p>
              <h3>{t("教师工作空间", "Teacher workspace")}</h3>
              <p>{t("沿用现有授权教师工作区与发布边界。", "Uses the existing authorized teacher workspace and publishing boundaries.")}</p>
              <span className={styles.roleStatus}>{loginHref ? t("使用获授权的教师账号", "Use an authorised teacher account") : t("服务端授权接通后开放", "Opens after server-side authorization is connected")}</span>
            </article>
          </div>
          <p className={styles.boundaryNote}>{t("学生与教师入口不会绕过现有会话、Core Principal 或权限检查。", "Student and teacher access continues to use the existing session, Core Principal and permission checks.")}</p>
        </section>
      </main>
      <SiteFooter locale={locale} appearance="v3" consultationPath="/education#consultation" />
    </div>
  );
}
