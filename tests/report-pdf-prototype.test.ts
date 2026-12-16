import { assertEquals, assertMatch } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { PDFDocument } from "npm:pdf-lib@1.17.1";
import { renderExecutivePdf } from "../supabase/functions/_shared/report-pdf-prototype.ts";

Deno.test("protótipo gera PDF A4 paisagem com múltiplas páginas", async () => {
  const bytes = await renderExecutivePdf({
    title: "Relatório executivo — homologação",
    period: "01/12/2026 a 07/12/2026",
    indicators: [
      { label: "Chamados avaliados", value: "128" },
      { label: "Conformidade", value: "96,4%" },
      { label: "Riscos altos", value: "3" },
      { label: "Pendências", value: "12" },
    ],
    sections: Array.from({ length: 8 }, (_, i) => ({
      title: `Seção de teste ${i + 1}`,
      lines: Array.from({ length: 12 }, (_, j) =>
        `DADOS FICTÍCIOS — NÃO OPERACIONAL. Linha ${j + 1} da seção ${i + 1} para validar quebra automática e paginação do documento.`),
    })),
  });
  assertMatch(new TextDecoder().decode(bytes.slice(0, 8)), /^%PDF-/);
  const loaded = await PDFDocument.load(bytes);
  assertEquals(loaded.getPageCount() > 1, true);
  const firstPage = loaded.getPage(0);
  assertEquals(Math.round(firstPage.getWidth()), 842);
  assertEquals(Math.round(firstPage.getHeight()), 595);
});
