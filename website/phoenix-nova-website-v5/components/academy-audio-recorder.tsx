"use client";

import {useEffect, useRef, useState} from "react";

type Capture = {
  audio?:AudioContext;
  stream?:MediaStream;
  recorder?:AudioWorkletNode;
  samples:Int16Array[];
  length:number;
  timeout?:ReturnType<typeof setTimeout>;
};

function release(capture:Capture) {
  clearTimeout(capture.timeout);
  capture.stream?.getTracks().forEach(track => track.stop());
  capture.recorder?.port.close();
  if (capture.audio && capture.audio.state !== "closed") {
    void capture.audio.close().catch(() => {});
  }
}

function recordingFile({samples,length,audio}:Capture) {
  if (!audio || length === 0) return null;
  const wave = new ArrayBuffer(44 + length * 2);
  const data = new DataView(wave);
  const label = (offset:number, value:string) => {
    for (let index = 0; index < value.length; index++) data.setUint8(offset + index, value.charCodeAt(index));
  };
  label(0,"RIFF");
  data.setUint32(4,wave.byteLength-8,true);
  label(8,"WAVE");
  label(12,"fmt ");
  data.setUint32(16,16,true);
  data.setUint16(20,1,true);
  data.setUint16(22,1,true);
  data.setUint32(24,audio.sampleRate,true);
  data.setUint32(28,audio.sampleRate*2,true);
  data.setUint16(32,2,true);
  data.setUint16(34,16,true);
  label(36,"data");
  data.setUint32(40,length*2,true);
  let offset = 44;
  for (const block of samples) {
    for (const sample of block) {
      data.setInt16(offset,sample,true);
      offset += 2;
    }
  }
  return new File([wave],"speaking-recording.wav",{type:"audio/wav"});
}

export function AcademyAudioRecorder({locale,disabled,onRecording,onActivityChange}:{
  locale:"zh"|"en"; disabled?:boolean; onRecording:(file:File)=>void;
  onActivityChange:(active:boolean)=>void;
}) {
  const current = useRef<Capture|null>(null);
  const [phase,setPhase] = useState<"idle"|"starting"|"recording"|"stopping">("idle");
  const [notice,setNotice] = useState<"unavailable"|"failed"|"empty"|"limit">();
  const en = locale === "en";

  useEffect(() => () => {
    const capture = current.current;
    current.current = null;
    if (capture) {
      release(capture);
      onActivityChange(false);
    }
  },[onActivityChange]);

  function clear(capture:Capture) {
    if (current.current !== capture) return false;
    current.current = null;
    release(capture);
    setPhase("idle");
    onActivityChange(false);
    return true;
  }

  async function start() {
    if (disabled || current.current) return;
    setNotice(undefined);
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode) {
      setNotice("unavailable");
      return;
    }
    const capture:Capture = {samples:[],length:0};
    current.current = capture;
    setPhase("starting");
    onActivityChange(true);
    try {
      const audio = new AudioContext({sampleRate:16000});
      capture.audio = audio;
      // Request access and resume the audio context during the button gesture.
      const mic = navigator.mediaDevices.getUserMedia({audio:{channelCount:1},video:false}).then(stream => {
        if (current.current !== capture) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        capture.stream = stream;
      });
      await Promise.all([mic,audio.resume()]);
      if (current.current !== capture || !capture.stream) return;
      if (!audio.audioWorklet || audio.sampleRate < 8000 || audio.sampleRate > 48000) throw Error();
      await audio.audioWorklet.addModule("/academy/pcm-recorder.js");
      if (current.current !== capture) return;
      const node = new AudioWorkletNode(audio,"academy-pcm-recorder",{channelCount:1,channelCountMode:"explicit"});
      capture.recorder = node;
      node.onprocessorerror = () => {
        if (clear(capture)) setNotice("failed");
      };
      node.port.onmessage = ({data}) => {
        if (current.current !== capture) return;
        if (data?.samples instanceof Int16Array) {
          if (capture.length + data.samples.length > audio.sampleRate * 60) {
            if (clear(capture)) setNotice("failed");
            return;
          }
          capture.samples.push(data.samples);
          capture.length += data.samples.length;
        }
        if (data?.done !== true) return;
        const file = recordingFile(capture);
        if (!clear(capture)) return;
        if (file) {
          onRecording(file);
          if (data.limitReached === true) setNotice("limit");
        } else setNotice("empty");
      };
      for (const track of capture.stream.getTracks()) track.addEventListener("ended",() => {
        if (clear(capture)) setNotice("failed");
      },{once:true});
      audio.createMediaStreamSource(capture.stream).connect(node);
      // The worklet writes no output, so the microphone cannot play through speakers.
      node.connect(audio.destination);
      setPhase("recording");
    } catch {
      if (clear(capture)) setNotice("failed");
    }
  }

  function stop() {
    const capture = current.current;
    if (!capture) return;
    if (!capture.recorder) {
      clear(capture);
      return;
    }
    setPhase("stopping");
    capture.recorder.port.postMessage("stop");
    capture.timeout = setTimeout(() => {
      if (clear(capture)) setNotice("failed");
    },1500);
  }

  return <div>
    {phase === "idle" ? <button type="button" disabled={disabled} onClick={() => void start()}>
      {en ? "Start recording" : "开始录音"}
    </button> : <button type="button" disabled={phase === "stopping"} onClick={stop}>
      {phase === "starting" ? (en ? "Cancel recording" : "取消录音") : (en ? "Stop recording" : "停止录音")}
    </button>}
    {phase === "recording" && <p role="status">{en ? "Recording, up to 60 seconds." : "正在录音，最长 60 秒。"}</p>}
    {notice === "unavailable" && <p role="alert">{en ? "Recording is unavailable in this browser. You can attach a WAV file." : "此浏览器无法录音。你可以上传 WAV 文件。"}</p>}
    {notice === "failed" && <p role="alert">{en ? "Recording could not be saved. Check microphone access and try again." : "录音未能保存。请检查麦克风权限后重试。"}</p>}
    {notice === "empty" && <p role="alert">{en ? "No audio was recorded. Try again." : "没有录到音频，请重试。"}</p>}
    {notice === "limit" && <p role="status">{en ? "Recording stopped at 60 seconds." : "录音达到 60 秒，已停止。"}</p>}
  </div>;
}
