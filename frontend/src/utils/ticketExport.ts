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
  scanHint?: string;
}

/** Data satu kartu E-Ticket (1 tiket = 1 QR portrait), identik antara web, PNG unduhan, dan cetak. */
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

/** Pola geometris chevron/shield biru Farnovix (identik dengan banner CTA utama di Home). */
export const FARNOVIX_BLUE_PATTERN_CSS = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80' fill='none'><g stroke='rgba(147, 197, 253, 0.28)' stroke-width='1.5' stroke-linecap='square'><path d='M40 80V34L20 16M40 34L60 16'/><path d='M30 80V40L10 22M50 80V40L70 22'/><path d='M0 40L20 58V80M80 40L60 58V80'/><path d='M0 24L28 48M80 24L52 48'/><path d='M20 0L40 18L60 0'/><path d='M0 6L14 18M80 6L66 18'/></g></svg>`,
)}")`;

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

/** Menggambar pola garis geometris Farnovix (80×80 tile) langsung secara vektor di canvas. */
function drawFarnovixBlueHeader(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Gradasi biru royal Farnovix (identik dengan banner CTA Home)
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, '#1D4ED8');
  grad.addColorStop(1, '#1E3A8A');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Soft radial sky glow kanan atas & bawah tengah
  const glow1 = ctx.createRadialGradient(x + w - 24, y + 10, 10, x + w - 24, y + 10, 170);
  glow1.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
  glow1.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = glow1;
  ctx.fillRect(x, y, w, h);

  // Tile pola geometris chevron/shield 76×76
  const tile = 76;
  const s = tile / 80;
  ctx.strokeStyle = 'rgba(147, 197, 253, 0.26)';
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'square';

  const drawSeg = (ox: number, oy: number, pts: [number, number][]) => {
    ctx.beginPath();
    ctx.moveTo(ox + pts[0][0] * s, oy + pts[0][1] * s);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(ox + pts[i][0] * s, oy + pts[i][1] * s);
    }
    ctx.stroke();
  };

  for (let ty = y - tile; ty < y + h + tile; ty += tile) {
    for (let tx = x - tile; tx < x + w + tile; tx += tile) {
      drawSeg(tx, ty, [[40, 80], [40, 34], [20, 16]]);
      drawSeg(tx, ty, [[40, 34], [60, 16]]);
      drawSeg(tx, ty, [[30, 80], [30, 40], [10, 22]]);
      drawSeg(tx, ty, [[50, 80], [50, 40], [70, 22]]);
      drawSeg(tx, ty, [[0, 40], [20, 58], [20, 80]]);
      drawSeg(tx, ty, [[80, 40], [60, 58], [60, 80]]);
      drawSeg(tx, ty, [[0, 24], [28, 48]]);
      drawSeg(tx, ty, [[80, 24], [52, 48]]);
      drawSeg(tx, ty, [[20, 0], [40, 18], [60, 0]]);
      drawSeg(tx, ty, [[0, 6], [14, 18]]);
      drawSeg(tx, ty, [[80, 6], [66, 18]]);
    }
  }

  ctx.restore();
}

/**
 * Merender SATU kartu E-Ticket bergaya PORTRAIT beresolusi tinggi (2x Retina)
 * dengan header biru berpola Farnovix, detail 2 kolom di tengah, dan QR besar di bawah.
 */
export async function renderTicketCanvas(input: TicketCardInput): Promise<HTMLCanvasElement> {
  const { tx, event, ticket, index, total, dateFormatted, orderedAtFormatted, labels } = input;

  const SCALE = 2;
  const OUTER = 24;
  const CARD_W = 440;
  const CANVAS_W = CARD_W + OUTER * 2;
  const PAD = 24;

  // Ukur judul untuk tinggi header dinamis
  const measure = document.createElement('canvas').getContext('2d');
  if (!measure) throw new Error('Canvas 2D context unavailable');
  measure.font = `700 22px ${FONT_SANS}`;
  const titleLines = wrap(measure, event.title, CARD_W - PAD * 2, 3);

  const HEADER_H = PAD + 26 + 10 + titleLines.length * 29 + 12 + 21 + 20 + PAD;
  const DETAILS_H = PAD + 3 * 54 + 14;
  const QR_SIZE = 236;
  const QR_SECTION_H = 26 + QR_SIZE + 14 + 18 + 20 + PAD;
  const CARD_H = HEADER_H + DETAILS_H + QR_SECTION_H;
  const CANVAS_H = CARD_H + OUTER * 2;

  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W * SCALE;
  canvas.height = CANVAS_H * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = 'top';

  // Latar belakang lembut di luar kartu portrait
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  const cx = OUTER;
  const cy = OUTER;

  // Bayangan lembut kartu
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  roundRectPath(ctx, cx, cy, CARD_W, CARD_H, 22);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // Clip seluruh isi kartu ke border-radius 22px
  ctx.save();
  roundRectPath(ctx, cx, cy, CARD_W, CARD_H, 22);
  ctx.clip();

  // ── 1. HEADER BIRU BERPOLA FARNOVIX ──
  drawFarnovixBlueHeader(ctx, cx, cy, CARD_W, HEADER_H);

  const tx0 = cx + PAD;
  let ty = cy + PAD;

  // Kota + badge status "Paid / Lunas"
  ctx.font = `700 11.5px ${FONT_SANS}`;
  ctx.fillStyle = 'rgba(219, 234, 254, 0.92)';
  const cityText = (event.city || 'FARNOVIX').toUpperCase().split('').join('\u200A');
  ctx.fillText(cityText, tx0, ty + 6);

  ctx.font = `700 12px ${FONT_SANS}`;
  const badgeW = ctx.measureText(labels.paidBadge).width + 22;
  roundRectPath(ctx, cx + CARD_W - PAD - badgeW, ty, badgeW, 24, 12);
  ctx.fillStyle = '#ecfdf5';
  ctx.fill();
  ctx.fillStyle = '#047857';
  ctx.fillText(labels.paidBadge, cx + CARD_W - PAD - badgeW + 11, ty + 6);
  ty += 26 + 10;

  // Judul Event
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.fillStyle = '#ffffff';
  titleLines.forEach((line, i) => ctx.fillText(line, tx0, ty + i * 29));
  ty += titleLines.length * 29 + 12;

  // Tanggal - jam & Venue
  ctx.font = `500 13.5px ${FONT_SANS}`;
  ctx.fillStyle = 'rgba(224, 242, 254, 0.95)';
  ctx.fillText(truncate(ctx, `${dateFormatted} - ${event.time}`, CARD_W - PAD * 2), tx0, ty);
  ty += 21;
  ctx.fillStyle = 'rgba(219, 234, 254, 0.88)';
  ctx.fillText(truncate(ctx, event.venue, CARD_W - PAD * 2), tx0, ty);

  // ── 2. DETAIL METADATA (2 KOLOM × 3 BARIS) ──
  const bodyY = cy + HEADER_H;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx, bodyY, CARD_W, DETAILS_H + QR_SECTION_H);

  const colW = (CARD_W - PAD * 2 - 16) / 2;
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
    const fx = tx0 + (i % 2) * (colW + 16);
    const fy = bodyY + PAD + Math.floor(i / 2) * 54;
    ctx.font = `500 12px ${FONT_SANS}`;
    ctx.fillStyle = '#64748b';
    ctx.fillText(truncate(ctx, f.label, colW), fx, fy);
    ctx.font = f.mono ? `700 14px ${FONT_MONO}` : `600 14px ${FONT_SANS}`;
    ctx.fillStyle = f.color ?? '#0f172a';
    ctx.fillText(truncate(ctx, f.value, colW), fx, fy + 19);
  });

  // ── 3. GARIS POTONG PERFORASI ──
  const tearY = bodyY + DETAILS_H;
  ctx.save();
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx + 18, tearY);
  ctx.lineTo(cx + CARD_W - 18, tearY);
  ctx.stroke();
  ctx.restore();

  // ── 4. QR CODE BESAR DI BAWAH (CENTERED, ISO/IEC 18004 + 4-MODULE QUIET ZONE) ──
  const qrValue = ticket?.qrPayload ?? ticket?.ticketCode ?? tx.code;
  const matrix = buildQrMatrix(qrValue);
  const quiet = 4;
  const totalModules = matrix.length + quiet * 2;
  const qrX = cx + (CARD_W - QR_SIZE) / 2;
  const qrY = tearY + 26;

  // Bingkai putih bersih di sekitar QR
  roundRectPath(ctx, qrX, qrY, QR_SIZE, QR_SIZE, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const cell = QR_SIZE / totalModules;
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

  // Kode tiket monospace di bawah QR
  ctx.font = `700 13px ${FONT_MONO}`;
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.fillText(
    truncate(ctx, ticket?.ticketCode ?? tx.code, CARD_W - PAD * 2),
    cx + CARD_W / 2,
    qrY + QR_SIZE + 14,
  );

  ctx.font = `400 11.5px ${FONT_SANS}`;
  ctx.fillStyle = '#64748b';
  ctx.fillText(
    truncate(ctx, labels.scanHint ?? 'Show this QR code at the venue entrance', CARD_W - PAD * 2),
    cx + CARD_W / 2,
    qrY + QR_SIZE + 34,
  );
  ctx.textAlign = 'left';

  ctx.restore();

  // Border luar kartu + lekukan setengah lingkaran perforasi kiri & kanan
  roundRectPath(ctx, cx + 0.5, cy + 0.5, CARD_W - 1, CARD_H - 1, 22);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const notchR = 11;
  [cx, cx + CARD_W].forEach((nx) => {
    ctx.beginPath();
    ctx.arc(nx, tearY, notchR, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.25;
    ctx.stroke();
  });
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(cx - notchR - 2, tearY - notchR - 2, notchR + 1.5, (notchR + 2) * 2);
  ctx.fillRect(cx + CARD_W + 0.5, tearY - notchR - 2, notchR + 2, (notchR + 2) * 2);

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

/** Mengunduh satu kartu E-Ticket portrait sebagai PNG resolusi tinggi. */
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

/** Mengunduh semua tiket (1 file PNG portrait per tiket) berurutan agar tidak diblokir browser. */
export async function downloadAllTicketImages(inputs: TicketCardInput[]): Promise<void> {
  for (let i = 0; i < inputs.length; i++) {
    await downloadTicketImage(inputs[i]);
    if (i < inputs.length - 1) await new Promise((r) => window.setTimeout(r, 450));
  }
}

/**
 * Mencetak HANYA kartu E-Ticket portrait (satu per tiket), bukan seluruh halaman web.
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
