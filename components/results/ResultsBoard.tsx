'use client';

// Ticket B5 (REQ-FUNC-035, 036; shows REQ-FUNC-028, 029). Diagnostic cards (at most two), the item list
// with missed critical items first, and the chart. Selecting an item highlights its chart line; selecting
// a chart line highlights its items. Its props are page data: it takes only ResultsView and ChartLineView
// fields, which hold nothing of a held item (lib/results.ts).
import { useState, type ReactNode } from 'react';
import { fhirBadgeText, lineNumberLabel } from '@/components/chart/ChartView';
import type { ResultCard, ResultItemView, ResultsView } from '@/lib/results';
import type { ChartLineView } from '@/lib/scenarios';
import {
  ACUITY_NOTE,
  ANALYSIS_OMITTED,
  blockedSentence,
  CARD_ACUITY,
  CARD_CRITICAL_MISSED,
  CARDS_HEADING,
  CHART_HEADING,
  CHART_HINT,
  CRITICAL,
  dependentsNote,
  ITEMS_HEADING,
  lineButtonLabel,
  lineItemsNote,
  MODEL_COMMENT,
  SBAR_LABEL,
  VERDICT_LABEL,
  YOU_SAID,
} from './labels';

const TONE: Record<ResultItemView['verdict'], string> = {
  covered: 'covered',
  partial: 'partial',
  missed: 'missed',
  blocked_by_unrecognized_cue: 'neutral',
};

const reveal = (id: string) => {
  if (typeof document === 'undefined') return;
  document.getElementById(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
};

function LineButton({ lineNo, selected, onSelect }: { lineNo: number; selected: boolean; onSelect: (lineNo: number, from: 'item') => void }) {
  return (
    <button type="button" className="results-line-button" aria-pressed={selected} onClick={() => onSelect(lineNo, 'item')}>
      {lineButtonLabel(lineNo)}
    </button>
  );
}

function DiagnosticCard({ card, selected, onSelect }: { card: ResultCard; selected: number | null; onSelect: (lineNo: number, from: 'item') => void }) {
  if (card.kind === 'acuity') {
    return (
      <article className="results-card">
        <p className="eyebrow">{CARD_ACUITY}</p>
        <p>{ACUITY_NOTE}</p>
      </article>
    );
  }
  return (
    <article className="results-card">
      <p className="eyebrow">
        {card.kind === 'analysis_omitted' ? ANALYSIS_OMITTED : CARD_CRITICAL_MISSED} · {SBAR_LABEL[card.sbarSection]}
      </p>
      <h3>{card.label}</h3>
      {card.kind === 'critical_missed' && card.analysisOmitted ? <p className="results-badge">{ANALYSIS_OMITTED}</p> : null}
      {card.dependents > 0 ? <p>{dependentsNote(card.dependents)}</p> : null}
      {card.lineNo !== null ? <LineButton lineNo={card.lineNo} selected={selected === card.lineNo} onSelect={onSelect} /> : null}
    </article>
  );
}

function FeedbackItem({ item, selected, onSelect }: { item: ResultItemView; selected: number | null; onSelect: (lineNo: number, from: 'item') => void }) {
  const highlighted = item.lineNo !== null && selected === item.lineNo;
  return (
    <li id={`result-item-${item.id}`} className={`results-item results-item--${TONE[item.verdict]}${highlighted ? ' is-highlighted' : ''}`}>
      <p className="results-item__meta">
        <span className={`results-verdict results-verdict--${TONE[item.verdict]}`}>{VERDICT_LABEL[item.verdict]}</span>
        {item.critical ? <span className="results-tag">{CRITICAL}</span> : null}
        <span className="results-tag">{SBAR_LABEL[item.sbarSection]}</span>
      </p>
      <h3>{item.label}</h3>
      {item.analysisOmitted ? <p className="results-badge">{ANALYSIS_OMITTED}</p> : null}
      {item.blocked ? <p>{blockedSentence(item.blockedByLabel)}</p> : null}
      {item.quote !== null ? (
        <p className="results-quote">
          <span className="results-quote__label">{YOU_SAID}:</span> <q>{item.quote}</q>
        </p>
      ) : null}
      {item.comment !== null ? (
        <p className="results-comment">
          <span className="results-quote__label">{MODEL_COMMENT}:</span> {item.comment}
        </p>
      ) : null}
      {item.lineNo !== null ? <LineButton lineNo={item.lineNo} selected={highlighted} onSelect={onSelect} /> : null}
    </li>
  );
}

export function ResultsBoard({ view, lines, children }: { view: ResultsView; lines: readonly ChartLineView[]; children?: ReactNode }) {
  const [selected, setSelected] = useState<number | null>(null);
  const itemsByLine = new Map<number, ResultItemView[]>();
  for (const item of view.items) {
    if (item.lineNo === null) continue;
    itemsByLine.set(item.lineNo, [...(itemsByLine.get(item.lineNo) ?? []), item]);
  }

  const select = (lineNo: number, from: 'item' | 'chart') => {
    const next = selected === lineNo ? null : lineNo;
    setSelected(next);
    if (next === null) return;
    if (from === 'item') reveal(`result-line-${lineNo}`);
    else {
      const first = itemsByLine.get(lineNo)?.[0];
      if (first) reveal(`result-item-${first.id}`);
    }
  };

  return (
    <>
      {view.cards.length > 0 ? (
        <section className="results-cards" aria-labelledby="results-cards-title">
          <h2 id="results-cards-title">{CARDS_HEADING}</h2>
          <div className="results-card-grid">
            {view.cards.map((card, i) => (
              <DiagnosticCard key={i} card={card} selected={selected} onSelect={select} />
            ))}
          </div>
        </section>
      ) : null}

      <section className="results-items" aria-labelledby="results-items-title">
        <h2 id="results-items-title">{ITEMS_HEADING}</h2>
        <ul className="results-item-list">
          {view.items.map((item) => (
            <FeedbackItem key={item.id} item={item} selected={selected} onSelect={select} />
          ))}
        </ul>
      </section>

      {children}

      <section className="results-chart" aria-labelledby="results-chart-title">
        <h2 id="results-chart-title">{CHART_HEADING}</h2>
        <p className="muted-text">{CHART_HINT}</p>
        <ul className="chart-lines">
          {lines.map((line) => {
            const linked = itemsByLine.get(line.lineNo);
            const highlighted = selected === line.lineNo;
            return (
              <li key={line.lineNo} id={`result-line-${line.lineNo}`} className={`chart-line${highlighted ? ' is-highlighted' : ''}`}>
                <span className="chart-line__number">{lineNumberLabel(line.lineNo)}</span>
                <span className="chart-line__label">
                  <span className="chart-line__section">{line.section}</span>
                  <span>{line.label}</span>
                </span>
                <span className="chart-line__value">
                  <span>{line.value}</span>
                  {line.fhirRef ? <span className="fhir-badge">{fhirBadgeText(line.fhirRef, line.loincCode)}</span> : null}
                  {linked ? (
                    <button type="button" className="results-line-button" aria-pressed={highlighted} onClick={() => select(line.lineNo, 'chart')}>
                      {lineItemsNote(linked.length)}
                    </button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
