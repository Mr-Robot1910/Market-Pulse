const SPINNER_SIZES = {
  sm: 'h-4 w-4 border-2',
  md: 'h-7 w-7 border-2',
  lg: 'h-10 w-10 border-[3px]',
};

/**
 * Reusable loading spinner with inline and full-container modes.
 */
export default function Loader({
  size = 'md',
  label = 'Loading...',
  fullScreen = false,
  className = '',
}) {
  const spinnerSize = SPINNER_SIZES[size] || SPINNER_SIZES.md;

  const content = (
    <div
      className={`flex flex-col items-center justify-center gap-2.5 text-slate-500 ${className}`}
      role="status"
      aria-live="polite"
    >
      <div
        className={`animate-spin rounded-full border-slate-300 border-t-amber-500 ${spinnerSize}`}
      />
      {label && <span className="text-xs font-medium">{label}</span>}
    </div>
  );

  if (fullScreen) {
    return (
      <div className="flex min-h-[60vh] w-full items-center justify-center">
        {content}
      </div>
    );
  }

  return content;
}
