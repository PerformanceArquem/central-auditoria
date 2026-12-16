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
      spacingUnit: number(pdf.spacingUnit, 8, 1, 32)
    },
    excel: {
      titleFill: color(excel.titleFill, '#082B55'),
      headerFill: color(excel.headerFill, '#124A83'),
      alternateRowFill: color(excel.alternateRowFill, '#F0F4FA'),
      accentFill: color(excel.accentFill, '#08A6B8'),
      bodyFontColor: color(excel.bodyFontColor, '#26384A'),
      fontFamily: font(excel.fontFamily, 'Arial')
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
