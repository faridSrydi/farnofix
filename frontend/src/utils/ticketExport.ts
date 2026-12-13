import { buildQrMatrix } from '../components/ui/QrCode';
import type { Attendee, EventItem, Transaction } from '../types';

export interface TicketCardLabels {
  paidBadge: string;
  orderCode: string;
  ticketTier: string;
  attendee: string;
  ticketNo: string;
  orderedAt: string;
  status: string;
  valid: string;
  checkedIn: string;
}

/** Data satu kartu E-Ticket (satu tiket = satu QR), identik dengan kartu yang tampil di modal web. */
export interface TicketCardInput {
  tx: Transaction;
  event: EventItem;
  /** `null` hanya jika data tiket belum termuat; QR fallback memakai kode pesanan. */
  ticket: Attendee | null;
  index: number;
  total: number;
  dateFormatted: string;
  orderedAtFormatted: string;
  labels: TicketCardLabels;
}

const FONT_SANS = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncate(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) out = out.slice(0, -1);
  return `${out.trimEnd()}…`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (lines.length === maxLines - 1) {
        current = `${current} ${words.slice(i).join(' ')}`;
        break;
      }
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines).map((l) => truncate(ctx, l, maxWidth));
}

function loadCorsImage(url: string, timeoutMs = 3000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (img: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(img);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

/**
 * Merender SATU kartu E-Ticket ke canvas (2x resolusi) dengan tata letak yang sama
 * persis dengan kartu E-Ticket di modal web (header event + grid detail + QR).
 */
export async function renderTicketCanvas(input: TicketCardInput): Promise<HTMLCanvasElement> {
  const { tx, event, ticket, index, total, dateFormatted, orderedAtFormatted, labels } = input;

  const SCALE = 2;
  const OUTER = 20;
  const CARD_W = 600;
  const CANVAS_W = CARD_W + OUTER * 2;
  const PAD = 20;

  // Ukur judul untuk menentukan tinggi header
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) throw new Error('Canvas 2D context unavailable');
  measure.font = `600 20px ${FONT_SANS}`;
  const titleLines = wrap(measure, event.title, CARD_W - PAD * 2, 2);

  const HEADER_H = PAD + 22 + 4 + titleLines.length * 28 + 4 + 20 + 20 + PAD;
  const QR_SIZE = 130;
  const BODY_H = PAD + QR_SIZE + 8 + 16 + PAD;
  const CARD_H = HEADER_H + BODY_H;
  const CANVAS_H = CARD_H + OUTER * 2;

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W * SCALE;
  canvas.height = CANVAS_H * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = 'top';

  // Latar putih seperti modal web
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  const cx = OUTER;
  const cy = OUTER;

  // ── Header (clip ke sudut membulat kartu) ──
  ctx.save();
  roundRectPath(ctx, cx, cy, CARD_W, CARD_H, 16);
  ctx.clip();

  const grad = ctx.createLinearGradient(cx, cy, cx + CARD_W, cy + HEADER_H);
  grad.addColorStop(0, event.posterFrom || '#1d4ed8');
  grad.addColorStop(1, event.posterTo || '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(cx, cy, CARD_W, HEADER_H);

  if (event.posterImage) {
    const img = await loadCorsImage(event.posterImage);
    if (img && img.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx, cy, CARD_W, HEADER_H);
      ctx.clip();
      const s = Math.max(CARD_W / img.naturalWidth, HEADER_H / img.naturalHeight);
      const dw = img.naturalWidth * s;
      const dh = img.naturalHeight * s;
      ctx.globalAlpha = 0.35;
      ctx.drawImage(img, cx + (CARD_W - dw) / 2, cy + (HEADER_H - dh) / 2, dw, dh);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
    ctx.fillRect(cx, cy, CARD_W, HEADER_H);
  }

  const tx0 = cx + PAD;
  let ty = cy + PAD;

  // Kota + badge status "Paid"
  ctx.font = `600 12px ${FONT_SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  const cityText = (event.city || '').toUpperCase().split('').join('\u200A');
  ctx.fillText(cityText, tx0, ty + 5);

  ctx.font = `600 12px ${FONT_SANS}`;
  const badgeW = ctx.measureText(labels.paidBadge).width + 20;
  roundRectPath(ctx, cx + CARD_W - PAD - badgeW, ty, badgeW, 22, 11);
  ctx.fillStyle = '#ecfdf5';
  ctx.fill();
  ctx.fillStyle = '#047857';
  ctx.fillText(labels.paidBadge, cx + CARD_W - PAD - badgeW + 10, ty + 5);
  ty += 22 + 4;

  // Judul
  ctx.font = `600 20px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  titleLines.forEach((line, i) => ctx.fillText(line, tx0, ty + i * 28 + 3));
  ty += titleLines.length * 28 + 4;

  // Tanggal - jam, venue
  ctx.font = `400 14px ${FONT_SANS}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fillText(truncate(ctx, `${dateFormatted} - ${event.time}`, CARD_W - PAD * 2), tx0, ty + 2);
  ty += 20;
  ctx.fillText(truncate(ctx, event.venue, CARD_W - PAD * 2), tx0, ty + 2);

  // ── Body ──
  const bodyY = cy + HEADER_H;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx, bodyY, CARD_W, BODY_H);

  const qrX = cx + CARD_W - PAD - QR_SIZE;
  const qrY = bodyY + PAD;
  const gridW = qrX - tx0 - 24;
  const colW = (gridW - 12) / 2;

  const statusText = ticket?.checkedIn ? labels.checkedIn : labels.valid;
  const fields: { label: string; value: string; mono?: boolean; color?: string }[] = [
    { label: labels.orderCode, value: tx.code, mono: true },
    { label: labels.ticketTier, value: ticket?.ticketName || tx.ticketName },
    { label: labels.attendee, value: ticket?.name || tx.buyerName },
    { label: labels.ticketNo, value: `${index + 1} / ${total}` },
    { label: labels.orderedAt, value: orderedAtFormatted },
    { label: labels.status, value: statusText, color: ticket?.checkedIn ? '#b45309' : '#047857' },
  ];

  fields.forEach((f, i) => {
    const fx = tx0 + (i % 2) * (colW + 12);
    const fy = bodyY + PAD + Math.floor(i / 2) * (40 + 12);
    ctx.font = `400 14px ${FONT_SANS}`;
    ctx.fillStyle = '#64748b';
    ctx.fillText(truncate(ctx, f.label, colW), fx, fy + 2);
    ctx.font = f.mono ? `600 14px ${FONT_MONO}` : `600 14px ${FONT_SANS}`;
    ctx.fillStyle = f.color ?? '#0f172a';
    ctx.fillText(truncate(ctx, f.value, colW), fx, fy + 22);
  });

  // QR ISO/IEC 18004 dengan quiet zone 4 modul agar 100% bisa dipindai kamera / Staff Scanner
  const qrValue = ticket?.qrPayload ?? ticket?.ticketCode ?? tx.code;
  const matrix = buildQrMatrix(qrValue);
  const quiet = 4;
  const totalModules = matrix.length + quiet * 2;
  const cell = QR_SIZE / totalModules;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qrX, qrY, QR_SIZE, QR_SIZE);
  ctx.fillStyle = '#0f172a';
  matrix.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) {
        ctx.fillRect(
          qrX + (x + quiet) * cell,
          qrY + (y + quiet) * cell,
          cell + 0.35,
          cell + 0.35,
        );
      }
    }),
  );

  ctx.font = `400 11px ${FONT_MONO}`;
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.fillText(truncate(ctx, ticket?.ticketCode ?? tx.code, QR_SIZE + 24), qrX + QR_SIZE / 2, qrY + QR_SIZE + 8);
  ctx.textAlign = 'left';

  ctx.restore();

  // Border kartu (border border-slate-200 rounded-2xl)
  roundRectPath(ctx, cx + 0.5, cy + 0.5, CARD_W - 1, CARD_H - 1, 16);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.stroke();

  return canvas;
}

function triggerDownload(href: string, filename: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function ticketFilename(input: TicketCardInput): string {
  const code = (input.ticket?.ticketCode ?? input.tx.code).replace(/[^A-Za-z0-9_-]/g, '');
  return `farnovix-ticket-${code || 'eticket'}.png`;
}

/** Mengunduh satu kartu E-Ticket sebagai PNG. */
export async function downloadTicketImage(input: TicketCardInput): Promise<void> {
  const canvas = await renderTicketCanvas(input);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png', 1));
  if (blob) {
    const url = URL.createObjectURL(blob);
    triggerDownload(url, ticketFilename(input));
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } else {
    triggerDownload(canvas.toDataURL('image/png'), ticketFilename(input));
  }
}

/** Mengunduh semua tiket (1 file PNG per tiket) berurutan agar tidak diblokir browser. */
export async function downloadAllTicketImages(inputs: TicketCardInput[]): Promise<void> {
  for (let i = 0; i < inputs.length; i++) {
    await downloadTicketImage(inputs[i]);
    if (i < inputs.length - 1) await new Promise((r) => window.setTimeout(r, 450));
  }
}

/**
 * Mencetak HANYA kartu E-Ticket (satu per tiket), bukan seluruh halaman web.
 * Kontainer cetak diisolasi lewat `@media print` di index.css.
 */
export async function printTickets(inputs: TicketCardInput[]): Promise<void> {
  const canvases: HTMLCanvasElement[] = [];
  for (const input of inputs) canvases.push(await renderTicketCanvas(input));

  document.getElementById('farnovix-print-ticket-root')?.remove();
  const root = document.createElement('div');
  root.id = 'farnovix-print-ticket-root';

  const imgs = canvases.map((c, i) => {
    const img = document.createElement('img');
    img.src = c.toDataURL('image/png');
    img.alt = `Farnovix E-Ticket ${i + 1}`;
    root.appendChild(img);
    return img;
  });
  document.body.appendChild(root);

  await Promise.all(
    imgs.map((img) =>
      typeof img.decode === 'function'
        ? img.decode().catch(() => undefined)
        : new Promise<void>((resolve) => {
            if (img.complete) resolve();
            else {
              img.onload = () => resolve();
              img.onerror = () => resolve();
            }
          }),
    ),
  );

  document.body.classList.add('farnovix-printing-ticket');

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove('farnovix-printing-ticket');
    root.remove();
    window.removeEventListener('afterprint', cleanup);
    window.removeEventListener('focus', onFocus);
  };
  const onFocus = () => window.setTimeout(cleanup, 400);
  window.addEventListener('afterprint', cleanup);
  window.addEventListener('focus', onFocus);

  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  window.print();
}
