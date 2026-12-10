/**
 * Projeção cartesiana local para renderizar o mapa esquemático 2D (SVG) quando
 * o mapa WebGL2 não está disponível.
 */

export interface PontoGeo {
  latitude: number;
  longitude: number;
}

export interface PontoSvg {
  x: number;
  y: number;
}

export function criarProjecaoEsquematica(
  pontos: ReadonlyArray<PontoGeo>,
  largura: number,
  altura: number,
  padding = 44,
): ((p: PontoGeo) => PontoSvg) | null {
  const validos = pontos.filter(
    (p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude),
  );
  if (validos.length === 0) return null;

  let minLat = validos[0].latitude;
  let maxLat = validos[0].latitude;
  let minLng = validos[0].longitude;
  let maxLng = validos[0].longitude;

  for (const p of validos) {
    if (p.latitude < minLat) minLat = p.latitude;
    if (p.latitude > maxLat) maxLat = p.latitude;
    if (p.longitude < minLng) minLng = p.longitude;
    if (p.longitude > maxLng) maxLng = p.longitude;
  }

  const midLat = (minLat + maxLat) / 2;
  const cosLat = Math.max(0.01, Math.cos((midLat * Math.PI) / 180));

  const minX = minLng * cosLat;
  const maxX = maxLng * cosLat;
  const spanX = maxX - minX;
  const spanY = maxLat - minLat;

  if (spanX === 0 && spanY === 0) {
    return () => ({ x: largura / 2, y: altura / 2 });
  }

  const larguraUtil = Math.max(1, largura - padding * 2);
  const alturaUtil = Math.max(1, altura - padding * 2);
  const escala = Math.min(
    spanX > 0 ? larguraUtil / spanX : Infinity,
    spanY > 0 ? alturaUtil / spanY : Infinity,
  );

  const offsetX = (largura - spanX * escala) / 2;
  const offsetY = (altura - spanY * escala) / 2;

  return (p: PontoGeo): PontoSvg => ({
    x: offsetX + (p.longitude * cosLat - minX) * escala,
    y: altura - offsetY - (p.latitude - minLat) * escala,
  });
}
