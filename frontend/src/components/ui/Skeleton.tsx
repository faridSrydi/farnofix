import { motion } from 'framer-motion';

/** Blok shimmer dasar ala loket.com. */
export function SkeletonBox({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

/** Skeleton kartu event landscape (rasio 9:4 sesuai EventCard). */
export function EventCardSkeleton() {
  return (
    <div className="flex h-full flex-col">
      <SkeletonBox className="aspect-[9/4] w-full rounded-xl" />
      <div className="flex flex-1 flex-col pt-3">
        <SkeletonBox className="h-3 w-1/3 rounded-md" />
        <SkeletonBox className="mt-2 h-4 w-4/5 rounded-md" />
        <SkeletonBox className="mt-1.5 h-3 w-3/5 rounded-md" />
        <div className="mt-4 border-t border-black/[0.06] pt-3">
          <SkeletonBox className="h-2.5 w-16 rounded-md" />
          <SkeletonBox className="mt-1.5 h-4 w-24 rounded-md" />
        </div>
      </div>
    </div>
  );
}

/** Skeleton grid halaman Explore. */
export function GridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
      aria-busy="true"
      aria-label="Memuat event"
    >
      {Array.from({ length: count }, (_, i) => (
        <EventCardSkeleton key={i} />
      ))}
    </motion.div>
  );
}

function SectionHeadingSkeleton({ withAction = false }: { withAction?: boolean }) {
  return (
    <div className="mb-5 flex items-center justify-between gap-4 md:mb-6">
      <div className="flex items-center gap-2.5">
        <SkeletonBox className="h-6 w-6 rounded-lg md:h-7 md:w-7" />
        <SkeletonBox className="h-5 w-44 rounded-lg md:h-6 md:w-56" />
      </div>
      {withAction && <SkeletonBox className="h-4 w-20 rounded-md" />}
    </div>
  );
}

/** Skeleton penuh halaman Beranda (Home) ala loket.com. */
export function HomeSkeleton() {
  return (
    <div className="pb-4" aria-busy="true" aria-label="Memuat beranda Farnovix">
      {/* Hero banner */}
      <div className="relative w-full overflow-hidden">
        <SkeletonBox className="aspect-[16/8] min-h-[240px] w-full md:aspect-[4/1] md:min-h-[300px]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
          <div className="h-10 w-72 rounded-xl bg-white/85 shadow-soft sm:w-96" />
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1320px] px-4 md:px-8">
        {/* Event seru untukmu */}
        <section className="mt-10">
          <SectionHeadingSkeleton />
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-4 md:gap-x-7">
            {Array.from({ length: 4 }, (_, i) => (
              <EventCardSkeleton key={i} />
            ))}
          </div>
        </section>

        {/* Lagi trending */}
        <section className="mt-16">
          <SectionHeadingSkeleton />
          <div className="grid gap-4 md:grid-cols-3">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i}>
                <SkeletonBox className="aspect-[9/4] w-full rounded-xl" />
                <SkeletonBox className="mt-3 h-4 w-3/4 rounded-md" />
                <div className="mt-2 flex items-center justify-between">
                  <SkeletonBox className="h-3 w-20 rounded-md" />
                  <SkeletonBox className="h-3.5 w-24 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Event minggu ini */}
        <section className="mt-16 grid gap-8 md:grid-cols-[360px_1fr]">
          <SkeletonBox className="hidden rounded-2xl md:block md:h-[500px]" />
          <div>
            <div className="mb-5 flex items-center justify-between">
              <div className="flex gap-2">
                <SkeletonBox className="h-9 w-24 rounded-full" />
                <SkeletonBox className="h-9 w-28 rounded-full" />
              </div>
              <SkeletonBox className="h-4 w-28 rounded-md" />
            </div>
            <SectionHeadingSkeleton />
            <div className="space-y-4">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="flex items-center gap-4 border-b border-black/[0.05] pb-4 last:border-0">
                  <SkeletonBox className="h-14 w-14 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <SkeletonBox className="h-4 w-2/3 rounded-md" />
                    <SkeletonBox className="h-3 w-1/2 rounded-md" />
                  </div>
                  <SkeletonBox className="hidden h-[60px] w-[100px] shrink-0 rounded-lg sm:block" />
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Slider banner promosi */}
        <div className="mt-12 md:mt-16">
          <SkeletonBox className="aspect-[1492/431] w-full rounded-2xl md:aspect-[3804/500]" />
        </div>

        {/* Kategori cepat */}
        <div className="mt-12 grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-6 md:grid-cols-11">
          {Array.from({ length: 11 }, (_, i) => (
            <div key={i} className="flex flex-col items-center gap-2.5">
              <SkeletonBox className="h-12 w-12 rounded-2xl" />
              <SkeletonBox className="h-2.5 w-14 rounded" />
            </div>
          ))}
        </div>

        {/* Farnovix Screen */}
        <section className="mt-16">
          <SectionHeadingSkeleton />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <SkeletonBox key={i} className={`aspect-[101/149] w-full rounded-xl ${i >= 2 ? 'hidden md:block' : ''}`} />
            ))}
          </div>
        </section>

        {/* Jelajahi kota */}
        <section className="mt-16">
          <SectionHeadingSkeleton withAction />
          <div className="flex gap-4 overflow-hidden py-4 lg:grid lg:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => (
              <SkeletonBox key={i} className="h-28 w-[76%] max-w-[260px] shrink-0 rounded-xl sm:w-[240px] lg:w-full lg:max-w-none" />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/** Skeleton halaman daftar Kategori (/categories). */
export function CategoriesSkeleton() {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Memuat kategori">
      {Array.from({ length: 9 }, (_, i) => (
        <div key={i} className="card flex items-center gap-5 p-6">
          <SkeletonBox className="h-14 w-14 shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <SkeletonBox className="h-5 w-2/5 rounded-md" />
            <SkeletonBox className="h-3.5 w-1/2 rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Skeleton halaman Detail Event (/event/:slug) dengan full-width hero banner + konten 2 kolom. */
export function EventDetailSkeleton() {
  return (
    <div className="bg-white pb-28 lg:pb-16" aria-busy="true" aria-label="Memuat detail event">
      <div className="bg-slate-100 py-8 sm:py-12">
        <div className="mx-auto max-w-[1220px] px-4 md:px-8">
          <div className="flex items-center gap-2">
            <SkeletonBox className="h-3.5 w-14 rounded-md" />
            <SkeletonBox className="h-3.5 w-20 rounded-md" />
            <SkeletonBox className="h-3.5 w-44 rounded-md" />
          </div>
          <div className="mt-6 grid items-center gap-6 lg:grid-cols-[1fr_400px] lg:gap-10">
            <div className="order-2 space-y-4 lg:order-1">
              <SkeletonBox className="h-3.5 w-24 rounded-md" />
              <SkeletonBox className="h-10 w-5/6 rounded-xl" />
              <SkeletonBox className="h-4 w-44 rounded-md" />
              <SkeletonBox className="h-4 w-32 rounded-md" />
              <SkeletonBox className="h-4 w-56 rounded-md" />
              <div className="flex gap-3 pt-1">
                <SkeletonBox className="h-6 w-20 rounded-full" />
                <SkeletonBox className="h-5 w-36 rounded-md" />
              </div>
            </div>
            <div className="order-1 lg:order-2">
              <SkeletonBox className="aspect-[16/9] w-full rounded-2xl" />
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto mt-6 max-w-[1220px] px-4 md:mt-8 md:px-8">
        <div className="grid items-start gap-8 lg:grid-cols-[1fr_400px] lg:gap-10">
          <div className="space-y-6">
            <div className="flex gap-6 border-b border-slate-200 pb-3">
              <SkeletonBox className="h-4 w-20 rounded-md" />
              <SkeletonBox className="h-4 w-16 rounded-md" />
              <SkeletonBox className="h-4 w-16 rounded-md" />
              <SkeletonBox className="h-4 w-32 rounded-md" />
            </div>
            <div className="space-y-3">
              <SkeletonBox className="h-6 w-44 rounded-lg" />
              <SkeletonBox className="h-4 w-full rounded-md" />
              <SkeletonBox className="h-4 w-11/12 rounded-md" />
              <SkeletonBox className="h-4 w-4/5 rounded-md" />
            </div>
            <div className="space-y-3 pt-2">
              <SkeletonBox className="h-6 w-36 rounded-lg" />
              <SkeletonBox className="h-32 w-full rounded-2xl" />
              <SkeletonBox className="h-32 w-full rounded-2xl" />
            </div>
          </div>

          <div className="hidden space-y-4 lg:block">
            <div className="space-y-4 rounded-2xl border border-slate-200/80 p-5">
              <SkeletonBox className="h-6 w-5/6 rounded-lg" />
              <SkeletonBox className="h-4 w-3/5 rounded-md" />
              <SkeletonBox className="h-4 w-2/5 rounded-md" />
              <SkeletonBox className="h-4 w-4/5 rounded-md" />
              <div className="flex items-center gap-3 border-t border-slate-100 pt-4">
                <SkeletonBox className="h-11 w-11 rounded-full" />
                <div className="flex-1 space-y-2">
                  <SkeletonBox className="h-4 w-3/4 rounded-md" />
                  <SkeletonBox className="h-3 w-1/3 rounded-md" />
                </div>
              </div>
            </div>
            <div className="space-y-3 rounded-2xl border border-slate-200/80 p-5">
              <div className="flex justify-between">
                <SkeletonBox className="h-4 w-28 rounded-md" />
                <SkeletonBox className="h-5 w-24 rounded-md" />
              </div>
              <SkeletonBox className="h-12 w-full rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Skeleton halaman My Ticket (/my-ticket). */
export function MyTicketSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Memuat tiket">
      <div className="flex gap-2 overflow-hidden rounded-xl bg-slate-100 p-1">
        {Array.from({ length: 4 }, (_, i) => (
          <SkeletonBox key={i} className="h-9 w-28 rounded-lg" />
        ))}
      </div>
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
          <SkeletonBox className="h-20 w-20 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex gap-2">
              <SkeletonBox className="h-5 w-16 rounded-full" />
              <SkeletonBox className="h-4 w-24 rounded-md" />
            </div>
            <SkeletonBox className="h-5 w-3/5 rounded-md" />
            <SkeletonBox className="h-3.5 w-4/5 rounded-md" />
          </div>
          <div className="flex gap-2">
            <SkeletonBox className="h-9 w-20 rounded-full" />
            <SkeletonBox className="h-9 w-24 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Skeleton halaman Creator (/creator) sesuai struktur hero, 3D coverflow, kalkulator, dan bento grid. */
export function CreatorSkeleton() {
  return (
    <div className="overflow-x-clip bg-white" aria-busy="true" aria-label="Loading Creator page">
      {/* Hero Skeleton */}
      <section className="bg-[radial-gradient(ellipse_at_top,#F8FAFF_0%,#EDF1F8_55%,#E2E8F4_100%)] pb-16 pt-10 sm:pb-24 sm:pt-14">
        <div className="container-x flex flex-col items-center text-center">
          <SkeletonBox className="h-7 w-40 rounded-full" />
          <SkeletonBox className="mt-5 h-8 w-52 rounded-lg sm:h-10 sm:w-64" />
          <SkeletonBox className="mt-3 h-10 w-full max-w-xl rounded-xl sm:h-12" />
          <SkeletonBox className="mt-3 h-5 w-72 max-w-full rounded-md sm:w-96" />

          <div className="mt-7 grid w-full max-w-lg grid-cols-2 gap-3.5 sm:gap-5">
            {Array.from({ length: 2 }, (_, i) => (
              <div key={i} className="rounded-2xl bg-white/90 px-4 py-5 shadow-soft ring-1 ring-black/[0.05]">
                <SkeletonBox className="mx-auto h-3 w-20 rounded-md" />
                <SkeletonBox className="mx-auto mt-2.5 h-8 w-24 rounded-lg" />
                <SkeletonBox className="mx-auto mt-2 h-3.5 w-28 rounded-md" />
              </div>
            ))}
          </div>

          <SkeletonBox className="mt-6 h-12 w-full max-w-lg rounded-xl" />
        </div>
      </section>

      {/* 3D Coverflow Showcase Skeleton */}
      <section className="py-14 sm:py-20">
        <div className="container-x">
          <div className="mx-auto flex max-w-xl flex-col items-center">
            <SkeletonBox className="h-8 w-3/4 rounded-xl" />
            <SkeletonBox className="mt-3 h-4 w-2/3 rounded-md" />
          </div>

          <div className="relative mx-auto mt-10 flex h-[410px] max-w-6xl items-center justify-center sm:h-[470px]">
            {/* Left flank skeleton */}
            <div className="hidden w-[290px] -translate-x-48 scale-90 overflow-hidden rounded-2xl bg-white p-0 opacity-75 shadow-md ring-1 ring-black/[0.06] md:block">
              <SkeletonBox className="h-44 w-full rounded-none" />
              <div className="space-y-2.5 p-4">
                <SkeletonBox className="h-3.5 w-full rounded-md" />
                <SkeletonBox className="h-3.5 w-4/5 rounded-md" />
                <SkeletonBox className="h-3.5 w-2/3 rounded-md" />
              </div>
            </div>

            {/* Center active skeleton */}
            <div className="relative z-20 w-[280px] overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-black/[0.08] sm:w-[340px] lg:w-[360px]">
              <SkeletonBox className="h-44 w-full rounded-none sm:h-52" />
              <div className="space-y-3 p-4 sm:p-5">
                <div className="flex justify-between">
                  <SkeletonBox className="h-3.5 w-24 rounded-md" />
                  <SkeletonBox className="h-3.5 w-14 rounded-md" />
                </div>
                <div className="flex justify-between">
                  <SkeletonBox className="h-3.5 w-24 rounded-md" />
                  <SkeletonBox className="h-3.5 w-10 rounded-md" />
                </div>
                <div className="flex justify-between">
                  <SkeletonBox className="h-3.5 w-20 rounded-md" />
                  <SkeletonBox className="h-3.5 w-20 rounded-md" />
                </div>
                <SkeletonBox className="mt-2 h-10 w-full rounded-xl" />
              </div>
            </div>

            {/* Right flank skeleton */}
            <div className="hidden w-[290px] translate-x-48 scale-90 overflow-hidden rounded-2xl bg-white p-0 opacity-75 shadow-md ring-1 ring-black/[0.06] md:block">
              <SkeletonBox className="h-44 w-full rounded-none" />
              <div className="space-y-2.5 p-4">
                <SkeletonBox className="h-3.5 w-full rounded-md" />
                <SkeletonBox className="h-3.5 w-4/5 rounded-md" />
                <SkeletonBox className="h-3.5 w-2/3 rounded-md" />
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-center gap-3">
            <SkeletonBox className="h-10 w-10 rounded-full" />
            <SkeletonBox className="h-2.5 w-24 rounded-full" />
            <SkeletonBox className="h-10 w-10 rounded-full" />
          </div>
        </div>
      </section>

      {/* Revenue Calculator Skeleton */}
      <section className="bg-slate-50/70 py-14 sm:py-20">
        <div className="container-x">
          <div className="mx-auto grid max-w-5xl items-center gap-8 lg:grid-cols-12 lg:gap-12">
            <div className="space-y-3 lg:col-span-5">
              <SkeletonBox className="h-6 w-32 rounded-full" />
              <SkeletonBox className="h-8 w-4/5 rounded-xl" />
              <SkeletonBox className="h-4 w-full rounded-md" />
              <SkeletonBox className="h-4 w-5/6 rounded-md" />
              <SkeletonBox className="mt-3 h-11 w-44 rounded-xl" />
            </div>
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-soft lg:col-span-7">
              <div className="flex justify-between">
                <SkeletonBox className="h-5 w-36 rounded-md" />
                <SkeletonBox className="h-8 w-44 rounded-xl" />
              </div>
              <div className="mt-5 grid gap-4 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
                <SkeletonBox className="h-20 w-full rounded-xl" />
                <SkeletonBox className="h-20 w-full rounded-xl" />
              </div>
              <SkeletonBox className="mt-5 h-14 w-full rounded-2xl" />
            </div>
          </div>
        </div>
      </section>

      {/* Bento Grid Skeleton */}
      <section className="py-14 sm:py-20">
        <div className="container-x">
          <div className="mx-auto max-w-6xl space-y-5">
            <div className="grid gap-5 lg:grid-cols-12">
              <SkeletonBox className="h-56 w-full rounded-3xl lg:col-span-7" />
              <SkeletonBox className="h-56 w-full rounded-3xl lg:col-span-5" />
            </div>
            <div className="grid gap-5 md:grid-cols-3">
              <SkeletonBox className="h-52 w-full rounded-3xl" />
              <SkeletonBox className="h-52 w-full rounded-3xl" />
              <SkeletonBox className="h-52 w-full rounded-3xl" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

/** Skeleton halus halaman Checkout (header + stepper + form + enlarged ticket card). */
export function CheckoutSkeleton() {
  return (
    <div className="container-x py-6 pb-20 sm:py-10" aria-busy="true" aria-label="Memuat checkout">
      <div className="mb-6 flex items-center gap-3">
        <SkeletonBox className="h-12 w-12 rounded-2xl" />
        <div className="space-y-2">
          <SkeletonBox className="h-7 w-36 rounded-lg" />
          <SkeletonBox className="h-3.5 w-64 rounded-md" />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="space-y-6 lg:col-span-7 xl:col-span-8">
          <div className="card p-5">
            <div className="flex items-center justify-between gap-3">
              {Array.from({ length: 5 }, (_, i) => (
                <div key={i} className="flex items-center gap-2">
                  <SkeletonBox className="h-7 w-7 rounded-full" />
                  <SkeletonBox className="hidden h-3.5 w-16 rounded-md sm:block" />
                </div>
              ))}
            </div>
          </div>
          <div className="card space-y-5 p-6">
            <SkeletonBox className="h-6 w-56 rounded-lg" />
            <SkeletonBox className="h-16 w-full rounded-xl" />
            <SkeletonBox className="h-16 w-full rounded-xl" />
            <SkeletonBox className="h-11 w-44 rounded-xl" />
            <div className="flex justify-between border-t border-slate-100 pt-5">
              <SkeletonBox className="h-10 w-24 rounded-xl" />
              <SkeletonBox className="h-10 w-32 rounded-xl" />
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 xl:col-span-4">
          <div className="card overflow-hidden">
            <SkeletonBox className="aspect-[16/10] w-full rounded-none" />
            <div className="space-y-2 bg-slate-50/70 px-5 py-3.5">
              <SkeletonBox className="h-3.5 w-44 rounded-md" />
              <SkeletonBox className="h-3.5 w-36 rounded-md" />
            </div>
            <div className="space-y-3 p-5">
              <div className="flex justify-between">
                <SkeletonBox className="h-3.5 w-28 rounded-md" />
                <SkeletonBox className="h-3.5 w-20 rounded-md" />
              </div>
              <div className="flex justify-between">
                <SkeletonBox className="h-3.5 w-24 rounded-md" />
                <SkeletonBox className="h-3.5 w-16 rounded-md" />
              </div>
              <SkeletonBox className="h-16 w-full rounded-2xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Skeleton halus halaman Profil Organizer (/organizers/:slug). */
export function OrganizerProfileSkeleton() {
  return (
    <div className="mx-auto max-w-[1160px] px-4 py-8 md:px-6" aria-busy="true" aria-label="Memuat profil organizer">
      <SkeletonBox className="h-52 w-full rounded-2xl sm:h-68" />
      <div className="mt-6 grid gap-6 lg:grid-cols-[260px_1fr]">
        <div className="card space-y-3 p-5">
          <SkeletonBox className="h-16 w-16 rounded-2xl" />
          <SkeletonBox className="h-5 w-40 rounded-md" />
          <SkeletonBox className="h-3.5 w-28 rounded-md" />
          <SkeletonBox className="h-3.5 w-full rounded-md" />
          <SkeletonBox className="h-3.5 w-4/5 rounded-md" />
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <EventCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Skeleton halus universal untuk seluruh halaman Dashboard (Organizer, Staff, Admin). */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Memuat dashboard">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBox className="h-7 w-52 rounded-lg" />
          <SkeletonBox className="h-4 w-72 rounded-md" />
        </div>
        <SkeletonBox className="h-9 w-36 rounded-xl" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="card space-y-3 p-5">
            <div className="flex items-center justify-between">
              <SkeletonBox className="h-3.5 w-24 rounded-md" />
              <SkeletonBox className="h-9 w-9 rounded-xl" />
            </div>
            <SkeletonBox className="h-7 w-28 rounded-lg" />
            <SkeletonBox className="h-3 w-36 rounded-md" />
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="card space-y-4 p-6 xl:col-span-2">
          <SkeletonBox className="h-5 w-40 rounded-md" />
          <SkeletonBox className="h-60 w-full rounded-xl" />
        </div>
        <div className="card space-y-4 p-6">
          <SkeletonBox className="h-5 w-36 rounded-md" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="space-y-2">
              <SkeletonBox className="h-3.5 w-3/4 rounded-md" />
              <SkeletonBox className="h-2 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Skeleton gelap halus saat memuat 3D/2D Live Architecture Studio (/arct). */
export function ArchitectureSkeleton() {
  return (
    <div
      className="relative flex h-screen w-screen flex-col justify-between overflow-hidden bg-[#040814] p-4 sm:p-6"
      aria-busy="true"
      aria-label="Memuat Arsitektur Live"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="h-9 w-36 animate-pulse rounded-full bg-slate-800/80" />
          <div className="h-9 w-24 animate-pulse rounded-full bg-slate-800/70" />
        </div>
        <div className="h-10 w-44 animate-pulse rounded-full bg-slate-800/80" />
        <div className="hidden items-center gap-2 sm:flex">
          <div className="h-9 w-24 animate-pulse rounded-full bg-slate-800/80" />
          <div className="h-9 w-16 animate-pulse rounded-full bg-slate-800/70" />
        </div>
      </div>

      <div className="my-auto flex flex-col items-center gap-4">
        <div className="grid grid-cols-3 gap-4 opacity-70">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-16 w-28 animate-pulse rounded-2xl border border-slate-700/60 bg-slate-900/80 sm:w-36" />
          ))}
        </div>
        <p className="text-xs font-medium tracking-wide text-sky-300/80">
          Memuat Live System Architecture Studio...
        </p>
      </div>

      <div className="mx-auto h-12 w-full max-w-2xl animate-pulse rounded-2xl bg-slate-800/70" />
    </div>
  );
}
