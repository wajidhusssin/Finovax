import {
  Briefcase,
  Car,
  CreditCard,
  Home,
  Landmark,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { ProductCategorySlug } from '../types';

interface CategoryIconProps {
  slug: ProductCategorySlug;
  className?: string;
}

export function CategoryIcon({ slug, className = 'w-5 h-5' }: CategoryIconProps) {
  switch (slug) {
    case 'credit-cards':
      return <CreditCard className={className} aria-hidden="true" />;
    case 'personal-loans':
      return <Wallet className={className} aria-hidden="true" />;
    case 'business-loans':
      return <Briefcase className={className} aria-hidden="true" />;
    case 'mortgages':
      return <Home className={className} aria-hidden="true" />;
    case 'auto-loans':
      return <Car className={className} aria-hidden="true" />;
    case 'insurance':
      return <ShieldCheck className={className} aria-hidden="true" />;
    case 'credit-building':
      return <TrendingUp className={className} aria-hidden="true" />;
    case 'banking-savings':
      return <Landmark className={className} aria-hidden="true" />;
  }
}
