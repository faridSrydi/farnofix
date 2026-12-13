/** QR Code dummy yang deterministik dari sebuah string (hanya untuk simulasi visual). */
export function QrCode({ value, size = 180 }: { value: string; size?: number }) {
  const n = 25;
  let h = 2166136261;
  for (const ch of value) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const inFinder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);

  const cells: JSX.Element[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      h ^= y * n + x;
      h = Math.imul(h, 16777619) >>> 0;
      if (!inFinder(x, y) && (h >>> 9) & 1) {
        cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#0f172a" />);
      }
    }
  }

  const finder = (ox: number, oy: number) => (
    <g key={`f-${ox}-${oy}`}>
      <rect x={ox} y={oy} width="7" height="7" fill="#0f172a" />
      <rect x={ox + 1} y={oy + 1} width="5" height="5" fill="#ffffff" />
      <rect x={ox + 2} y={oy + 2} width="3" height="3" fill="#0f172a" />
    </g>
  );

  return (
    <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} role="img" aria-label={`QR Code ${value}`} className="rounded-lg bg-white">
      {cells}
      {finder(0, 0)}
      {finder(n - 7, 0)}
      {finder(0, n - 7)}
    </svg>
  );
}
