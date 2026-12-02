"use client";
import { useSyncExternalStore } from "react";
import type { RealmLocale } from "@/lib/four-realms-v21";
import styles from "./four-realms-v21.module.css";
// Disable navigation until client handlers are attached. Not an authorization gate.
const subscribe=()=>()=>{};
const clientSnapshot=()=>true;
const serverSnapshot=()=>false;
export function IdentityJourneyEntry({locale,onRenewal,onResidence,available}:{locale:RealmLocale;onRenewal:()=>void;onResidence:()=>void;available:boolean}){
 const zh=locale==="zh";
 const interactive=useSyncExternalStore(subscribe,clientSnapshot,serverSnapshot);
 return <section className={styles.journey} aria-labelledby="realm-identity-title" data-identity-journey-ready={interactive?"true":"false"}><p className={styles.eyebrow}>IDENTITY JOURNEY · HARMONY</p><h2 id="realm-identity-title">{zh?"我的身份 · 七年旅程":"My identity · seven-year journey"}</h2><p>{zh?"身份启程、续签准备、居留记录、永居资格复核。实际节点以获授权记录为准，不代表法定续签周期或自动获永居。":"Start, renewal, residence records and eligibility review. Actual milestones depend on authorized evidence; no fixed renewal cycle or automatic permanent residency is implied."}</p><div className={styles.actions}><button className={styles.action} type="button" disabled={!interactive} onClick={onRenewal}>{zh?"查看续签记录":"Review stay dates"}</button><button className={styles.action} type="button" disabled={!interactive} onClick={onResidence}>{zh?"查看七年居留":"Review residence"}</button></div>{!available&&<p role="status" className={styles.pending}>{zh?"实际身份资料待授权接入":"Authorized identity records pending"}</p>}</section>;
}
