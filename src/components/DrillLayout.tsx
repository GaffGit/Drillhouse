/**
 * Drill page layout: the table on the left, a side panel on the right with everything you act
 * on (buttons, then grade + Next + chart), so nothing needs scrolling on a desktop screen. The
 * panel sticks and scrolls on its own if it is ever taller than the window. On narrow screens it
 * stacks, and `mobileBar` (e.g. the Next button) is pinned to the bottom of the screen.
 */
export function DrillLayout({ left, panel, mobileBar }: {
  left: React.ReactNode;
  panel: React.ReactNode;
  mobileBar?: React.ReactNode;
}) {
  return (
    <div className={mobileBar ? "pb-24 md:pb-0" : ""}>
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_21rem] md:items-start md:gap-5">
        <div className="min-w-0">{left}</div>
        <aside className="mt-4 space-y-3 md:sticky md:top-3 md:mt-0 md:max-h-[calc(100dvh-5.5rem)] md:overflow-y-auto md:pr-1">
          {panel}
        </aside>
      </div>
      {mobileBar && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink/95 p-3 backdrop-blur md:hidden">
          {mobileBar}
        </div>
      )}
    </div>
  );
}

/** The big primary button used for Next hand / Continue. */
export function NextButton({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-full rounded-lg bg-accent px-5 py-3 text-base font-bold text-ink shadow-lg shadow-accent/20 hover:brightness-110 disabled:opacity-50"
    >
      {children} <span className="ml-1 text-xs font-normal opacity-70">Enter</span>
    </button>
  );
}
