import {
  Activity, Hammer, Mic, Mountain, Music, Sparkles, Store, Theater, Trophy,
  type LucideIcon,
} from 'lucide-react';
import type { CategoryId } from '../types';

export const CATEGORY_ICON: Record<CategoryId, LucideIcon> = {
  musik: Music,
  pameran: Store,
  teater: Theater,
  olahraga: Activity,
  wisata: Mountain,
  talkshow: Mic,
  workshop: Hammer,
  kompetisi: Trophy,
  lainnya: Sparkles,
};
