// No ticket (UI only, from the Nov 13 frontend preview). The cross mark, the same drawing as app/icon.svg.
// Decorative: the name next to it carries the meaning.
export function LogoMark() {
  return (
    <svg className="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="11" width="10" height="32" rx="3" />
      <rect y="11" width="32" height="10" rx="3" opacity=".7" />
    </svg>
  );
}
