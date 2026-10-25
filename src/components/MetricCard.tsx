import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

interface MetricCardProps {
  label: string;
  value: string;
  unit?: string;
  change: string;
  positive?: boolean;
  icon: LucideIcon;
  iconClassName: string;
}

export function MetricCard({
  label,
  value,
  unit,
  change,
  positive = true,
  icon: Icon,
  iconClassName,
}: MetricCardProps) {
  const ChangeIcon = positive ? ArrowDownRight : ArrowUpRight;

  return (
    <article className="metric-card">
      <div className="flex items-start justify-between">
        <div className={`metric-icon ${iconClassName}`}>
          <Icon size={17} strokeWidth={1.8} />
        </div>
        <span className={`metric-change ${positive ? "text-mint" : "text-coral"}`}>
          <ChangeIcon size={13} />
          {change}
        </span>
      </div>
      <p className="mt-5 text-[11px] font-medium uppercase tracking-[0.13em] text-slate-500">
        {label}
      </p>
      <p className="mt-1 font-mono text-[25px] font-semibold tracking-tight text-slate-100">
        {value}
        {unit && <span className="ml-1 text-sm font-normal text-slate-500">{unit}</span>}
      </p>
    </article>
  );
}
