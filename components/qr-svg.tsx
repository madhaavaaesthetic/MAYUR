import QRCode from "qrcode";

/** QR code as plain SVG squares (no injected markup). Works on the server and in the browser. */
export function QrSvg({ text, className, color = "#3a1d18" }: { text: string; className?: string; color?: string }) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const quiet = 2;
  const cells: React.ReactNode[] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(y, x)) cells.push(<rect key={`${x}-${y}`} x={x + quiet} y={y + quiet} width={1.02} height={1.02} />);
  return (
    <svg viewBox={`0 0 ${n + quiet * 2} ${n + quiet * 2}`} className={className} role="img" aria-label={`QR code for ${text}`} shapeRendering="crispEdges">
      <rect width="100%" height="100%" fill="#fff" />
      <g fill={color}>{cells}</g>
    </svg>
  );
}
