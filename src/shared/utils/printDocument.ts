/**
 * Utilitários seguros para impressão de páginas A4, paisagem, bobina térmica 80mm
 * e documentos HTML gerados pelos módulos (sem `allow-scripts` e sem `window.open`).
 */

export type AppPrintPageMode = 'a4-portrait' | 'a4-landscape' | 'thermal-80mm';

function sanitizeDocumentTitle(raw: string): string {
  return raw
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Injeta uma folha de estilo mínima de impressão em documentos HTML autocontidos
 * para preservar cores, margens A4 e evitar quebras ruins sem exigir JavaScript interno.
 */
function enhanceStandaloneHtmlForPrint(html: string, pageMode: AppPrintPageMode): string {
  const pageRule =
    pageMode === 'a4-landscape'
      ? '@page { size: A4 landscape; margin: 10mm 12mm; }'
      : pageMode === 'thermal-80mm'
      ? '@page { size: 80mm auto; margin: 3mm; }'
      : '@page { size: A4 portrait; margin: 10mm 12mm; }';

  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="script-src 'none';" />`;
  const stylePatch = `
<style data-ld-print-patch="1">
  ${pageRule}
  @media print {
    html, body {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      background: #FFFFFF !important;
    }
    .actions, .no-print { display: none !important; }
    thead { display: table-header-group; }
    tr, section, article, .card, .stop, .kpi, .step { break-inside: avoid; page-break-inside: avoid; }
  }
</style>`;

  if (/<\/head>/i.test(html)) {
    let out = html;
    if (/<head[^>]*>/i.test(out)) {
      out = out.replace(/<head[^>]*>/i, (headTag) => `${headTag}\n${cspMeta}`);
    } else {
      out = out.replace(/<\/head>/i, `${cspMeta}\n</head>`);
    }
    return out.replace(/<\/head>/i, `${stylePatch}\n</head>`);
  }
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8" />${cspMeta}${stylePatch}</head><body>${html}</body></html>`;
}

/**
 * Imprime a tela/modal atual ajustando temporariamente o título do PDF
 * e o modo de página (`@page`) em `document.body[data-ld-print-mode]`.
 */
export function printCurrentViewWithTitle(
  title: string,
  mode: AppPrintPageMode = 'a4-portrait'
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const previousTitle = document.title;
  const previousMode = document.body.getAttribute('data-ld-print-mode');
  const cleanTitle = sanitizeDocumentTitle(title);

  if (cleanTitle) {
    document.title = cleanTitle;
  }
  document.body.setAttribute('data-ld-print-mode', mode);

  let restored = false;
  let fallbackTimer: number | undefined;
  let focusTimer: number | undefined;

  const restore = () => {
    if (restored) return;
    restored = true;
    if (fallbackTimer !== undefined) {
      window.clearTimeout(fallbackTimer);
    }
    if (focusTimer !== undefined) {
      window.clearTimeout(focusTimer);
    }
    document.title = previousTitle;
    if (previousMode === null) {
      document.body.removeAttribute('data-ld-print-mode');
    } else {
      document.body.setAttribute('data-ld-print-mode', previousMode);
    }
    window.removeEventListener('afterprint', restore);
    window.removeEventListener('focus', onWindowFocus);
  };

  const onWindowFocus = () => {
    if (focusTimer !== undefined) {
      window.clearTimeout(focusTimer);
    }
    focusTimer = window.setTimeout(restore, 250);
  };

  window.addEventListener('afterprint', restore);
  // Permite que o navegador aplique o atributo data-ld-print-mode antes do diálogo
  window.setTimeout(() => {
    try {
      window.addEventListener('focus', onWindowFocus);
      window.print();
    } catch {
      restore();
      return;
    }
    fallbackTimer = window.setTimeout(restore, 60_000);
  }, 40);
}

/**
 * Imprime um documento HTML autocontido diretamente a partir da prévia,
 * usando um iframe temporário sem permissão de execução de scripts.
 */
export function printHtmlDocument(
  html: string,
  title = 'Documento',
  pageMode: AppPrintPageMode = 'a4-portrait'
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;

  const enhancedHtml = enhanceStandaloneHtmlForPrint(html, pageMode);
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  // Sem `allow-scripts`: impede execução de JS no documento; permite apenas diálogo de impressão.
  iframe.setAttribute('sandbox', 'allow-same-origin allow-modals');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  const previousTitle = document.title;
  const cleanTitle = sanitizeDocumentTitle(title);

  let cleaned = false;
  let cleanupTimer: number | undefined;
  let afterPrintTimer: number | undefined;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (cleanupTimer !== undefined) {
      window.clearTimeout(cleanupTimer);
    }
    if (afterPrintTimer !== undefined) {
      window.clearTimeout(afterPrintTimer);
    }
    if (cleanTitle) {
      document.title = previousTitle;
    }
    iframe.remove();
  };

  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }
    try {
      if (cleanTitle) {
        document.title = cleanTitle;
        if (iframe.contentDocument) {
          iframe.contentDocument.title = cleanTitle;
        }
      }
      win.focus();
      win.addEventListener('afterprint', () => {
        afterPrintTimer = window.setTimeout(cleanup, 150);
      });
      win.print();
      cleanupTimer = window.setTimeout(cleanup, 60_000);
    } catch {
      cleanup();
    }
  };

  iframe.onerror = cleanup;
  iframe.srcdoc = enhancedHtml;
  document.body.appendChild(iframe);
  return true;
}

/**
 * Baixa um documento HTML autocontido como arquivo `.html`.
 */
export function downloadHtmlDocument(html: string, filename: string): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.html') ? filename : `${filename}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface PdfExportResult {
  ok: boolean;
  savedPath?: string;
  canceled?: boolean;
  fallbackToPrintDialog?: boolean;
  error?: string;
}

function buildPdfFileName(title: string): string {
  const clean = sanitizeDocumentTitle(title) || 'documento';
  return clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`;
}

/**
 * Formata uma mensagem amigável de retorno para notificar o usuário após tentar baixar um PDF.
 * Retorna `null` quando o usuário apenas cancelou a janela de salvar.
 */
export function formatPdfExportFeedback(
  result: PdfExportResult
): { message: string; tone: 'info' | 'success' | 'warning' } | null {
  if (result.canceled) return null;
  if (result.ok && result.fallbackToPrintDialog) {
    return {
      message: 'No navegador, escolha "Salvar como PDF" na janela de impressão.',
      tone: 'info',
    };
  }
  if (result.ok) {
    const fileLabel = result.savedPath?.split(/[\\/]/).pop() || 'documento.pdf';
    return {
      message: `PDF "${fileLabel}" salvo com sucesso.`,
      tone: 'success',
    };
  }
  return {
    message: result.error || 'Não foi possível gerar o PDF.',
    tone: 'warning',
  };
}

function isNoPrintNode(node: Node): boolean {
  const el = node as { nodeType?: number; classList?: DOMTokenList };
  return Boolean(el && el.nodeType === 1 && el.classList?.contains('ld-no-print'));
}

async function waitAnimationFrames(win: Window, frames = 2): Promise<void> {
  for (let i = 0; i < frames; i += 1) {
    await new Promise<void>((resolve) => {
      if (typeof win.requestAnimationFrame === 'function') {
        win.requestAnimationFrame(() => resolve());
      } else {
        win.setTimeout(resolve, 16);
      }
    });
  }
}

async function buildAndSavePdfFromCanvases(
  canvases: HTMLCanvasElement[],
  fileName: string,
  mode: AppPrintPageMode
): Promise<void> {
  const validCanvases = canvases.filter((c) => c.width > 0 && c.height > 0);
  if (validCanvases.length === 0) {
    throw new Error('Conteúdo vazio para gerar PDF.');
  }

  const { jsPDF } = await import('jspdf');

  if (mode === 'thermal-80mm') {
    const printableWidthMm = 74;
    const first = validCanvases[0];
    const firstHeightMm = (first.height * printableWidthMm) / first.width;
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: [80, Math.max(80, firstHeightMm + 8)],
      compress: true,
    });

    validCanvases.forEach((canvas, idx) => {
      const imgHeightMm = (canvas.height * printableWidthMm) / canvas.width;
      if (idx > 0) {
        doc.addPage([80, Math.max(80, imgHeightMm + 8)], 'portrait');
      }
      doc.addImage(
        canvas.toDataURL('image/png'),
        'PNG',
        3,
        4,
        printableWidthMm,
        imgHeightMm,
        undefined,
        'FAST'
      );
    });

    doc.save(fileName);
    return;
  }

  const isLandscape = mode === 'a4-landscape';
  const pageWidthMm = isLandscape ? 297 : 210;
  const pageHeightMm = isLandscape ? 210 : 297;
  const marginX = 8;
  const marginY = 8;
  const usableWidthMm = pageWidthMm - marginX * 2;
  const usableHeightMm = pageHeightMm - marginY * 2;

  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  let isFirstPdfPage = true;

  for (const canvas of validCanvases) {
    const pxPerMm = canvas.width / usableWidthMm;
    const pageSliceHeightPx = Math.max(1, Math.floor(usableHeightMm * pxPerMm));
    let yPx = 0;

    while (yPx < canvas.height) {
      if (!isFirstPdfPage) {
        doc.addPage('a4', isLandscape ? 'landscape' : 'portrait');
      }
      isFirstPdfPage = false;

      const sliceHeightPx = Math.min(pageSliceHeightPx, canvas.height - yPx);
      const sliceCanvas = document.createElement('canvas');
      sliceCanvas.width = canvas.width;
      sliceCanvas.height = sliceHeightPx;
      const ctx = sliceCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(
          canvas,
          0,
          yPx,
          canvas.width,
          sliceHeightPx,
          0,
          0,
          canvas.width,
          sliceHeightPx
        );
      }

      const sliceHeightMm = sliceHeightPx / pxPerMm;
      doc.addImage(
        sliceCanvas.toDataURL('image/png'),
        'PNG',
        marginX,
        marginY,
        usableWidthMm,
        sliceHeightMm,
        undefined,
        'FAST'
      );

      yPx += sliceHeightPx;
    }
  }

  doc.save(fileName);
}

function getBrowserCaptureWidthPx(mode: AppPrintPageMode): number {
  if (mode === 'a4-landscape') return 1123;
  if (mode === 'thermal-80mm') return 280;
  return 794;
}

async function generateBrowserPdfFromCurrentView(
  title: string,
  mode: AppPrintPageMode
): Promise<PdfExportResult> {
  const modalShell = document.querySelector('.ld-print-overlay .ld-print-shell');
  const appMain = document.querySelector('.ld-app-main');
  const target = (modalShell ?? appMain ?? document.body) as HTMLElement | null;

  if (!target) {
    return { ok: false, error: 'Não foi possível localizar o documento para gerar o PDF.' };
  }

  const previousTitle = document.title;
  const previousMode = document.body.getAttribute('data-ld-print-mode');
  const previousCapture = document.body.getAttribute('data-ld-pdf-capture');
  const cleanTitle = sanitizeDocumentTitle(title);

  if (cleanTitle) {
    document.title = cleanTitle;
  }
  document.body.setAttribute('data-ld-print-mode', mode);
  document.body.setAttribute('data-ld-pdf-capture', '1');
  target.classList.add('ld-pdf-capture-target');

  try {
    if ('fonts' in document && document.fonts?.ready) {
      await document.fonts.ready;
    }
    await waitAnimationFrames(window, 2);

    const { toCanvas } = await import('html-to-image');
    const explicitPages = Array.from(target.querySelectorAll('.ld-print-page')).filter(
      (el): el is HTMLElement => el instanceof HTMLElement
    );
    const captureNodes = explicitPages.length > 1 ? explicitPages : [target];

    const canvases: HTMLCanvasElement[] = [];
    for (const node of captureNodes) {
      const canvas = await toCanvas(node, {
        pixelRatio: 2,
        backgroundColor: '#FFFFFF',
        skipAutoScale: true,
        filter: (child) => !isNoPrintNode(child),
      });
      canvases.push(canvas);
    }

    const fileName = buildPdfFileName(title);
    await buildAndSavePdfFromCanvases(canvases, fileName, mode);
    return { ok: true, savedPath: fileName };
  } catch {
    return { ok: false, error: 'Não foi possível gerar o PDF diretamente neste navegador.' };
  } finally {
    target.classList.remove('ld-pdf-capture-target');
    document.title = previousTitle;
    if (previousMode === null) {
      document.body.removeAttribute('data-ld-print-mode');
    } else {
      document.body.setAttribute('data-ld-print-mode', previousMode);
    }
    if (previousCapture === null) {
      document.body.removeAttribute('data-ld-pdf-capture');
    } else {
      document.body.setAttribute('data-ld-pdf-capture', previousCapture);
    }
  }
}

function enhanceStandaloneHtmlForBrowserCapture(
  html: string,
  pageMode: AppPrintPageMode
): string {
  const enhanced = enhanceStandaloneHtmlForPrint(html, pageMode);
  const browserCaptureStyle = `
<style data-ld-browser-pdf-capture="1">
  html, body {
    background: #FFFFFF !important;
    margin: 0 !important;
    padding: 0 !important;
    height: auto !important;
    overflow: visible !important;
  }
  body {
    padding: 14px !important;
  }
  .actions, .no-print, .ld-no-print {
    display: none !important;
  }
</style>`;

  if (/<\/head>/i.test(enhanced)) {
    return enhanced.replace(/<\/head>/i, `${browserCaptureStyle}\n</head>`);
  }
  return `${browserCaptureStyle}${enhanced}`;
}

async function generateBrowserPdfFromHtml(
  html: string,
  title: string,
  pageMode: AppPrintPageMode
): Promise<PdfExportResult> {
  const captureWidthPx = getBrowserCaptureWidthPx(pageMode);
  const captureHtml = enhanceStandaloneHtmlForBrowserCapture(html, pageMode);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  // Sem `allow-scripts`: bloqueia JS interno; `allow-same-origin` permite apenas leitura/captura local.
  iframe.setAttribute('sandbox', 'allow-same-origin');
  iframe.style.position = 'fixed';
  iframe.style.left = '-12000px';
  iframe.style.top = '0';
  iframe.style.width = `${captureWidthPx}px`;
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(
        () => reject(new Error('Tempo esgotado ao carregar documento para PDF.')),
        10_000
      );
      iframe.onload = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      iframe.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Falha ao carregar documento HTML para PDF.'));
      };
      iframe.srcdoc = captureHtml;
      document.body.appendChild(iframe);
    });

    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !doc.body || !win) {
      return { ok: false, error: 'Documento HTML indisponível para gerar o PDF.' };
    }

    if ('fonts' in doc && doc.fonts?.ready) {
      await doc.fonts.ready;
    }
    const contentHeight = Math.max(400, doc.documentElement.scrollHeight + 24);
    iframe.style.height = `${contentHeight}px`;
    await waitAnimationFrames(win, 2);

    const { toCanvas } = await import('html-to-image');
    const canvas = await toCanvas(doc.body, {
      pixelRatio: 2,
      backgroundColor: '#FFFFFF',
      width: captureWidthPx,
      skipAutoScale: true,
    });

    const fileName = buildPdfFileName(title);
    await buildAndSavePdfFromCanvases([canvas], fileName, pageMode);
    return { ok: true, savedPath: fileName };
  } catch {
    return { ok: false, error: 'Não foi possível gerar o PDF diretamente neste navegador.' };
  } finally {
    iframe.remove();
  }
}

/**
 * Gera e baixa um PDF imprimível da tela/modal atual.
 * No aplicativo desktop (Electron), salva o PDF vetorial diretamente via caixa nativa.
 * No navegador, gera e baixa o arquivo `.pdf` diretamente no dispositivo.
 */
export async function exportCurrentViewAsPdf(
  title: string,
  mode: AppPrintPageMode = 'a4-portrait'
): Promise<PdfExportResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { ok: false, error: 'Ambiente indisponível para gerar PDF.' };
  }

  const desktopExport = window.ldDesktop?.exportPdf;
  if (typeof desktopExport === 'function') {
    const previousTitle = document.title;
    const previousMode = document.body.getAttribute('data-ld-print-mode');
    const cleanTitle = sanitizeDocumentTitle(title);

    if (cleanTitle) {
      document.title = cleanTitle;
    }
    document.body.setAttribute('data-ld-print-mode', mode);

    try {
      await new Promise((resolve) => window.setTimeout(resolve, 60));
      return await desktopExport({
        fileName: buildPdfFileName(title),
        pageMode: mode,
      });
    } catch {
      return { ok: false, error: 'Não foi possível gerar o arquivo PDF.' };
    } finally {
      document.title = previousTitle;
      if (previousMode === null) {
        document.body.removeAttribute('data-ld-print-mode');
      } else {
        document.body.setAttribute('data-ld-print-mode', previousMode);
      }
    }
  }

  return generateBrowserPdfFromCurrentView(title, mode);
}

/**
 * Gera e baixa um PDF imprimível a partir de um documento HTML autocontido.
 * No aplicativo desktop (Electron), renderiza em janela isolada sem scripts e salva o PDF.
 * No navegador, renderiza em quadro isolado sem scripts e baixa o `.pdf` diretamente.
 */
export async function exportHtmlDocumentAsPdf(
  html: string,
  title = 'Documento',
  pageMode: AppPrintPageMode = 'a4-portrait'
): Promise<PdfExportResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { ok: false, error: 'Ambiente indisponível para gerar PDF.' };
  }

  const desktopExport = window.ldDesktop?.exportPdf;
  if (typeof desktopExport === 'function') {
    try {
      const enhancedHtml = enhanceStandaloneHtmlForPrint(html, pageMode);
      return await desktopExport({
        fileName: buildPdfFileName(title),
        pageMode,
        html: enhancedHtml,
      });
    } catch {
      return { ok: false, error: 'Não foi possível gerar o arquivo PDF.' };
    }
  }

  return generateBrowserPdfFromHtml(html, title, pageMode);
}


