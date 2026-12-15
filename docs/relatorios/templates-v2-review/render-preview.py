"""
Prévia executiva ARQUEM v2 — layout de dashboard baseado na referência visual aprovada.
Somente dados sintéticos. Sem rede, Google Services, Supabase, Storage ou e-mail.
"""
from pathlib import Path
import json
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_CENTER
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak,
    KeepTogether, Flowable
)
from reportlab.graphics.shapes import Drawing, String, Rect, Circle, Line
from reportlab.graphics.charts.piecharts import Pie
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.charts.linecharts import HorizontalLineChart
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.chart import DoughnutChart, BarChart, LineChart, Reference
from openpyxl.chart.label import DataLabelList

ROOT = Path(__file__).resolve().parent
manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
brand = manifest["brand"]
C = brand["colors"]
NAVY, BLUE, CYAN, PALE, TEXT = [colors.HexColor(C[k]) for k in
    ("primary", "secondary", "accent", "background", "text")]
WHITE = colors.white
LIGHT_BLUE = colors.HexColor("#E7F2FA")
MUTED = colors.HexColor("#64748B")
GREEN = colors.HexColor("#079B62")
AMBER = colors.HexColor("#E5A23B")
GRID = colors.HexColor("#D9E2EC")
PAGE_BASE = {"A4": A4}[manifest["pdf"]["pageSize"]]
PAGE = landscape(PAGE_BASE) if manifest["pdf"]["orientation"] == "landscape" else PAGE_BASE
PDF_MARGINS = manifest["pdf"]["margins"]  # pontos, conforme contrato do manifesto
OUT_PDF = ROOT / "ARQUEM-dashboard-executivo-v2-SINTETICO.pdf"
OUT_XLSX = ROOT / "ARQUEM-dashboard-executivo-v2-SINTETICO.xlsx"

# Números inteiramente fictícios para validar composição, hierarquia e gráficos.
months = ["Ago/26", "Set/26", "Out/26", "Nov/26"]
entries = [1120, 1150, 1180, 1248]
exits = [1085, 1102, 1137, 1176]
balances = [35, 48, 43, 72]
areas = [("Produção", 749), ("Suporte", 312), ("Outros", 187)]
kpis = [
    ("ENTRADAS", "1.248", "+8,2%", "vs. período anterior", ""),
    ("SAÍDAS", "1.176", "+6,1%", "vs. período anterior", ""),
    ("SALDO DO PERÍODO", "72", "+20,0%", "vs. período anterior", ""),
    ("TEMPO MÉDIO DE PERMANÊNCIA", "4,8 dias", "-0,6 dia", "vs. período anterior", ""),
]
analysis = (
    "O período demonstrativo apresentou 1.248 entradas e 1.176 saídas, "
    "resultando em saldo positivo de 72 demandas. A área de Produção concentrou "
    "60% das entradas. O tempo médio de permanência foi de 4,8 dias."
)
highlights = [
    "Crescimento demonstrativo de 8,2% nas entradas.",
    "Saldo positivo demonstrativo de 72 demandas.",
    "Redução demonstrativa de 0,6 dia na permanência média.",
]
alerts = [
    "Acompanhar a evolução da fila de Suporte e suas entradas.",
    "Monitorar demandas críticas e cumprimento dos SLAs.",
]
action = "Reforçar a monitoração da fila, acompanhar as áreas e validar eventuais gargalos no atendimento."

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="Brand", parent=styles["Normal"], fontName="Helvetica-Bold",
    fontSize=8, leading=10, textColor=WHITE))
styles.add(ParagraphStyle(name="MainTitle", parent=styles["Title"], fontName="Helvetica-Bold",
    fontSize=20, leading=22, alignment=TA_LEFT, textColor=WHITE, spaceAfter=1))
styles.add(ParagraphStyle(name="SubTitle", parent=styles["Normal"], fontName="Helvetica-Bold",
    fontSize=11, leading=13, textColor=colors.HexColor("#9DE6F4")))
styles.add(ParagraphStyle(name="CardLabel", parent=styles["Normal"], fontName="Helvetica-Bold",
    fontSize=8, leading=10, textColor=NAVY))
styles.add(ParagraphStyle(name="CardValue", parent=styles["Normal"], fontName="Helvetica-Bold",
    fontSize=20, leading=22, textColor=NAVY))
styles.add(ParagraphStyle(name="CardDelta", parent=styles["Normal"], fontName="Helvetica-Bold",
    fontSize=7, leading=9, textColor=GREEN))
styles.add(ParagraphStyle(name="PanelTitle", parent=styles["Normal"], fontName="Helvetica-Bold",
    fontSize=10, leading=12, textColor=WHITE))
styles.add(ParagraphStyle(name="BodySmall", parent=styles["Normal"], fontName="Helvetica",
    fontSize=8, leading=11, textColor=NAVY))
styles.add(ParagraphStyle(name="BodyBold", parent=styles["Normal"], fontName="Helvetica-Bold",
    fontSize=8, leading=11, textColor=NAVY))
styles.add(ParagraphStyle(name="Footer", parent=styles["Normal"], fontName="Helvetica-Bold",
    fontSize=8, leading=10, textColor=WHITE))

class DonutFlowable(Flowable):
    def __init__(self, values, labels, center, center_label, width=88*mm, height=47*mm):
        super().__init__(); self.values=values; self.labels=labels; self.center=center
        self.center_label=center_label; self.width=width; self.height=height
    def draw(self):
        d=Drawing(self.width,self.height)
        pie=Pie(); pie.x=1; pie.y=6; pie.width=32*mm; pie.height=32*mm
        pie.data=self.values; pie.labels=None; pie.startAngle=90; pie.direction="clockwise"
        pie.slices.strokeWidth=1; pie.slices.strokeColor=WHITE
        pie.slices[0].fillColor=BLUE; pie.slices[1].fillColor=CYAN
        if len(self.values)>2: pie.slices[2].fillColor=colors.HexColor("#929292")
        d.add(pie)
        # ReportLab oferece Pie, não Doughnut: o círculo branco central cria o efeito anelar.
        d.add(Circle(17*mm,22*mm,7*mm,fillColor=WHITE,strokeColor=WHITE))
        d.add(String(17*mm,22*mm,self.center,textAnchor="middle",fontName="Helvetica-Bold",
                     fontSize=11,fillColor=NAVY))
        d.add(String(17*mm,16*mm,self.center_label,textAnchor="middle",fontName="Helvetica",
                     fontSize=5.8,fillColor=NAVY))
        label_x=35*mm
        value_x=self.width-2*mm
        y=self.height-12
        for i,(lab,val) in enumerate(zip(self.labels,self.values)):
            col=[BLUE,CYAN,colors.HexColor("#929292")][i%3]
            d.add(Circle(label_x,y,1.7,fillColor=col,strokeColor=col))
            d.add(String(label_x+3*mm,y-2,lab,fontName="Helvetica-Bold",fontSize=6.5,fillColor=NAVY))
            d.add(String(value_x,y-2,f"{val:,}".replace(",","."),textAnchor="end",
                         fontName="Helvetica",fontSize=6.5,fillColor=NAVY))
            y-=10
        d.drawOn(self.canv,0,0)

class TrendFlowable(Flowable):
    def __init__(self,width=132*mm,height=47*mm):
        super().__init__(); self.width=width; self.height=height
    def draw(self):
        d=Drawing(self.width,self.height)
        chart=VerticalBarChart(); chart.x=12; chart.y=12; chart.width=self.width-20; chart.height=self.height-30
        chart.data=[entries,exits]; chart.categoryAxis.categoryNames=months
        chart.categoryAxis.labels.fontName="Helvetica"; chart.categoryAxis.labels.fontSize=7
        chart.valueAxis.valueMin=0; chart.valueAxis.valueMax=1400; chart.valueAxis.valueStep=350
        chart.valueAxis.labels.fontName="Helvetica"; chart.valueAxis.labels.fontSize=7
        chart.bars[0].fillColor=BLUE; chart.bars[1].fillColor=CYAN
        chart.groupSpacing=8; chart.barWidth=10
        chart.valueAxis.strokeColor=GRID; chart.categoryAxis.strokeColor=GRID
        d.add(chart)
        # O saldo não é sobreposto às barras: usa escala própria e não deve
        # parecer comparável ao volume de entradas/saídas.
        saldo_text = "Saldo mensal: " + "  |  ".join(
            f"{mes}: {valor}" for mes, valor in zip(months, balances)
        )
        d.add(String(12, self.height-7, "Entradas: azul   |   Saídas: ciano",
                     fontName="Helvetica-Bold", fontSize=6.0, fillColor=NAVY))
        d.add(String(self.width-2, self.height-7, "Saldo mensal: " + "  |  ".join(
                     f"{mes}: {valor}" for mes, valor in zip(months, balances)),
                     textAnchor="end", fontName="Helvetica-Bold", fontSize=5.6, fillColor=GREEN))
        d.drawOn(self.canv,0,0)

def panel(title, body, width):
    heading=Table([[Paragraph(title,styles["PanelTitle"])]],colWidths=[width],rowHeights=[9*mm])
    heading.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,-1),NAVY),("LEFTPADDING",(0,0),(-1,-1),8),
        ("VALIGN",(0,0),(-1,-1),"MIDDLE")]))
    content=Table([[body]],colWidths=[width],rowHeights=[52*mm])
    content.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,-1),WHITE),("BOX",(0,0),(-1,-1),0.5,GRID),
        ("LEFTPADDING",(0,0),(-1,-1),7),("RIGHTPADDING",(0,0),(-1,-1),7),
        ("TOPPADDING",(0,0),(-1,-1),5),("BOTTOMPADDING",(0,0),(-1,-1),4),("VALIGN",(0,0),(-1,-1),"TOP")]))
    return [heading,content]

def on_page(canvas,doc):
    canvas.saveState()
    w,h=PAGE
    canvas.setFillColor(NAVY); canvas.rect(0,h-29*mm,w,29*mm,fill=1,stroke=0)
    canvas.setFillColor(CYAN); canvas.rect(0,h-29*mm,3*mm,29*mm,fill=1,stroke=0)
    # Marca tipográfica provisória; não simula nem inventa o arquivo oficial do logotipo.
    canvas.setFillColor(colors.HexColor("#23A9E0"))
    p=canvas.beginPath(); p.moveTo(10*mm,h-22*mm); p.lineTo(17*mm,h-6*mm); p.lineTo(24*mm,h-22*mm)
    p.lineTo(20*mm,h-22*mm); p.lineTo(17*mm,h-13*mm); p.lineTo(14*mm,h-22*mm); p.close()
    canvas.drawPath(p,fill=1,stroke=0)
    canvas.setFillColor(WHITE); canvas.setFont("Helvetica-Bold",14); canvas.drawString(28*mm,h-14*mm,"ARQUEM")
    canvas.setFont("Helvetica",5.5); canvas.drawString(28*mm,h-19*mm,"S I S T E M A S")
    canvas.setStrokeColor(colors.HexColor("#8BBBD4")); canvas.line(66*mm,h-5*mm,66*mm,h-24*mm)
    canvas.setFont("Helvetica-Bold",18); canvas.drawString(78*mm,h-12*mm,"Central de Auditoria")
    canvas.setFillColor(colors.HexColor("#9DE6F4")); canvas.setFont("Helvetica-Bold",10)
    canvas.drawString(78*mm,h-19*mm,"Relatório Executivo — Entradas e Saídas")
    canvas.setFillColor(WHITE); canvas.setFont("Helvetica-Bold",8)
    canvas.drawRightString(w-10*mm,h-11*mm,"PERÍODO ANALISADO")
    canvas.setFont("Helvetica",8); canvas.drawRightString(w-10*mm,h-17*mm,"01/11/2026 a 30/11/2026")
    canvas.setFillColor(NAVY); canvas.rect(0,0,w,13*mm,fill=1,stroke=0)
    canvas.setFillColor(CYAN); canvas.rect(w-36*mm,0,36*mm,2*mm,fill=1,stroke=0)
    canvas.setFillColor(WHITE); canvas.setFont("Helvetica-Bold",8)
    canvas.drawString(10*mm,5*mm,"PLANO DE AÇÃO")
    canvas.setFont("Helvetica",7.5)
    canvas.drawString(42*mm,5*mm,action[:135])
    canvas.setFont("Helvetica-Bold",8); canvas.drawRightString(w-8*mm,5*mm,"ARQUEM")
    canvas.restoreState()

doc=SimpleDocTemplate(str(OUT_PDF),pagesize=PAGE,
                      leftMargin=PDF_MARGINS["left"],rightMargin=PDF_MARGINS["right"],
                      topMargin=PDF_MARGINS["top"],bottomMargin=PDF_MARGINS["bottom"])
story=[]
# KPI cards row
cards=[]
for label,value,delta,caption,icon in kpis:
    cell=Table([[Paragraph(label,styles["CardLabel"])],
                [Paragraph(value,styles["CardValue"])],
                [Paragraph(f"▲ {delta} {caption}",styles["CardDelta"])]],
               colWidths=[(PAGE[0]-30*mm)/4],rowHeights=[7*mm,12*mm,7*mm])
    cell.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,-1),LIGHT_BLUE),("BOX",(0,0),(-1,-1),0.5,GRID),
        ("LINEBEFORE",(0,0),(0,-1),2.5,CYAN),("VALIGN",(0,0),(-1,-1),"MIDDLE"),
        ("LEFTPADDING",(0,0),(-1,-1),5),("RIGHTPADDING",(0,0),(-1,-1),4)]))
    cards.append(cell)
row=Table([cards],colWidths=[(PAGE[0]-18*mm)/4]*4)
row.setStyle(TableStyle([("VALIGN",(0,0),(-1,-1),"TOP"),("LEFTPADDING",(0,0),(-1,-1),2),
                         ("RIGHTPADDING",(0,0),(-1,-1),2)]))
story += [row,Spacer(1,4*mm)]
# Three chart panels
chart_row=Table([[panel("PARTICIPAÇÃO NO PERÍODO",DonutFlowable([1248,1176],["Entradas","Saídas"],"1.248"),(PAGE[0]-26*mm)*0.29),
                  panel("EVOLUÇÃO DO PERÍODO",TrendFlowable(),(PAGE[0]-26*mm)*0.43),
                  panel("POR ÁREA",DonutFlowable([749,312,187],["Produção","Suporte","Outros"],"1.248"),(PAGE[0]-26*mm)*0.28)]],
                colWidths=[(PAGE[0]-26*mm)*0.29,(PAGE[0]-26*mm)*0.43,(PAGE[0]-26*mm)*0.28])
chart_row.setStyle(TableStyle([("VALIGN",(0,0),(-1,-1),"TOP"),("LEFTPADDING",(0,0),(-1,-1),2),
                               ("RIGHTPADDING",(0,0),(-1,-1),2)]))
# Flatten panel flowables into table cells to retain precise panel structure.
def panel_cell(title, flowable, width):
    h=Table([[Paragraph(title,styles["PanelTitle"])]],colWidths=[width],rowHeights=[9*mm])
    h.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,-1),NAVY),("LEFTPADDING",(0,0),(-1,-1),7),("VALIGN",(0,0),(-1,-1),"MIDDLE")]))
    b=Table([[flowable]],colWidths=[width],rowHeights=[49*mm])
    b.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,-1),WHITE),("BOX",(0,0),(-1,-1),0.5,GRID),("VALIGN",(0,0),(-1,-1),"MIDDLE")]))
    return [h,b]
w_total=PAGE[0]-22*mm
w1,w2,w3=w_total*.29,w_total*.43,w_total*.28
p1=panel_cell("PARTICIPAÇÃO NO PERÍODO",DonutFlowable([1248,1176],["Entradas","Saídas"],"2.424","Movimentações",w1-3*mm,48*mm),w1)
p2=panel_cell("EVOLUÇÃO DO PERÍODO",TrendFlowable(w2-3*mm,48*mm),w2)
p3=panel_cell("POR ÁREA",DonutFlowable([749,312,187],["Produção","Suporte","Outros"],"1.248","Demandas",w3-3*mm,48*mm),w3)
# Nested 2-row table in each cell
def stack(parts): return Table([[parts[0]],[parts[1]]],colWidths=[parts[0]._argW[0]],style=TableStyle([("LEFTPADDING",(0,0),(-1,-1),0),("RIGHTPADDING",(0,0),(-1,-1),0),("TOPPADDING",(0,0),(-1,-1),0),("BOTTOMPADDING",(0,0),(-1,-1),0)]))
charts=Table([[stack(p1),stack(p2),stack(p3)]],colWidths=[w1,w2,w3])
charts.setStyle(TableStyle([("VALIGN",(0,0),(-1,-1),"TOP"),("LEFTPADDING",(0,0),(-1,-1),1),("RIGHTPADDING",(0,0),(-1,-1),1)]))
story += [charts,Spacer(1,3*mm)]
# Executive narrative, highlights, recommendations
analysis_cell=Table([[Paragraph("ANÁLISE EXECUTIVA",styles["PanelTitle"])],
                     [Paragraph(analysis,styles["BodySmall"])]],colWidths=[w_total*.37],rowHeights=[9*mm,35*mm])
analysis_cell.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),NAVY),("BACKGROUND",(0,1),(-1,-1),WHITE),
    ("BOX",(0,0),(-1,-1),0.5,GRID),("LEFTPADDING",(0,0),(-1,-1),7),("RIGHTPADDING",(0,0),(-1,-1),7),
    ("TOPPADDING",(0,1),(-1,-1),7),("VALIGN",(0,0),(-1,-1),"TOP")]))
highlight_body=[Paragraph("+  "+x,styles["BodyBold"]) for x in highlights]
high_cell=Table([[Paragraph("PRINCIPAIS DESTAQUES",styles["PanelTitle"])],
                 [Table([[p] for p in highlight_body],colWidths=[w_total*.29-12*mm])]],
                colWidths=[w_total*.29],rowHeights=[9*mm,35*mm])
high_cell.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),NAVY),("BACKGROUND",(0,1),(-1,-1),WHITE),
    ("BOX",(0,0),(-1,-1),0.5,GRID),("LEFTPADDING",(0,0),(-1,-1),7),("RIGHTPADDING",(0,0),(-1,-1),7),
    ("TOPPADDING",(0,1),(-1,-1),6),("VALIGN",(0,0),(-1,-1),"TOP")]))
alert_body=[Paragraph("!  "+x,styles["BodySmall"]) for x in alerts]
alert_cell=Table([[Paragraph("PONTOS DE ATENÇÃO E RECOMENDAÇÕES",styles["PanelTitle"])],
                  [Table([[p] for p in alert_body],colWidths=[w_total*.34-12*mm])]],
                 colWidths=[w_total*.34],rowHeights=[9*mm,35*mm])
alert_cell.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),NAVY),("BACKGROUND",(0,1),(-1,-1),WHITE),
    ("BOX",(0,0),(-1,-1),0.5,GRID),("LEFTPADDING",(0,0),(-1,-1),7),("RIGHTPADDING",(0,0),(-1,-1),7),
    ("TOPPADDING",(0,1),(-1,-1),6),("VALIGN",(0,0),(-1,-1),"TOP")]))
bottom=Table([[analysis_cell,high_cell,alert_cell]],colWidths=[w_total*.37,w_total*.29,w_total*.34])
bottom.setStyle(TableStyle([("VALIGN",(0,0),(-1,-1),"TOP"),("LEFTPADDING",(0,0),(-1,-1),1),("RIGHTPADDING",(0,0),(-1,-1),1)]))
story.append(bottom)
doc.build(story,onFirstPage=on_page,onLaterPages=on_page)

# XLSX dashboard com mesma hierarquia visual, dados e gráficos editáveis.
wb=Workbook(); ws=wb.active; ws.title="Painel Executivo"; ws.sheet_view.showGridLines=False
navy=C["primary"].lstrip("#"); blue=C["secondary"].lstrip("#"); cyan=C["accent"].lstrip("#")
def fill(cell,color): cell.fill=PatternFill("solid",fgColor=color)
def header_row(sheet,row,start,end):
    for cells in sheet.iter_rows(min_row=row,max_row=row,min_col=start,max_col=end):
        for cell in cells:
            fill(cell,blue); cell.font=Font(name="Arial",bold=True,color="FFFFFF",size=10)
ws.merge_cells("A1:N2"); ws["A1"]="ARQUEM SISTEMAS  |  CENTRAL DE AUDITORIA  |  RELATÓRIO EXECUTIVO"
ws["A1"].font=Font(name="Arial",size=17,bold=True,color="FFFFFF"); fill(ws["A1"],navy); ws["A1"].alignment=Alignment(vertical="center")
ws.merge_cells("A3:N3"); ws["A3"]="ENTRADAS E SAÍDAS DA PRODUÇÃO  |  01/11/2026 A 30/11/2026  |  DADOS FICTÍCIOS — NÃO OPERACIONAL"
ws["A3"].font=Font(name="Arial",size=10,bold=True,color="9DE6F4"); fill(ws["A3"],navy)
for i,(label,value,delta,caption,icon) in enumerate(kpis):
    col=1+i*3
    ws.merge_cells(start_row=5,start_column=col,end_row=5,end_column=col+2)
    ws.cell(5,col,label); ws.cell(5,col).font=Font(bold=True,color=navy,size=10); fill(ws.cell(5,col),"E7F2FA")
    ws.merge_cells(start_row=6,start_column=col,end_row=7,end_column=col+2)
    ws.cell(6,col,value); ws.cell(6,col).font=Font(bold=True,color=navy,size=20); fill(ws.cell(6,col),"E7F2FA")
    ws.merge_cells(start_row=8,start_column=col,end_row=8,end_column=col+2)
    ws.cell(8,col,f"{delta} {caption}"); ws.cell(8,col).font=Font(bold=True,color="079B62",size=9); fill(ws.cell(8,col),"E7F2FA")
# Trend source data
ws["A11"]="Mês"; ws["B11"]="Entradas"; ws["C11"]="Saídas"; ws["D11"]="Saldo (diferença)"
for cell in ws[11][:4]: fill(cell,blue); cell.font=Font(bold=True,color="FFFFFF")
for idx,m in enumerate(months,12):
    ws.cell(idx,1,m); ws.cell(idx,2,entries[idx-12]); ws.cell(idx,3,exits[idx-12]); ws.cell(idx,4,balances[idx-12])
# area source data
ws["F11"]="Área"; ws["G11"]="Entradas"
for cell in ws[11][5:7]: fill(cell,blue); cell.font=Font(bold=True,color="FFFFFF")
for idx,(name,val) in enumerate(areas,12): ws.cell(idx,6,name); ws.cell(idx,7,val)
bar=BarChart(); bar.type="col"; bar.style=10; bar.title="Evolução mensal — entradas e saídas"; bar.y_axis.title="Quantidade de eventos"; bar.x_axis.title="Mês"
bar.add_data(Reference(ws,min_col=2,max_col=3,min_row=11,max_row=15),titles_from_data=True)
bar.set_categories(Reference(ws,min_col=1,min_row=12,max_row=15)); bar.height=7; bar.width=13
ws.add_chart(bar,"A17")
ws.merge_cells("A16:D16"); ws["A16"]="O gráfico compara volumes de entradas e saídas; saldo mensal aparece separado na coluna D."; ws["A16"].font=Font(italic=True,color="079B62",size=9)
# Explicit two-category share data in dedicated source cells
ws["I11"]="Tipo"; ws["J11"]="Quantidade"; ws["I12"]="Entradas"; ws["J12"]=1248; ws["I13"]="Saídas"; ws["J13"]=1176
donut= DoughnutChart(); donut.title="Participação no período"; donut.add_data(Reference(ws,min_col=10,min_row=11,max_row=13),titles_from_data=True)
donut.set_categories(Reference(ws,min_col=9,min_row=12,max_row=13)); donut.height=7; donut.width=10
ws.add_chart(donut,"F17")
area_chart=DoughnutChart(); area_chart.title="Entradas por área"
area_chart.add_data(Reference(ws,min_col=7,min_row=11,max_row=14),titles_from_data=True)
area_chart.set_categories(Reference(ws,min_col=6,min_row=12,max_row=14)); area_chart.height=7; area_chart.width=10
ws.add_chart(area_chart,"K17")
# Executive text blocks
for row,title,body,start,end in [
    (33,"ANÁLISE EXECUTIVA",analysis,1,5),
    (33,"PRINCIPAIS DESTAQUES","\n".join("✓ "+x for x in highlights),6,9),
    (33,"PONTOS DE ATENÇÃO E RECOMENDAÇÕES","\n".join("! "+x for x in alerts),10,14)]:
    ws.merge_cells(start_row=row,start_column=start,end_row=row,end_column=end)
    c=ws.cell(row,start,title); c.font=Font(bold=True,color="FFFFFF"); fill(c,navy)
    ws.merge_cells(start_row=row+1,start_column=start,end_row=row+5,end_column=end)
    c=ws.cell(row+1,start,body); c.alignment=Alignment(wrap_text=True,vertical="top")
    c.font=Font(name="Arial",size=10,color=navy); fill(c,"F3F8FC")
ws.merge_cells("A40:N41"); ws["A40"]="PLANO DE AÇÃO  |  "+action
ws["A40"].font=Font(bold=True,color="FFFFFF",size=10); fill(ws["A40"],navy); ws["A40"].alignment=Alignment(wrap_text=True,vertical="center")
for col in range(1,15): ws.column_dimensions[chr(64+col)].width=14
ws.freeze_panes="A11"; ws.sheet_properties.pageSetUpPr.fitToPage=True
ws.page_setup.orientation="landscape"; ws.page_setup.fitToWidth=1; ws.page_setup.fitToHeight=1
ws.print_area="A1:N41"
# Details tabs
for title,headers,rows in [
    ("Indicadores",["Indicador","Valor","Variação","Observação"],[[k,v,d,cap] for k,v,d,cap,_ in kpis]),
    ("Dados",["Mês","Entradas","Saídas","Saldo"],[[m,e,x,b] for m,e,x,b in zip(months,entries,exits,balances)]+[[f"Área: {a}",v,"",""] for a,v in areas])]:
    sh=wb.create_sheet(title); sh.append(headers)
    for row in rows: sh.append(row)
    header_row(sh,1,1,len(headers)); sh.freeze_panes="A2"; sh.auto_filter.ref=sh.dimensions
    for col in range(1,len(headers)+1): sh.column_dimensions[chr(64+col)].width=24
    sh.sheet_properties.pageSetUpPr.fitToPage=True; sh.page_setup.orientation="landscape"; sh.page_setup.fitToWidth=1
wb.save(OUT_XLSX)
# Round-trip checks
check=load_workbook(OUT_XLSX,data_only=False)
assert check.sheetnames==manifest["excel"]["sheetNames"]
assert len(check["Painel Executivo"]._charts)==3
assert OUT_PDF.exists() and OUT_PDF.stat().st_size>5000
assert OUT_XLSX.exists() and OUT_XLSX.stat().st_size>5000
print(json.dumps({"ok":True,"operational_data":False,"pdf":OUT_PDF.name,
 "pdf_bytes":OUT_PDF.stat().st_size,"xlsx":OUT_XLSX.name,"xlsx_bytes":OUT_XLSX.stat().st_size,
 "sheets":check.sheetnames,"charts":len(check["Painel Executivo"]._charts)},ensure_ascii=False,indent=2))
