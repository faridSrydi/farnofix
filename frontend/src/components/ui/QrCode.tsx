import { useMemo } from 'react';
import { encodeQrMatrix } from '../../utils/qrEncoder';

/** Menghasilkan matriks QR ISO/IEC 18004 (EC Level M) yang identik dengan QR di email & dapat dipindai kamera. */
export function buildQrMatrix(value: string): boolean[][] {
  return encodeQrMatrix(value);
}

/**
 * QR Code standar ISO/IEC 18004 (Error Correction M) lengkap dengan quiet zone 4 modul
 * agar dapat langsung dipindai oleh Staff Scanner (`html5-qrcode`) maupun kamera HP.
 */
export function QrCode({ value, size = 180 }: { value: string; size?: number }) {
  const { pathData, total } = useMemo(() => {
    const matrix = encodeQrMatrix(value);
    const quiet = 4;
    const n = matrix.length;
    const parts: string[] = [];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (matrix[y][x]) {
          parts.push(`M${x + quiet},${y + quiet}h1v1h-1z`);
        }
      }
    }
    return { pathData: parts.join(''), total: n + quiet * 2 };
  }, [value]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      role="img"
      aria-label={`QR Code ${value}`}
      shapeRendering="crispEdges"
      className="rounded-lg bg-white"
    >
      <rect width={total} height={total} fill="#ffffff" />
      <path d={pathData} fill="#0f172a" />
    </svg>
  );
}
