class AcademyPcmRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.limit = sampleRate * 60;
    this.remaining = this.limit;
    this.chunk = new Int16Array(4096);
    this.used = 0;
    this.done = false;
    this.port.onmessage = event => {
      if (event.data === "stop") this.finish();
    };
  }

  flush() {
    if (this.used === 0) return;
    const samples = this.chunk.slice(0, this.used);
    this.port.postMessage({samples}, [samples.buffer]);
    this.used = 0;
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.flush();
    this.port.postMessage({done:true, limitReached:this.remaining === 0});
  }

  process(inputs) {
    if (this.done) return false;
    const mono = inputs[0]?.[0];
    if (!mono) return true;
    const length = Math.min(mono.length, this.remaining);
    for (let index = 0; index < length; index++) {
      const sample = Math.max(-1, Math.min(1, mono[index]));
      this.chunk[this.used++] = sample < 0 ? sample * 32768 : sample * 32767;
      if (this.used === this.chunk.length) this.flush();
    }
    this.remaining -= length;
    if (this.remaining === 0) this.finish();
    return !this.done;
  }
}

registerProcessor("academy-pcm-recorder", AcademyPcmRecorder);
