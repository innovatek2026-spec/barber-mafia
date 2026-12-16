import { Gift } from "lucide-react";
// Tarjeta de sellos: N circles, the filled ones are the realizadas since the last free cut.
export type StampInfo = { every: number; count: number; due: boolean } | null;

export function StampCard({ stamps, title = "Tu tarjeta de sellos", compact = false }: { stamps: StampInfo; title?: string; compact?: boolean }) {
  if (!stamps || !(stamps.every > 0)) return null;
  const filled = Math.min(stamps.count, stamps.every);
  const left = Math.max(0, stamps.every - stamps.count);
  return (
    <div className={`stamps ${compact ? "compact" : ""} ${stamps.due ? "due" : ""}`} aria-label={`${title}: ${filled} de ${stamps.every}`}>
      <div className="stamps-head"><strong>{title}</strong><span>{stamps.due ? "¡Tu próximo corte es gratis!" : `Te ${left === 1 ? "falta 1 corte" : `faltan ${left} cortes`} para uno gratis`}</span></div>
      <div className="stamps-row">
        {Array.from({ length: stamps.every }, (_, i) => <i key={i} className={i < filled ? "on" : ""} aria-hidden="true">{i < filled ? "✂" : ""}</i>)}
        <b className={stamps.due ? "on" : ""} aria-hidden="true"><Gift size={15} /></b>
      </div>
      {!compact && <small>Cada {stamps.every} cortes, 1 gratis.</small>}
    </div>
  );
}
