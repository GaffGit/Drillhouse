/** Small yellow dealer button, placed beside the BTN seat. */
export function DealerButton({ className = "" }: { className?: string }) {
  return (
    <span
      className={`flex h-4 w-4 items-center justify-center rounded-full bg-accent text-[9px] font-bold leading-none text-ink shadow shadow-black/50 ${className}`}
      title="Dealer button"
    >
      D
    </span>
  );
}
