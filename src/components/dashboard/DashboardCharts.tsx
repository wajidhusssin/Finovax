import { useState } from 'react';
import { PRODUCT_CATEGORIES } from '../../data/categories';
import { DemoTrafficPoint, ManagedOffer } from '../../types/dashboard';

interface PerformanceChartProps {
  data: DemoTrafficPoint[];
}

export function DemoPerformanceChart({ data }: PerformanceChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="fintech-card p-6 space-y-5 h-full flex flex-col justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-[#10243A]">
            Traffic &amp; Conversion Performance
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Real performance telemetry from recorded affiliate clicks and conversions
          </p>
        </div>
        <div className="py-12 px-4 text-center space-y-3 bg-slate-50/80 rounded-2xl border border-slate-200/80">
          <p className="text-sm font-semibold text-[#10243A]">No real activity yet.</p>
          <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
            Your performance statistics will appear here when genuine data is recorded.
          </p>
        </div>
      </div>
    );
  }

  const maxClicks = Math.max(...data.map((d) => d.clicks), 100);

  return (
    <div className="fintech-card p-6 space-y-5 h-full flex flex-col justify-between">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#10243A]">
            Traffic &amp; Conversion Performance
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Real performance telemetry from recorded affiliate clicks and conversions
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#10243A]" aria-hidden="true" />
            <span>Clicks</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" aria-hidden="true" />
            <span>Conversions</span>
          </span>
        </div>
      </div>

      <div className="relative pt-4">
        <div className="relative grid grid-cols-6 gap-3 sm:gap-5 items-end h-52 border-b border-slate-200 pb-3 px-2">
          {/* Subtle fintech horizontal reference gridlines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-2 top-0 bottom-3 flex flex-col justify-between"
          >
            <div className="border-t border-dashed border-slate-200/70" />
            <div className="border-t border-dashed border-slate-200/70" />
            <div className="border-t border-dashed border-slate-200/70" />
            <div />
          </div>

          {data.map((point, index) => {
            const clickHeightPct = Math.max(12, Math.round((point.clicks / maxClicks) * 100));
            const convHeightPct = Math.max(8, Math.round((point.conversions / 12) * 100));
            const isHovered = hoveredIndex === index;

            return (
              <div
                key={point.label}
                onMouseEnter={() => setHoveredIndex(index)}
                onMouseLeave={() => setHoveredIndex(null)}
                className="relative z-10 flex flex-col items-center justify-end h-full group"
              >
                {isHovered && (
                  <div className="absolute -top-12 left-1/2 -translate-x-1/2 z-20 bg-[#10243A] text-white text-[11px] rounded-lg px-2.5 py-1.5 whitespace-nowrap shadow-lg ring-1 ring-[#10B981]/30 pointer-events-none font-mono tabular-nums">
                    {point.label}: {point.clicks} clicks · {point.conversions} conv.
                  </div>
                )}

                <div className="w-full flex items-end justify-center gap-1.5 h-full">
                  <div
                    style={{ height: `${clickHeightPct}%` }}
                    className="w-4 sm:w-6 rounded-t-md bg-[#10243A] group-hover:bg-[#1A3858] transition-all duration-150"
                    aria-label={`${point.label} clicks: ${point.clicks}`}
                  />
                  <div
                    style={{ height: `${convHeightPct}%` }}
                    className="w-3 sm:w-4 rounded-t-md bg-[#10B981] group-hover:bg-[#059669] transition-all duration-150"
                    aria-label={`${point.label} conversions: ${point.conversions}`}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-6 gap-3 sm:gap-5 pt-2.5 px-2 text-center">
          {data.map((point) => (
            <div key={point.label} className="space-y-0.5">
              <p className="text-xs font-semibold text-[#10243A]">{point.label}</p>
              <p className="text-[11px] font-mono text-slate-500 tabular-nums">{point.clicks}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface CategoryDistributionChartProps {
  offers: ManagedOffer[];
}

export function CategoryOffersChart({ offers }: CategoryDistributionChartProps) {
  const counts = PRODUCT_CATEGORIES.map((cat) => {
    const total = offers.filter((o) => o.categorySlug === cat.slug).length;
    const active = offers.filter((o) => o.categorySlug === cat.slug && o.status === 'Active').length;
    return {
      slug: cat.slug,
      label: cat.shortTitle,
      total,
      active,
    };
  });

  const maxTotal = Math.max(...counts.map((c) => c.total), 1);

  return (
    <div className="fintech-card p-6 space-y-5 h-full">
      <div>
        <h2 className="font-display text-base font-bold text-[#10243A]">
          Managed Offers by Category (Local Data)
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Reflects your live saved offer catalog across all 8 verticals
        </p>
      </div>

      <div className="space-y-3.5">
        {counts.map((item) => {
          const widthPct = item.total === 0 ? 0 : Math.max(8, Math.round((item.total / maxTotal) * 100));
          return (
            <div key={item.slug} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#10243A]">{item.label}</span>
                <span className="font-mono text-slate-600 tabular-nums">
                  {item.active} active / {item.total} total
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  style={{ width: `${widthPct}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-[#059669] to-[#10B981] transition-all duration-200"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
