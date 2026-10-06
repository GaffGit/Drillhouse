"use client";

/**
 * Sound effects, kept minimal (user's call): a knock for a check, chips thrown on the table for a
 * call / bet / raise. Synthesised with the Web Audio API: no audio files, no dependencies, offline.
 * Muting is a per-browser preference in localStorage. Browsers only allow audio after the user
 * has interacted with the page; sounds requested before that are silently dropped.
 */

export type SoundName = "check" | "chips" | "allin";

const KEY = "dh-sound";
const listeners = new Set<() => void>();
let ctx: AudioContext | undefined;
let master: GainNode | undefined;

export function soundEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // storage blocked: the setting just won't persist
  }
  listeners.forEach((l) => l());
}

export function onSoundSetting(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

function audio(): { ac: AudioContext; out: GainNode } | undefined {
  if (typeof window === "undefined" || !soundEnabled()) return undefined;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.6;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    if (ctx.state !== "running") return undefined;
    return { ac: ctx, out: master! };
  } catch {
    return undefined;
  }
}

/** A short burst of white noise through a filter, with a fast attack and exponential decay. */
function noiseHit(
  ac: AudioContext, out: AudioNode, at: number, dur: number,
  filter: { type: BiquadFilterType; freq: number; q: number }, vol: number,
) {
  const len = Math.ceil(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = filter.type;
  f.frequency.value = filter.freq;
  f.Q.value = filter.q;
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(out);
  src.start(at);
  src.stop(at + dur);
}

/** A decaying sine partial (the ring of a chip, the body of a knock). */
function ring(ac: AudioContext, out: AudioNode, at: number, freq: number, dur: number, vol: number, glideTo?: number) {
  const osc = ac.createOscillator();
  osc.frequency.setValueAtTime(freq, at);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, at + dur);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(out);
  osc.start(at);
  osc.stop(at + dur + 0.01);
}

/** One knuckle rap on a wooden table: a woody body thump plus a short click of contact. */
function knock(ac: AudioContext, out: AudioNode, at: number, vol: number) {
  ring(ac, out, at, 210, 0.09, vol, 140);
  noiseHit(ac, out, at, 0.05, { type: "bandpass", freq: 420, q: 3 }, vol * 0.9);
  noiseHit(ac, out, at, 0.012, { type: "highpass", freq: 2500, q: 0.7 }, vol * 0.25);
}

/** Chips tossed onto felt: a soft thud, then a few bright clacks as they settle against each other. */
function chips(ac: AudioContext, out: AudioNode, at: number, clacks: number, vol: number) {
  noiseHit(ac, out, at, 0.05, { type: "lowpass", freq: 300, q: 0.7 }, vol * 0.8);
  let t = at + 0.005;
  for (let i = 0; i < clacks; i++) {
    const v = vol * (1 - i / (clacks + 1)) * (0.7 + Math.random() * 0.3);
    const f = 3200 + Math.random() * 2200;
    noiseHit(ac, out, t, 0.012, { type: "bandpass", freq: f, q: 4 }, v);
    ring(ac, out, t, f * 0.8, 0.035, v * 0.18);
    ring(ac, out, t, f * 1.37, 0.025, v * 0.1);
    t += 0.025 + Math.random() * 0.045 * (1 - i / clacks); // bounces get closer together
  }
}

/** Play a sound now. No-op when muted or audio isn't available yet. */
export function playSound(name: SoundName) {
  const a = audio();
  if (!a) return;
  const { ac, out } = a;
  const t = ac.currentTime + 0.01;
  if (name === "check") {
    knock(ac, out, t, 0.7);
    knock(ac, out, t + 0.13, 0.55);
  } else if (name === "chips") {
    chips(ac, out, t, 4, 0.6);
  } else {
    chips(ac, out, t, 6, 0.6);
    chips(ac, out, t + 0.07, 5, 0.45);
  }
}

/** Sound for an action label as shown on the table, or none ("Fold", posting blinds, ...). */
export function actionSound(label: string): SoundName | undefined {
  const l = label.toLowerCase();
  if (l.startsWith("check")) return "check";
  if (l.includes("all-in")) return "allin";
  if (l.startsWith("call") || l.startsWith("bet") || l.startsWith("raise")) return "chips";
  return undefined;
}
