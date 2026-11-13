export type StateIconName = 'alert' | 'watch' | 'none' | 'info' | 'chart' | 'group';

const paths: Record<StateIconName, React.ReactNode> = {
  alert: <path d="M12 3 2.8 19h18.4L12 3Zm0 5.2v5.6m0 3.2v.2" />,
  watch: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.2 2" />
    </>
  ),
  none: <path d="M5 12.5 9.2 17 19 7" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 10.5v6m0-9.5v.2" />
    </>
  ),
  chart: <path d="M4 19V9m5 10V5m5 14v-7m5 7V3" />,
  group: (
    <>
      <circle cx="9" cy="9" r="3" />
      <circle cx="17" cy="10" r="2.5" />
      <path d="M3.5 19c.5-3.3 2.3-5 5.5-5s5 1.7 5.5 5m.2-4.2c3.2-.5 5.1.9 5.8 4.2" />
    </>
  ),
};

export function StateIcon({ name }: { name: StateIconName }) {
  return (
    <svg className="status-icon" viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
