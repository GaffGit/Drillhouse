"use client";

import { useSyncExternalStore } from "react";
import { onSoundSetting, playSound, setSoundEnabled, soundEnabled } from "./sound";

/** Header switch for sound effects (remembered in this browser). */
export function SoundToggle() {
  const on = useSyncExternalStore(onSoundSetting, soundEnabled, () => true);
  return (
    <button
      type="button"
      onClick={() => {
        setSoundEnabled(!on);
        if (!on) playSound("chips");
      }}
      aria-pressed={on}
      title={on ? "Sound on: click to mute" : "Sound off: click to unmute"}
      className="ml-auto rounded-md border border-line px-2 py-1 text-sm text-muted hover:text-text"
    >
      {on ? "🔊 Sound" : "🔇 Muted"}
    </button>
  );
}
