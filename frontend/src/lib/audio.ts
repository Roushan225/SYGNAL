// Road sound made in the browser (no audio files). Browsers only allow sound after a click or tap,
// so this starts from the "Drive with sound" button, never from scrolling.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let lowpass: BiquadFilterNode | null = null;
let on = false;

function brownNoise(c: AudioContext) {
  const len = c.sampleRate * 4;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    last = (last + 0.02 * w) / 1.02;
    d[i] = last * 3.5;
  }
  return buf;
}

export function soundOn() {
  return on;
}

export async function toggleSound(): Promise<boolean> {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0;
    lowpass = ctx.createBiquadFilter();
    lowpass.type = "lowpass";
    lowpass.frequency.value = 260;
    const noise = ctx.createBufferSource();
    noise.buffer = brownNoise(ctx);
    noise.loop = true;
    const engine = ctx.createOscillator();
    engine.type = "sawtooth";
    engine.frequency.value = 48;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.018;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = "lowpass";
    engineFilter.frequency.value = 140;
    noise.connect(lowpass).connect(master).connect(ctx.destination);
    engine.connect(engineFilter).connect(engineGain).connect(master);
    noise.start();
    engine.start();
  }
  if (ctx.state === "suspended") await ctx.resume();
  on = !on;
  if (!on && typeof speechSynthesis !== "undefined") {
    speechSynthesis.cancel();
  }
  master!.gain.cancelScheduledValues(ctx.currentTime);
  master!.gain.linearRampToValueAtTime(on ? 0.5 : 0, ctx.currentTime + 0.6);
  return on;
}

// speed 0..1, from how fast the visitor is scrolling
export function setSpeed(speed: number) {
  if (!ctx || !lowpass || !master || !on) return;
  const t = ctx.currentTime;
  lowpass.frequency.setTargetAtTime(220 + speed * 520, t, 0.2);
  master.gain.setTargetAtTime(0.35 + speed * 0.35, t, 0.3);
}

// Alert chime for the phone notification. Plays only if the visitor turned sound on.
export function chime() {
  if (!ctx || !on) return;
  const t = ctx.currentTime;
  [880, 1174.7, 880].forEach((f, i) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.type = "sine";
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t + i * 0.18);
    g.gain.linearRampToValueAtTime(0.28, t + i * 0.18 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.18 + 0.5);
    o.connect(g).connect(ctx!.destination);
    o.start(t + i * 0.18);
    o.stop(t + i * 0.18 + 0.55);
  });
}

// Spoken alert, English then Hindi, with the browser's own voices (simulated; the plan is Amazon Polly).
export function speakAlert() {
  if (!soundOn() || typeof speechSynthesis === "undefined") return;
  speechSynthesis.cancel();
  const say = (text: string, lang: string) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 0.95;
    speechSynthesis.speak(u);
  };
  say("Stopped traffic ahead. Slow down now.", "en-IN");
  say("आगे ट्रैफिक रुका हुआ है। धीरे चलिए।", "hi-IN");
}
