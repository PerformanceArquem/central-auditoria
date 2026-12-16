/**
 * Adaptador visual v2 compatível com Google Apps Script V8.
 * Recebe somente tokens já validados pelo backend; não faz I/O.
 * O chamador pode omitir templateTokensV2 para manter o tema legado.
 */
function arquemReportTemplateStylesV2_(packet) {
  var source = packet && packet.templateTokensV2;
  if (!source || typeof source !== 'object') return null;
  var pdf = source.pdf || {}, excel = source.excel || {}, email = source.email || {};
  var color = function(value, fallback) {
    return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
  };
  var font = function(value, fallback) {
    if (typeof value !== 'string') return fallback;
    var safe = value.replace(/[^a-zA-Z0-9 ,_-]/g, '').trim();
    return safe || fallback;
  };
  var number = function(value, fallback, min, max) {
    var n = Number(value);
    return isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  var brand = source.brand || {}, brandColors = brand.colors || {};
  return {
    // The workbook detail-sheet renderer uses the validated brand background
    // for alternating rows. Keep this token in the Apps Script bridge too.
    brand: { colors: { background: color(brandColors.background, '#FFFFFF') } },
    pdf: {
      titleColor: color(pdf.titleColor, '#082B55'),
      headingColor: color(pdf.headingColor, '#124A83'),
      bodyColor: color(pdf.bodyColor, '#26384A'),
      backgroundColor: color(pdf.backgroundColor, '#FFFFFF'),
      alternateRowColor: color(pdf.alternateRowColor, '#F0F4FA'),
      fontFamily: font(pdf.fontFamily, 'Arial'),
      spacingUnit: number(pdf.spacingUnit, 8, 1, 32),
      layout: {
        pageSize: String(pdf.pageSize || 'A4'),
        orientation: String(pdf.orientation || 'landscape'),
        margins: pdf.margins || {top:94,right:26,bottom:48,left:26},
        title: pdf.title || {size:20,weight:'bold',color:'#082B55'},
        sectionHeading: pdf.sectionHeading || {size:11,weight:'bold',color:'#124A83'},
        body: pdf.body || {size:9,color:'#26384A'},
        indicatorCards: pdf.indicatorCards || {columns:4,gap:8,borderRadius:6,accentTopBorder:true,layout:'horizontal'},
        tables: pdf.tables || {headerFill:'#124A83',headerText:'#FFFFFF',alternateRows:true,grid:'#D9E2EC'},
        footer: pdf.footer || {includePageNumber:true,includePeriod:true,includeConfidentiality:true,actionPlanBand:true},
        colors: {
          title: color(pdf.title && pdf.title.color, '#082B55'),
          heading: color(pdf.sectionHeading && pdf.sectionHeading.color, '#124A83'),
          body: color(pdf.body && pdf.body.color, '#26384A'),
          tableHeader: color(pdf.tables && pdf.tables.headerFill, '#124A83'),
          tableHeaderText: color(pdf.tables && pdf.tables.headerText, '#FFFFFF'),
          tableGrid: color(pdf.tables && pdf.tables.grid, '#D9E2EC')
        }
      }
    },
    excel: {
      titleFill: color(excel.titleFill, '#082B55'),
      headerFill: color(excel.headerFill, '#124A83'),
      alternateRowFill: color(excel.alternateRowFill, '#F0F4FA'),
      accentFill: color(excel.accentFill, '#08A6B8'),
      indicatorCards: {
        fill: color(excel.layout && excel.layout.indicatorCards && excel.layout.indicatorCards.fill, '#FFFFFF'),
        accent: color(excel.layout && excel.layout.indicatorCards && excel.layout.indicatorCards.accent, '#08A6B8'),
        columns: number(excel.layout && excel.layout.indicatorCards && excel.layout.indicatorCards.columns, 4, 1, 8)
      },
      bodyFontColor: color(excel.bodyFontColor, '#26384A'),
      fontFamily: font(excel.fontFamily, 'Arial'),
      layout: {
        sheetNames: excel.sheetNames || ['Painel Executivo','Indicadores','Dados'],
        title: excel.title || {fill:'#082B55',fontColor:'#FFFFFF',fontSize:16},
        sectionHeader: excel.sectionHeader || {fill:'#124A83',fontColor:'#FFFFFF',fontSize:11},
        indicatorCards: excel.indicatorCards || {fill:'#FFFFFF',accent:'#08A6B8',columns:4},
        tables: excel.tables || {headerFill:'#124A83',headerFontColor:'#FFFFFF',alternatingRows:true,freezeHeader:true,autoFilter:true},
        numberFormats: excel.numberFormats || {percentage:'0.0%',integer:'#,##0',decimal:'#,##0.00',date:'dd/mm/yyyy'},
        charts: excel.charts || {preferred:['column','doughnut','line'],showLegend:true}
      }
    },
    email: {
      maxWidth: number(email.maxWidth, 760, 480, 900),
      fontFamily: font(email.fontFamily, 'Arial, sans-serif'),
      textColor: color(email.textColor, '#26384A'),
      backgroundColor: color(email.backgroundColor, '#F3F6FA'),
      primaryColor: color(email.primaryColor, '#082B55'),
      accentColor: color(email.accentColor, '#08A6B8'),
      spacingUnit: number(email.spacingUnit, 8, 1, 32)
    }
  };
}
