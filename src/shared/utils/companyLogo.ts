/**
 * Utilitários seguros para upload, redimensionamento e exibição da logo da empresa.
 * A logo da empresa é exibida apenas nos documentos da empresa (orçamentos, contratos,
 * recibos, checklists e vitrine) e nunca substitui a marca do produto nas telas do sistema.
 */

export const MAX_COMPANY_LOGO_WIDTH = 600;
export const MAX_COMPANY_LOGO_BYTES = 300 * 1024; // ~300 KB

const SAFE_LOGO_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const ALLOWED_INPUT_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg']);

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

/**
 * Valida se a URL da logo é um data URL seguro (PNG, JPEG ou WebP em base64),
 * bloqueando SVG, scripts, atributos maliciosos ou URLs externas.
 */
export function isSafeCompanyLogoUrl(raw?: string | null): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_LOGO_DATA_URL_RE.test(trimmed)) return false;
  return estimateDataUrlBytes(trimmed) <= MAX_COMPANY_LOGO_BYTES * 1.15;
}

export function getSafeCompanyLogoUrl(raw?: string | null): string | null {
  return isSafeCompanyLogoUrl(raw) ? raw.trim() : null;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao carregar o arquivo de imagem.'));
      }
    };
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Valida, redimensiona (máx. 600 px de largura) e comprime (máx. ~300 KB) uma imagem PNG/JPG
 * enviada pelo usuário para uso como logo da empresa.
 */
export async function processCompanyLogoFile(file: File): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}> {
  const mime = (file.type || '').toLowerCase();
  const extOk = /\.(png|jpe?g)$/i.test(file.name || '');
  if (!ALLOWED_INPUT_MIME.has(mime) && !extOk) {
    throw new Error('Envie uma imagem nos formatos PNG ou JPG.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  if (!origW || !origH) {
    throw new Error('A imagem enviada parece vazia ou inválida.');
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível processar a imagem neste ambiente.');
  }

  const renderAtWidth = (targetMaxW: number): { w: number; h: number } => {
    const scale = origW > targetMaxW ? targetMaxW / origW : 1;
    const w = Math.max(1, Math.round(origW * scale));
    const h = Math.max(1, Math.round(origH * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return { w, h };
  };

  const widthSteps = [MAX_COMPANY_LOGO_WIDTH, 480, 360];
  const isPng = mime === 'image/png' || /\.png$/i.test(file.name || '');

  for (const maxW of widthSteps) {
    const { w, h } = renderAtWidth(maxW);

    // Se for PNG, tenta preservar transparência primeiro
    if (isPng) {
      const pngUrl = canvas.toDataURL('image/png');
      const pngBytes = estimateDataUrlBytes(pngUrl);
      if (pngBytes <= MAX_COMPANY_LOGO_BYTES && isSafeCompanyLogoUrl(pngUrl)) {
        return { dataUrl: pngUrl, width: w, height: h, sizeBytes: pngBytes };
      }
      // Tenta WebP (preserva transparência com ótima compressão)
      for (const quality of [0.86, 0.74, 0.62, 0.5]) {
        const webpUrl = canvas.toDataURL('image/webp', quality);
        if (webpUrl.startsWith('data:image/webp;base64,')) {
          const webpBytes = estimateDataUrlBytes(webpUrl);
          if (webpBytes <= MAX_COMPANY_LOGO_BYTES && isSafeCompanyLogoUrl(webpUrl)) {
            return { dataUrl: webpUrl, width: w, height: h, sizeBytes: webpBytes };
          }
        }
      }
    }

    // Fallback JPEG (comprime muito bem fotos e logos sem transparência)
    const jpegCanvas = document.createElement('canvas');
    jpegCanvas.width = w;
    jpegCanvas.height = h;
    const jpegCtx = jpegCanvas.getContext('2d');
    if (jpegCtx) {
      jpegCtx.fillStyle = '#FFFFFF';
      jpegCtx.fillRect(0, 0, w, h);
      jpegCtx.drawImage(canvas, 0, 0);
      for (const quality of [0.88, 0.78, 0.68, 0.56, 0.45]) {
        const jpgUrl = jpegCanvas.toDataURL('image/jpeg', quality);
        const jpgBytes = estimateDataUrlBytes(jpgUrl);
        if (jpgBytes <= MAX_COMPANY_LOGO_BYTES && isSafeCompanyLogoUrl(jpgUrl)) {
          return { dataUrl: jpgUrl, width: w, height: h, sizeBytes: jpgBytes };
        }
      }
    }
  }

  throw new Error('Não foi possível reduzir a imagem para até 300 KB. Tente uma imagem mais simples.');
}
