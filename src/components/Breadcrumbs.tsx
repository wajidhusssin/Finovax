import { ChevronRight } from 'lucide-react';
import { PageSlug } from '../types';
import { getPathForPage } from '../utils/router';

export interface BreadcrumbItem {
  label: string;
  page?: PageSlug;
}

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  onNavigate: (page: PageSlug) => void;
}

export function Breadcrumbs({ items, onNavigate }: BreadcrumbsProps) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-[#94A3B8]">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
            {idx > 0 && (
              <ChevronRight className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />
            )}
            {item.page && !isLast ? (
              <a
                href={getPathForPage(item.page)}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.page!);
                }}
                className="hover:text-white transition-colors"
              >
                {item.label}
              </a>
            ) : (
              <span
                aria-current={isLast ? 'page' : undefined}
                className={isLast ? 'text-[#10B981] font-semibold' : ''}
              >
                {item.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
