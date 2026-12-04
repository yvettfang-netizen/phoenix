import Image from "next/image";
import { AOYU_WORLD_ART } from "@/lib/nova-hall-art";
import styles from "./aoyu-world-art.module.css";

type Props = {
  enabled: boolean;
  locale: "zh" | "en";
  variant?: "hero" | "companion";
  src?: string;
};

export function AoyuWorldArt({ enabled, locale, variant = "hero", src = AOYU_WORLD_ART }: Props) {
  const label = locale === "zh" ? "鳌鱼 · 问思洲 ASKWISE" : "Aoyu · ASKWISE";
  return (
    <figure className={`${styles.artwork} ${styles[variant]}`} aria-hidden={variant === "companion" ? true : undefined} data-testid={`aoyu-art-${variant}`} data-art-enabled={enabled ? "true" : "false"}>
      {enabled ? (variant === "companion" ? (
        <div className={styles.gate1States} data-testid="aoyu-gate1-states">
          <Image src="/assets/aoyu-gate1/aoyu-boy.png" alt="" fill unoptimized sizes="72px" className={`${styles.image} ${styles.stateBoy}`} />
          <Image src="/assets/aoyu-gate1/aoyu-thinking.png" alt="" fill unoptimized sizes="72px" className={`${styles.image} ${styles.stateThinking}`} />
          <Image src="/assets/aoyu-gate1/aoyu-guiding.png" alt="" fill unoptimized sizes="72px" className={`${styles.image} ${styles.stateGuiding}`} />
          <Image src="/assets/aoyu-gate1/aoyu-celebrating.png" alt="" fill unoptimized sizes="72px" className={`${styles.image} ${styles.stateCelebrating}`} />
        </div>
      ) : (
        <Image
          src={src}
          alt={label}
          fill
          priority
          unoptimized
          sizes="(max-width: 760px) 78vw, 44vw"
          className={styles.image}
        />
      )) : (
        <div className={styles.pending} aria-label={locale === "zh" ? "鳌鱼官方原画仅在受控预览中显示" : "Official Aoyu artwork appears in controlled previews"}>
          <span aria-hidden="true" />
        </div>
      )}
    </figure>
  );
}
