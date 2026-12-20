import { ALERT, BRAKE, IMPACT, RING, TOWER, type Frame } from "./story";

export type Sound = { update: (from: number, to: number, f: Frame) => void; close: () => void };

/** Engine, brakes, impact and phone buzz made in the browser; the warning is the Polly recording. */
export function createSound(): Sound {
  const ctx = new AudioContext();
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  const engine = ctx.createOscillator();
  engine.type = "sawtooth";
  const muffle = ctx.createBiquadFilter();
  muffle.frequency.value = 190;
  const engineGain = ctx.createGain();
  engine.connect(muffle).connect(engineGain).connect(ctx.destination);
  engine.start();

  const burst = (when: number, length: number, type: BiquadFilterType, freq: number, level: number, q = 1) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    const at = ctx.currentTime + when;
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(at);
    src.stop(at + length);
  };

  const voices = ["english", "hindi"].map((name) => new Audio(`/voice/${name}.mp3`));
  let answer = 0;
  const stopVoices = () => {
    window.clearTimeout(answer);
    voices.forEach((v) => v.pause());
  };
  const tone = (when: number, length: number, freq: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const at = ctx.currentTime + when;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.16, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length);
  };
  const [english, hindi] = voices;
  english.onended = () => void hindi.play().catch(() => {});

  return {
    update(from, to, f) {
      const crossed = (at: number) => from < at && to >= at;
      // scrolling back silences the warning; a big jump plays nothing
      if (to < ALERT) stopVoices();
      if (to < from || to - from > 3) return;
      engine.frequency.setTargetAtTime(38 + f.speed * 0.75, ctx.currentTime, 0.1);
      engineGain.gain.setTargetAtTime(f.black > 0.9 || f.shot >= 0 || f.crack > 0 ? 0 : 0.05 + f.speed * 0.001, ctx.currentTime, 0.08);
      if (crossed(BRAKE)) burst(0, IMPACT - BRAKE, "bandpass", 1900, 0.5, 14); // tyres
      if (crossed(IMPACT)) {
        burst(0, 0.9, "lowpass", 320, 1);
        burst(0.02, 0.6, "highpass", 3200, 0.55); // glass
      }
      if (crossed(TOWER + 1.2)) for (const delay of [0, 0.4, 0.8]) burst(delay, 0.2, "bandpass", 1250, 0.35, 30); // signal
      if (crossed(ALERT)) {
        // the phone rings and buzzes, then the voice speaks
        for (const delay of [0, 0.6, 1.2]) {
          burst(delay, 0.4, "bandpass", 170, 1, 6);
          tone(delay, 0.18, 988);
          tone(delay + 0.16, 0.26, 1319);
        }
        english.currentTime = 0;
        hindi.currentTime = 0;
        answer = window.setTimeout(() => void english.play().catch(() => {}), RING * 1000);
      }
    },
    close() {
      stopVoices();
      english.onended = null;
      void ctx.close();
    },
  };
}
