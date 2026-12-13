import { Link } from 'react-router-dom';

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className={`flex items-center ${light ? 'gap-2' : 'gap-1'}`} aria-label="Farnovix beranda">
      <span
        className={`relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl md:h-9 md:w-9 ${
          light ? 'bg-white p-1 shadow-soft' : ''
        }`}
      >
        <img src="/logo.png" alt="Farnovix" className="h-full w-full object-contain" />
      </span>
      <span className={`text-[19px] font-semibold tracking-tight md:text-lg ${light ? 'text-white' : 'text-slate-900'}`}>
        Farno<span className={light ? 'text-brand-200' : 'text-brand-600'}>vix</span>
      </span>
    </Link>
  );
}
