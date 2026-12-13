import { buildQrMatrix } from '../components/ui/QrCode';
import type { Attendee, EventItem, Transaction } from '../types';

export interface TicketExportLabels {
  paidBadge: string;
  orderCode: string;
  ticketTier: string;
  quantity: string;
  ticketsUnit: string;
  totalPaid: string;
  method: string;
  orderedAt: string;
  ticketList: string;
  validBadge: string;
  checkedInBadge: string;
  footerNote: string;
}

export interface TicketExportInput {
  tx: Transaction;
  event: EventItem;
  tickets: Attendee[];
  dateFormatted: string;
  orderedAtFormatted: string;
  totalFormatted: string;
  labels: TicketExportLabels;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i).join(' ');
        current = truncateText(ctx, rest, maxWidth);
        break;
      }
    }
  }
  lines.push(truncateText(ctx, current, maxWidth));
  return lines.slice(0, maxLines);
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}...`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out.trimEnd()}...`;
}

function loadCorsImage(url: string, timeoutMs = 2500): Promise<HTMLImageElement | null> {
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

function drawQrOnCanvas(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
) {
  const matrix = buildQrMatrix(value);
  const n = matrix.length;
  const quiet = 12;
  const innerSize = size - quiet * 2;
  const cell = innerSize / n;

  // Frame putih kontras tinggi agar QR selalu tajam saat dicetak atau di-scan
  drawRoundedRect(ctx, x, y, size, size, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (!matrix[row][col]) continue;
      const rx = x + quiet + col * cell;
      const ry = y + quiet + row * cell;
      // Tambah 0.35px overlap agar tidak ada garis hairline antar sel di layar HiDPI
      ctx.fillRect(rx, ry, cell + 0.35, cell + 0.35);
    }
  }
}

/**
 * Merender E-Ticket Farnovix beresolusi tinggi (2x Retina) ke elemen `<canvas>`
 * yang aman dari CORS taint sehingga selalu bisa diunduh sebagai PNG maupun dicetak bersih.
 */
export async function renderTicketCanvas(input: TicketExportInput): Promise<HTMLCanvasElement> {
  const { tx, event, tickets, dateFormatted, orderedAtFormatted, totalFormatted, labels } = input;

  const SCALE = 2;
  const WIDTH = 820;
  const PAD = 32;
  const CARD_X = PAD;
  const CARD_W = WIDTH - PAD * 2;
  const HEADER_H = 218;
  const BODY_H = 258;
  const ATTENDEE_ROW_H = 54;
  const ATTENDEE_GAP = 10;
  const ATTENDEE_SECTION_H =
    tickets.length > 0 ? 48 + tickets.length * ATTENDEE_ROW_H + Math.max(0, tickets.length - 1) * ATTENDEE_GAP + 18 : 0;
  const FOOTER_H = 56;
  const CARD_H = HEADER_H + BODY_H + ATTENDEE_SECTION_H + FOOTER_H;
  const HEIGHT = PAD * 2 + CARD_H;

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH * SCALE;
  canvas.height = HEIGHT * SCALE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.scale(SCALE, SCALE);

  const fontSans = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const fontMono = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  // Background halaman lembut di sekeliling kartu tiket
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Bayangan lembut + badan kartu tiket utama
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, CARD_X, PAD, CARD_W, CARD_H, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // Clip seluruh isi kartu agar header/footer mengikuti border-radius 24px
  ctx.save();
  drawRoundedRect(ctx, CARD_X, PAD, CARD_W, CARD_H, 24);
  ctx.clip();

  // ── 1. HEADER BANNER ───────────────────────────────────────────────────────
  const grad = ctx.createLinearGradient(CARD_X, PAD, CARD_X + CARD_W, PAD + HEADER_H);
  grad.addColorStop(0, event.posterFrom || '#1d4ed8');
  grad.addColorStop(1, event.posterTo || '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(CARD_X, PAD, CARD_W, HEADER_H);

  // Muat poster event secara aman (jika server gambar mengizinkan CORS)
  if (event.posterImage) {
    const posterImg = await loadCorsImage(event.posterImage);
    if (posterImg && posterImg.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(CARD_X, PAD, CARD_W, HEADER_H);
      ctx.clip();

      const scale = Math.max(CARD_W / posterImg.naturalWidth, HEADER_H / posterImg.naturalHeight);
      const dw = posterImg.naturalWidth * scale;
      const dh = posterImg.naturalHeight * scale;
      const dx = CARD_X + (CARD_W - dw) / 2;
      const dy = PAD + (HEADER_H - dh) / 2;
      ctx.globalAlpha = 0.32;
      ctx.drawImage(posterImg, dx, dy, dw, dh);
      ctx.globalAlpha = 1;

      const overlay = ctx.createLinearGradient(CARD_X, PAD, CARD_X, PAD + HEADER_H);
      overlay.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
      overlay.addColorStop(1, 'rgba(15, 23, 42, 0.72)');
      ctx.fillStyle = overlay;
      ctx.fillRect(CARD_X, PAD, CARD_W, HEADER_H);
      ctx.restore();
    }
  }

  const innerX = CARD_X + 34;
  const innerRight = CARD_X + CARD_W - 34;

  // Brand pill kiri atas: FARNOVIX • E-TICKET
  ctx.font = `700 12px ${fontSans}`;
  const brandText = 'FARNOVIX  •  E-TICKET';
  const brandW = ctx.measureText(brandText).width + 24;
  drawRoundedRect(ctx, innerX, PAD + 26, brandW, 28, 999);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.fillText(brandText, innerX + 12, PAD + 40);

  // Status badge kanan atas: PAID / LUNAS
  ctx.font = `700 12px ${fontSans}`;
  const statusLabel = labels.paidBadge.toUpperCase();
  const statusW = ctx.measureText(statusLabel).width + 28;
  drawRoundedRect(ctx, innerRight - statusW, PAD + 26, statusW, 28, 999);
  ctx.fillStyle = '#10b981';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(statusLabel, innerRight - statusW + 14, PAD + 40);

  // Kota Event
  ctx.font = `700 12px ${fontSans}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.textBaseline = 'top';
  ctx.fillText((event.city || '').toUpperCase(), innerX, PAD + 70);

  // Judul Event (auto wrap max 2 baris)
  ctx.font = `700 26px ${fontSans}`;
  ctx.fillStyle = '#ffffff';
  const titleLines = wrapText(ctx, event.title, CARD_W - 68, 2);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, innerX, PAD + 92 + idx * 32);
  });

  // Tanggal, Jam, & Lokasi Venue
  const metaStartY = PAD + 92 + titleLines.length * 32 + 12;
  ctx.font = `500 14px ${fontSans}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillText(truncateText(ctx, `${dateFormatted}  •  ${event.time}`, CARD_W - 68), innerX, metaStartY);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
  ctx.fillText(truncateText(ctx, event.venue, CARD_W - 68), innerX, metaStartY + 22);

  // ── 2. BODY METADATA + QR CODE ─────────────────────────────────────────────
  const bodyY = PAD + HEADER_H;
  const qrSize = 166;
  const qrX = innerRight - qrSize;
  const qrY = bodyY + 34;

  // Grid metadata 2 kolom x 3 baris di sisi kiri
  const leftAreaW = qrX - innerX - 32;
  const colW = leftAreaW / 2;
  const primaryTicket = tickets[0];
  const fields: { label: string; value: string; mono?: boolean }[] = [
    { label: labels.orderCode, value: tx.code, mono: true },
    { label: labels.ticketTier, value: tx.ticketName },
    { label: labels.quantity, value: `${tx.qty} ${labels.ticketsUnit}` },
    { label: labels.totalPaid, value: totalFormatted },
    { label: labels.method, value: tx.method },
    { label: labels.orderedAt, value: orderedAtFormatted },
  ];

  fields.forEach((field, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const fx = innerX + col * colW;
    const fy = bodyY + 36 + row * 68;

    ctx.font = `600 11px ${fontSans}`;
    ctx.fillStyle = '#64748b';
    ctx.textBaseline = 'top';
    ctx.fillText(field.label.toUpperCase(), fx, fy);

    ctx.font = field.mono ? `700 15px ${fontMono}` : `700 15px ${fontSans}`;
    ctx.fillStyle = '#0f172a';
    ctx.fillText(truncateText(ctx, field.value, colW - 14), fx, fy + 20);
  });

  // QR Code di sisi kanan
  const qrValue = primaryTicket?.qrPayload ?? primaryTicket?.ticketCode ?? tx.code;
  drawQrOnCanvas(ctx, qrValue, qrX, qrY, qrSize);

  ctx.font = `600 11.5px ${fontMono}`;
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(
    truncateText(ctx, primaryTicket?.ticketCode ?? tx.code, qrSize + 8),
    qrX + qrSize / 2,
    qrY + qrSize + 10,
  );
  ctx.textAlign = 'left';

  // ── 3. PERFORATION TEAR LINE ───────────────────────────────────────────────
  const tearY = bodyY + BODY_H;
  ctx.save();
  ctx.setLineDash([7, 6]);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(CARD_X + 20, tearY);
  ctx.lineTo(CARD_X + CARD_W - 20, tearY);
  ctx.stroke();
  ctx.restore();

  // ── 4. DAFTAR TIKET / PESERTA ──────────────────────────────────────────────
  let cursorY = tearY;
  if (tickets.length > 0) {
    ctx.font = `700 13px ${fontSans}`;
    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'top';
    ctx.fillText(labels.ticketList, innerX, cursorY + 20);

    let rowY = cursorY + 46;
    tickets.forEach((attendee) => {
      drawRoundedRect(ctx, innerX, rowY, CARD_W - 68, ATTENDEE_ROW_H, 12);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = `700 14px ${fontSans}`;
      ctx.fillStyle = '#0f172a';
      ctx.textBaseline = 'top';
      ctx.fillText(truncateText(ctx, attendee.name, CARD_W - 240), innerX + 16, rowY + 10);

      ctx.font = `500 12px ${fontMono}`;
      ctx.fillStyle = '#64748b';
      ctx.fillText(attendee.ticketCode, innerX + 16, rowY + 30);

      const badgeText = attendee.checkedIn ? labels.checkedInBadge : labels.validBadge;
      ctx.font = `700 11px ${fontSans}`;
      const bw = ctx.measureText(badgeText).width + 22;
      const bx = innerRight - bw - 14;
      const by = rowY + (ATTENDEE_ROW_H - 24) / 2;
      drawRoundedRect(ctx, bx, by, bw, 24, 999);
      ctx.fillStyle = attendee.checkedIn ? '#fef3c7' : '#dcfce7';
      ctx.fill();
      ctx.fillStyle = attendee.checkedIn ? '#92400e' : '#166534';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, bx + 11, by + 12);

      rowY += ATTENDEE_ROW_H + ATTENDEE_GAP;
    });

    cursorY = tearY + ATTENDEE_SECTION_H;
  }

  // ── 5. FOOTER STRIP ────────────────────────────────────────────────────────
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(CARD_X, cursorY, CARD_W, FOOTER_H);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(CARD_X, cursorY);
  ctx.lineTo(CARD_X + CARD_W, cursorY);
  ctx.stroke();

  ctx.font = `500 12px ${fontSans}`;
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(labels.footerNote, CARD_X + CARD_W / 2, cursorY + FOOTER_H / 2);
  ctx.textAlign = 'left';

  ctx.restore(); // end card clip

  // Border luar kartu + potongan setengah lingkaran di kiri & kanan garis perforasi
  drawRoundedRect(ctx, CARD_X, PAD, CARD_W, CARD_H, 24);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const notchR = 13;
  [CARD_X, CARD_X + CARD_W].forEach((nx) => {
    ctx.beginPath();
    ctx.arc(nx, tearY, notchR, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  // Tutup garis luar setengah lingkaran di sisi luar kartu agar rapi
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(CARD_X - notchR - 2, tearY - notchR - 2, notchR + 1, (notchR + 2) * 2);
  ctx.fillRect(CARD_X + CARD_W + 1, tearY - notchR - 2, notchR + 2, (notchR + 2) * 2);

  return canvas;
}

/** Mengunduh E-Ticket sebagai file gambar PNG beresolusi tinggi (`farnovix-ticket-<CODE>.png`). */
export async function downloadTicketImage(input: TicketExportInput): Promise<void> {
  const canvas = await renderTicketCanvas(input);
  const safeCode = input.tx.code.replace(/[^A-Za-z0-9_-]/g, '');
  const filename = `farnovix-ticket-${safeCode || 'eticket'}.png`;

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png', 1));
  const link = document.createElement('a');
  link.download = filename;
  link.rel = 'noopener';

  if (blob) {
    const url = URL.createObjectURL(blob);
    link.href = url;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } else {
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

/**
 * Mencetak HANYA kartu E-Ticket (bukan seluruh halaman web/navbar/modal)
 * dengan memasang kontainer cetak khusus di `document.body` yang diisolasi via `@media print`.
 */
export async function printTicket(input: TicketExportInput): Promise<void> {
  const canvas = await renderTicketCanvas(input);
  const dataUrl = canvas.toDataURL('image/png');

  const existing = document.getElementById('farnovix-print-ticket-root');
  if (existing) existing.remove();

  const root = document.createElement('div');
  root.id = 'farnovix-print-ticket-root';

  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = `Farnovix E-Ticket ${input.tx.code}`;
  root.appendChild(img);
  document.body.appendChild(root);

  // Pastikan gambar benar-benar siap dirender sebelum dialog cetak dibuka
  if (typeof img.decode === 'function') {
    await img.decode().catch(() => undefined);
  } else {
    await new Promise<void>((resolve) => {
      if (img.complete) resolve();
      else {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      }
    });
  }

  document.body.classList.add('farnovix-printing-ticket');

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove('farnovix-printing-ticket');
    root.remove();
    window.removeEventListener('afterprint', cleanup);
    window.removeEventListener('focus', onFocusCleanup);
  };

  // Fallback jika browser tertentu (sebagian Safari mobile) tidak memicu `afterprint`
  const onFocusCleanup = () => {
    window.setTimeout(cleanup, 350);
  };

  window.addEventListener('afterprint', cleanup);
  window.addEventListener('focus', onFocusCleanup);

  // Beri 1 animation frame agar kelas CSS aktif sebelum print preview dibuat
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
  window.print();
}
