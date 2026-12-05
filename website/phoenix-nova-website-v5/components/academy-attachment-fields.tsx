"use client";

import {useEffect, useRef, useState} from "react";
import {AcademyAudioRecorder} from "./academy-audio-recorder";

type Locale = "zh" | "en";
type Media = {attemptId:string; mediaType:string; submittedAt:string};

export function MediaAccess({locale,attemptId,mediaType}: Omit<Media,"submittedAt"> & {locale:Locale}) {
  const src = `/api/academy/attempts/media?attemptId=${encodeURIComponent(attemptId)}`;
  const en = locale==="en";
  const audio = mediaType==="audio/wav";
  return <div>
    {audio && <audio controls preload="none" src={src} aria-label={en ? "Submitted speaking recording" : "已提交的口语录音"}/>}
    <a href={src} download>{audio ? (en ? "Download recording" : "下载录音") : (en ? "Download attachment" : "下载附件")}</a>
  </div>;
}

export function StudentMediaHistory({locale,assignmentId}: {locale:Locale; assignmentId:string}) {
  const [attachments,setAttachments] = useState<Media[]>([]);
  const [failed,setFailed] = useState(false);
  const en = locale==="en";
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({assignmentId});
    void fetch(`/api/academy/assignments/media?${query}`,{signal:controller.signal,cache:"no-store",credentials:"same-origin"})
      .then(async response => {
        if (!response.ok) throw Error();
        const result = await response.json();
        if (!controller.signal.aborted) setAttachments(result.attachments);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  },[assignmentId]);
  if (failed) return <p role="alert">{en ? "Attachments could not be loaded." : "附件暂时无法读取。"}</p>;
  if (!attachments.length) return null;
  return <section aria-label={en ? "Submitted attachments" : "已提交的附件"}>
    <h3>{en ? "Submitted attachments" : "已提交的附件"}</h3>
    <ul>{attachments.map(entry => <li key={entry.attemptId}>
      <time dateTime={entry.submittedAt}>{new Date(entry.submittedAt).toLocaleString(locale)}</time>
      <MediaAccess locale={locale} attemptId={entry.attemptId} mediaType={entry.mediaType}/>
    </li>)}</ul>
  </section>;
}

export function AttachmentFields({locale,disabled,recording,file,onChange,onActivityChange}: {
  locale:Locale; disabled:boolean; recording:boolean; file:File|null;
  onChange:(file:File|null)=>void; onActivityChange:(active:boolean)=>void;
}) {
  const en = locale==="en";
  const preview = useRef<HTMLAudioElement>(null);
  const audioFile = file && ["audio/wav","audio/x-wav"].includes(file.type) ? file : null;
  useEffect(() => {
    const player = preview.current;
    if (!audioFile || !player) return;
    const url = URL.createObjectURL(audioFile);
    player.src = url;
    return () => URL.revokeObjectURL(url);
  },[audioFile]);
  return <fieldset disabled={disabled}>
    <legend>{en ? "Recording or image attachment" : "录音或图片附件"}</legend>
    <AcademyAudioRecorder locale={locale} disabled={disabled} onRecording={onChange} onActivityChange={onActivityChange}/>
    <label>{en ? "Choose WAV, PNG or JPEG" : "选择 WAV、PNG 或 JPEG"}
      <input type="file" disabled={recording} accept="audio/wav,audio/x-wav,.wav,image/png,image/jpeg" onChange={event => {
        const next = event.currentTarget.files?.[0];
        if (next) onChange(next);
        event.currentTarget.value = "";
      }}/>
    </label>
    {file && <>
      <p style={{overflowWrap:"anywhere"}}>{file.name}</p>
      {audioFile && <audio ref={preview} controls preload="metadata" aria-label={en ? "Recording preview" : "录音预览"}/>}
      <button type="button" disabled={recording} onClick={() => onChange(null)}>{en ? "Remove attachment" : "移除附件"}</button>
    </>}
  </fieldset>;
}
