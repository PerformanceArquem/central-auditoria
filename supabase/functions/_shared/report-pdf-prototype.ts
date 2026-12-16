import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "npm:pdf-lib@1.17.1";

export type ExecutivePdfInput = {
  title: string;
  period: string;
  indicators: Array<{ label: string; value: string }>;
  sections: Array<{ title: string; lines: string[] }>;
  confidentiality?: string;
};

const PAGE = { width: 841.89, height: 595.28 }; // A4 landscape, points
const MARGIN = 34;
const COLORS = {
  primary: rgb(8 / 255, 43 / 255, 85 / 255),
  secondary: rgb(18 / 255, 74 / 255, 131 / 255),
  accent: rgb(8 / 255, 166 / 255, 184 / 255),
  background: rgb(1, 1, 1),
  text: rgb(38 / 255, 56 / 255, 74 / 255),
  muted: rgb(100 / 255, 116 / 255, 139 / 255),
  border: rgb(217 / 255, 226 / 255, 236 / 255),
  pale: rgb(245 / 255, 248 / 255, 251 / 255),
};

function roundedPath(width: number, height: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const k = 0.5522847498 * r;
  return [
    `M ${r} 0`, `L ${width - r} 0`,
    `C ${width - r + k} 0 ${width} ${r - k} ${width} ${r}`,
    `L ${width} ${height - r}`,
    `C ${width} ${height - r + k} ${width - r + k} ${height} ${width - r} ${height}`,
    `L ${r} ${height}`,
    `C ${r - k} ${height} 0 ${height - r + k} 0 ${height - r}`,
    `L 0 ${r}`,
    `C 0 ${r - k} ${r - k} 0 ${r} 0 Z`,
  ].join(" ");
}

function drawRoundedCard(page: PDFPage, x: number, y: number, width: number, height: number) {
  page.drawSvgPath(roundedPath(width, height, 8), {
    x, y, color: COLORS.pale, borderColor: COLORS.border, borderWidth: 0.8,
  });
  page.drawRectangle({ x, y: y + height - 4, width, height: 4, color: COLORS.accent });
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !line) line = candidate;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

export async function renderExecutivePdf(input: ExecutivePdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(input.title);
  pdf.setSubject(`Relatório executivo ARQUEM — ${input.period}`);
  pdf.setProducer("ARQUEM Central de Auditoria — protótipo isolado");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const pages: PDFPage[] = [];
  let page = pdf.addPage([PAGE.width, PAGE.height]);
  pages.push(page);
  let cursorY = PAGE.height - 96;

  const drawHeader = (target: PDFPage) => {
    target.drawRectangle({ x: 0, y: PAGE.height - 76, width: PAGE.width, height: 76, color: COLORS.primary });
    target.drawText("ARQUEM SISTEMAS  |  CENTRAL DE AUDITORIA", {
      x: MARGIN, y: PAGE.height - 30, size: 9, font: bold, color: rgb(1, 1, 1),
    });
    target.drawText(input.title, {
      x: MARGIN, y: PAGE.height - 53, size: 17, font: bold, color: rgb(1, 1, 1),
      maxWidth: PAGE.width - 2 * MARGIN,
    });
    target.drawText(`Período: ${input.period}`, {
      x: PAGE.width - 240, y: PAGE.height - 30, size: 9, font: regular, color: rgb(1, 1, 1),
    });
  };
  drawHeader(page);

  const newPage = () => {
    page = pdf.addPage([PAGE.width, PAGE.height]);
    pages.push(page);
    drawHeader(page);
    cursorY = PAGE.height - 96;
  };

  // Cards de indicadores com cantos arredondados
  const cards = input.indicators ?? [];
  const gap = 10;
  const columns = Math.max(1, Math.min(4, cards.length || 1));
  const cardWidth = (PAGE.width - 2 * MARGIN - gap * (columns - 1)) / columns;
  const cardHeight = 58;
  cards.forEach((item, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    if (row > 0 && col === 0 && cursorY - cardHeight < 100) newPage();
    const x = MARGIN + col * (cardWidth + gap);
    const y = cursorY - cardHeight - row * (cardHeight + 9);
    drawRoundedCard(page, x, y, cardWidth, cardHeight);
    page.drawText(String(item.label).slice(0, 70), {
      x: x + 12, y: y + 34, size: 8, font: regular, color: COLORS.muted,
      maxWidth: cardWidth - 24,
    });
    page.drawText(String(item.value).slice(0, 45), {
      x: x + 12, y: y + 13, size: 17, font: bold, color: COLORS.primary,
      maxWidth: cardWidth - 24,
    });
  });
  cursorY -= Math.ceil(cards.length / columns) * (cardHeight + 9) + 12;

  // Seções e texto com quebra de página
  for (const section of input.sections ?? []) {
    if (cursorY < 88) newPage();
    page.drawText(section.title, {
      x: MARGIN, y: cursorY, size: 11, font: bold, color: COLORS.secondary,
    });
    cursorY -= 18;
    for (const rawLine of section.lines ?? []) {
      const lines = wrap(rawLine, regular, 9, PAGE.width - 2 * MARGIN - 12);
      for (const line of lines) {
        if (cursorY < 66) newPage();
        page.drawText(line, { x: MARGIN + 8, y: cursorY, size: 9, font: regular, color: COLORS.text });
        cursorY -= 13;
      }
    }
    cursorY -= 10;
  }

  // Rodapé em todas as páginas, com paginação dinâmica gravada no PDF.
  pages.forEach((p, index) => {
    p.drawLine({
      start: { x: MARGIN, y: 39 }, end: { x: PAGE.width - MARGIN, y: 39 },
      thickness: 0.7, color: COLORS.border,
    });
    p.drawText(input.confidentiality ?? "Uso interno — ARQUEM SISTEMAS", {
      x: MARGIN, y: 24, size: 7, font: regular, color: COLORS.muted,
    });
    p.drawText(`Página ${index + 1} de ${pages.length}`, {
      x: PAGE.width - MARGIN - 90, y: 24, size: 7, font: regular, color: COLORS.muted,
    });
  });

  return await pdf.save();
}
