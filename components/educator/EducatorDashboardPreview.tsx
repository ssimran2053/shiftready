import { StateIcon, type StateIconName } from '@/components/ui/StateIcon';

export type WarningLevel = 'None' | 'Watch' | 'Alert';

export type CueFamilySummary = {
  name: string;
  level: WarningLevel;
  detail: string;
};

const iconForLevel: Record<WarningLevel, StateIconName> = {
  None: 'none',
  Watch: 'watch',
  Alert: 'alert',
};

export function EducatorDashboardPreview({
  unitName,
  warningLevel,
  warningMessage,
  cueFamilies,
}: {
  unitName: string;
  warningLevel: WarningLevel;
  warningMessage: string;
  cueFamilies: readonly CueFamilySummary[];
}) {
  return (
    <section className="dashboard-preview" aria-labelledby="unit-warning-title">
      <div className={`warning-banner warning-banner--${warningLevel.toLowerCase()}`}>
        <div className="warning-banner__icon" aria-hidden="true">
          <StateIcon name={iconForLevel[warningLevel]} />
        </div>
        <div>
          <p className="eyebrow">{unitName}</p>
          <h2 id="unit-warning-title">{warningLevel}</h2>
          <p>{warningMessage}</p>
        </div>
      </div>

      <div className="section-heading">
        <div>
          <p className="eyebrow">Group-level view</p>
          <h2>Cue families</h2>
        </div>
        <span className="group-label status-with-icon">
          <StateIcon name="group" />
          Group data only
        </span>
      </div>

      <ul className="cue-family-list">
        {cueFamilies.map((family) => (
          <li className="cue-family-card" key={family.name}>
            <div className={`level-marker level-marker--${family.level.toLowerCase()}`} aria-hidden="true">
              <StateIcon name={iconForLevel[family.level]} />
            </div>
            <div className="cue-family-card__body">
              <h3>{family.name}</h3>
              <p>{family.detail}</p>
            </div>
            <span className={`level-chip level-chip--${family.level.toLowerCase()} status-with-icon`}>
              <StateIcon name={iconForLevel[family.level]} />
              {family.level}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
