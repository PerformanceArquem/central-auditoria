import type { ReportTemplateTokens } from "./report-template-tokens.ts";

export type ReportRendererAdapters = {
  pdf: {
    titleColor: string;
    headingColor: string;
    bodyColor: string;
    backgroundColor: string;
    alternateRowColor: string;
    fontFamily: string;
    spacingUnit: number;
  };
  excel: {
    titleFill: string;
    headerFill: string;
    alternateRowFill: string;
    accentFill: string;
    bodyFontColor: string;
    fontFamily: string;
  };
  email: {
    maxWidth: number;
    fontFamily: string;
    textColor: string;
    backgroundColor: string;
    primaryColor: string;
    accentColor: string;
    spacingUnit: number;
  };
};

/**
 * Bridges validated v2 tokens to renderer-facing style contracts.
 * Pure mapping only: it does not call Apps Script, Google services, Storage,
 * the email dispatcher, or any document/spreadsheet rendering API.
 */
export function buildReportRendererAdapters(
  tokens: ReportTemplateTokens,
): ReportRendererAdapters {
  return {
    pdf: { ...tokens.pdf },
    excel: { ...tokens.excel },
    email: { ...tokens.email },
  };
}

/**
 * Wraps an already-rendered executive email fragment in a responsive,
 * email-safe shell using the same v2 identity tokens.
 * The fragment must already be escaped/sanitized by its content renderer.
 */
export function wrapExecutiveEmailHtml(
  contentHtml: string,
  styles: ReportRendererAdapters["email"],
): string {
  const width = Math.max(480, Math.min(900, Math.trunc(styles.maxWidth)));
  const font = styles.fontFamily.replace(/[^a-zA-Z0-9 ,_-]/g, "").trim() || "Arial, sans-serif";
  const color = /^#[0-9a-fA-F]{6}$/.test(styles.textColor) ? styles.textColor : "#173453";
  const background = /^#[0-9a-fA-F]{6}$/.test(styles.backgroundColor) ? styles.backgroundColor : "#FFFFFF";
  const primary = /^#[0-9a-fA-F]{6}$/.test(styles.primaryColor) ? styles.primaryColor : "#17365D";
  const accent = /^#[0-9a-fA-F]{6}$/.test(styles.accentColor) ? styles.accentColor : "#00A6A6";
  const spacing = Math.max(1, Math.min(32, Number(styles.spacingUnit) || 8));
  return '<!doctype html><html lang="pt-BR"><body style="margin:0;padding:' + spacing +
    'px;background:' + background + ';color:' + color + ';font-family:' + font + '">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">' +
    '<tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ' +
    'style="max-width:' + width + 'px;background:' + background + ';color:' + color +
    ';font-family:' + font + ';border-top:4px solid ' + primary + '">' +
    '<tr><td style="padding:' + (spacing * 2) + 'px;border-bottom:2px solid ' + accent + '">' +
    contentHtml + '</td></tr></table></td></tr></table></body></html>';
}
