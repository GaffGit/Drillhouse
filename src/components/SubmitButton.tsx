"use client";

import { useFormStatus } from "react-dom";

const STYLES = {
  primary: "bg-accent font-semibold text-ink hover:brightness-110",
  secondary: "border border-line hover:bg-panel",
};

/** Submit button for server-action forms; disables itself while the action runs. */
export function SubmitButton({ children, variant = "primary" }: { children: React.ReactNode; variant?: keyof typeof STYLES }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`${STYLES[variant]} rounded-md px-4 py-2 text-sm disabled:opacity-50`}>
      {pending ? "Starting…" : children}
    </button>
  );
}
