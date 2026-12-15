"""
Gera prévias PDF/XLSX locais com tokens extraídos do manifesto v2.
Usa exclusivamente dados fictícios e não acessa rede, Drive, Supabase ou e-mail.
Dependências: reportlab e openpyxl.
"""
from pathlib import Path
import json
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, KeepTogether
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.chart import DoughnutChart, Reference

ROOT = Path(__file__).resolve().parent
manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
brand = manifest["brand"]
palette = brand["colors"]
pdf_cfg, excel_cfg = manifest["pdf"], manifest["excel"]
out_pdf = ROOT / "ARQUEM-preview-v2-SINTETICO.pdf"
out_xlsx = ROOT / "ARQUEM-preview-v2-SINTETICO.xlsx"

# Fixtures explicitamente fictícias: não representam resultados operacionais.
kpis = [("Registros avaliados", "12"), ("Conformes", "9"), ("Atenção", "2"), ("Críticos", "1")]
areas = [["Área demonstrativa", "Registros", "Conformes"],
         ["Suporte (fictício)", 5, 4], ["Produção (fictício)", 4, 3],
         ["Inteligência (fictício)", 3, 2]]
risks = [["Ponto de atenção (fictício)", "Impacto", "Ação sugerida"],
         ["Exemplo A", "Médio", "Revisar amostra"],
         ["Exemplo B", "Baixo", "Acompanhar tendência"]]

def hexcolor(value):
    return colors.HexColor(value)

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="ArquemTitle", parent=styles["Title"], fontName="Helvetica-Bold",
                          fontSize=19, leading=23, textColor=hexcolor(palette["primary"]), alignment=TA_LEFT))
styles.add(ParagraphStyle(name="ArquemSection", parent=styles["Heading2"], fontName="Helvetica-Bold",
                          fontSize=11, leading=14, textColor=hexcolor(palette["secondary"]), spaceBefore=8))
styles.add(ParagraphStyle(name="ArquemBody", parent=styles["BodyText"], fontName="Helvetica",
                          fontSize=8.5, leading=12, textColor=hexcolor(palette["text"])))
doc = SimpleDocTemplate(str(out_pdf), pagesize=A4,
    leftMargin=pdf_cfg["margins"]["left"], rightMargin=pdf_cfg["margins"]["right"],
    topMargin=pdf_cfg["margins"]["top"], bottomMargin=pdf_cfg["margins"]["bottom"])
story = [
    Paragraph("ARQUEM SISTEMAS", styles["ArquemBody"]),
    Paragraph("Relatório Executivo — Prévia visual v2", styles["ArquemTitle"]),
    Paragraph("Período demonstrativo · Dados integralmente fictícios · NÃO OPERACIONAL", styles["ArquemBody"]),
    Spacer(1, 7*mm), Paragraph("Indicadores de demonstração", styles["ArquemSection"])
]
card_data = [[Paragraph(f"<b>{v}</b><br/><font size='8'>{k}</font>", styles["ArquemBody"]) for k,v in kpis]]
cards = Table(card_data, colWidths=[(A4[0]-72)/4]*4, rowHeights=[18*mm])
cards.setStyle(TableStyle([
    ("BACKGROUND",(0,0),(-1,-1),hexcolor(palette["background"])),
    ("BOX",(0,0),(-1,-1),0.6,hexcolor("#D9E2EC")),
    ("INNERGRID",(0,0),(-1,-1),0.4,hexcolor("#D9E2EC")),
    ("LINEABOVE",(0,0),(-1,0),3,hexcolor(palette["accent"])),
    ("VALIGN",(0,0),(-1,-1),"MIDDLE"),("LEFTPADDING",(0,0),(-1,-1),8)
]))
story += [cards, Paragraph("Distribuição por área — fixture sintética", styles["ArquemSection"])]
tbl = Table(areas, repeatRows=1, colWidths=[75*mm,35*mm,35*mm])
tbl.setStyle(TableStyle([
    ("BACKGROUND",(0,0),(-1,0),hexcolor(palette["secondary"])),
    ("TEXTCOLOR",(0,0),(-1,0),colors.white),("FONTNAME",(0,0),(-1,0),"Helvetica-Bold"),
    ("GRID",(0,0),(-1,-1),0.4,hexcolor("#D9E2EC")),("ROWBACKGROUNDS",(0,1),(-1,-1),[colors.white,hexcolor("#F3F6FA")]),
    ("FONTSIZE",(0,0),(-1,-1),8),("PADDING",(0,0),(-1,-1),6)
]))
story += [tbl, Paragraph("Matriz de riscos demonstrativa", styles["ArquemSection"])]
risk_tbl = Table(risks, repeatRows=1, colWidths=[65*mm,30*mm,65*mm])
risk_tbl.setStyle(TableStyle([
    ("BACKGROUND",(0,0),(-1,0),hexcolor(palette["secondary"])),
    ("TEXTCOLOR",(0,0),(-1,0),colors.white),("FONTNAME",(0,0),(-1,0),"Helvetica-Bold"),
    ("GRID",(0,0),(-1,-1),0.4,hexcolor("#D9E2EC")),("ROWBACKGROUNDS",(0,1),(-1,-1),[colors.white,hexcolor("#F3F6FA")]),
    ("FONTSIZE",(0,0),(-1,-1),8),("PADDING",(0,0),(-1,-1),6)
]))
story += [risk_tbl, Paragraph("Recomendação: substituir esta fixture por dados operacionais apurados e validados antes de qualquer uso gerencial.", styles["ArquemBody"])]
doc.build(story)

wb = Workbook()
ws = wb.active
ws.title = "Painel Executivo"
ws.sheet_view.showGridLines = False
ws.merge_cells("A1:H1")
ws["A1"] = "ARQUEM SISTEMAS | RELATÓRIO EXECUTIVO — PRÉVIA V2"
ws["A1"].font = Font(name="Arial", size=16, bold=True, color="FFFFFF")
ws["A1"].fill = PatternFill("solid", fgColor=palette["primary"].lstrip("#"))
ws["A1"].alignment = Alignment(vertical="center")
ws.row_dimensions[1].height = 30
ws.merge_cells("A2:H2")
ws["A2"] = "DADOS FICTÍCIOS — NÃO OPERACIONAL"
ws["A2"].font = Font(name="Arial", size=10, bold=True, color="C00000")
for idx,(label,value) in enumerate(kpis):
    col = 1 + idx*2
    ws.cell(4,col,label).font = Font(bold=True,color="FFFFFF")
    ws.cell(4,col).fill = PatternFill("solid",fgColor=palette["secondary"].lstrip("#"))
    ws.cell(5,col,value).font = Font(size=16,bold=True,color=palette["primary"].lstrip("#"))
ws["A8"],ws["B8"],ws["C8"] = "Área demonstrativa","Registros","Conformes"
for row in areas[1:]:
    ws.append(row)
for cell in ws[8]:
    cell.fill=PatternFill("solid",fgColor=palette["secondary"].lstrip("#"))
    cell.font=Font(bold=True,color="FFFFFF")
for row in ws.iter_rows(min_row=9,max_row=11,min_col=1,max_col=3):
    for cell in row:
        cell.fill=PatternFill("solid",fgColor="F3F6FA" if cell.row%2 else "FFFFFF")
ws.freeze_panes="A9"
ws.auto_filter.ref="A8:C11"
ws.page_setup.orientation = "landscape"
ws.page_setup.fitToWidth = 1
ws.page_setup.fitToHeight = 1
ws.sheet_properties.pageSetUpPr.fitToPage = True
ws.print_area = "A1:H20"
for col,width in {"A":30,"B":16,"C":16,"D":16,"E":16,"F":16,"G":16,"H":16}.items():
    ws.column_dimensions[col].width=width
chart = DoughnutChart()
chart.title = "Registros fictícios por área"
chart.add_data(Reference(ws,min_col=2,min_row=8,max_row=11),titles_from_data=True)
chart.set_categories(Reference(ws,min_col=1,min_row=9,max_row=11))
chart.height,chart.width=7,12
ws.add_chart(chart,"E8")

risk_ws=wb.create_sheet("Indicadores")
for row in risks:
    risk_ws.append(row)
for cell in risk_ws[1]:
    cell.fill=PatternFill("solid",fgColor=palette["secondary"].lstrip("#"))
    cell.font=Font(bold=True,color="FFFFFF")
for col,width in {"A":34,"B":16,"C":38}.items():
    risk_ws.column_dimensions[col].width=width
risk_ws.freeze_panes="A2"
risk_ws.auto_filter.ref="A1:C3"
data_ws=wb.create_sheet("Dados")
data_ws.append(["Categoria","Quantidade","Natureza"])
for row in [["Conformes",9,"Fictício"],["Atenção",2,"Fictício"],["Críticos",1,"Fictício"]]:
    data_ws.append(row)
for cell in data_ws[1]:
    cell.fill=PatternFill("solid",fgColor=palette["secondary"].lstrip("#"))
    cell.font=Font(bold=True,color="FFFFFF")
for sheet in wb.worksheets:
    sheet.page_setup.orientation = "landscape"
    sheet.page_setup.fitToWidth = 1
    sheet.page_setup.fitToHeight = 1
    sheet.sheet_properties.pageSetUpPr.fitToPage = True
    sheet.print_area = sheet.dimensions
wb.save(out_xlsx)

# Reabre e verifica os dois binários gerados.
check = load_workbook(out_xlsx, data_only=False)
assert check.sheetnames == manifest["excel"]["sheetNames"]
assert len(check["Painel Executivo"]._charts) == 1
assert out_pdf.exists() and out_pdf.stat().st_size > 1500
assert out_xlsx.exists() and out_xlsx.stat().st_size > 1500
print(json.dumps({
  "ok": True, "operational_data": False,
  "pdf": {"file": out_pdf.name, "bytes": out_pdf.stat().st_size},
  "xlsx": {"file": out_xlsx.name, "bytes": out_xlsx.stat().st_size,
           "sheets": check.sheetnames, "charts": len(check["Painel Executivo"]._charts)}
}, ensure_ascii=False, indent=2))
