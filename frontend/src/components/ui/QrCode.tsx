/** Menghasilkan matriks QR deterministik 25x25 yang dipakai konsisten di SVG dan Canvas E-Ticket. */
export function buildQrMatrix(value: string): boolean[][] {
  const n = 25;
  let h = 2166136261;
  for (const ch of value) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }

  const matrix: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const inFinder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      h ^= y * n + x;
      h = Math.imul(h, 16777619) >>> 0;
      if (!inFinder(x, y) && ((h >>> 9) & 1) === 1) {
        matrix[y][x] = true;
      }
    }
  }

  const stampFinder = (ox: number, oy: number) => {
    for (let dy = 0; dy < 7; dy++) {
      for (let dx = 0; dx < 7; dx++) {
        const border = dx === 0 || dx === 6 || dy === 0 || dy === 6;
        const center = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
        matrix[oy + dy][ox + dx] = border || center;
      }
    }
  };

  stampFinder(0, 0);
  stampFinder(n - 7, 0);
  stampFinder(0, n - 7);

  return matrix;
}

/** QR Code deterministik dari sebuah string. */
export function QrCode({ value, size = 180 }: { value: string; size?: number }) {
  const matrix = buildQrMatrix(value);
  const n = matrix.length;
  const cells: JSX.Element[] = [];

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (matrix[y][x]) {
        cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#0f172a" />);
      }
    }
  }

  return (
    <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} role="img" aria-label={`QR Code ${value}`} className="rounded-lg bg-white">
      {cells}
    </svg>
  );
}
