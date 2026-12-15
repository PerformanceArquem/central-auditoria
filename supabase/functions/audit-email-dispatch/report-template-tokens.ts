import type { ReportTemplateManifest } from "./report-template-manifest.ts";

export type ReportTemplateTokens = {
  brand: {
    name: string;
    colors: ReportTemplateManifest["brand"]["colors"];
    fontFamily: string;
    spacingUnit: number;
  };
  cssVariables: Record<string, string>;
  pdf: {
    titleColor: string;
    headingColor: string;
    bodyColor: string;
    backgroundColor: string;
    fontFamily: string;
    spacingUnit: number;
  };
  excel: {
    titleFill: string;
    headerFill: string;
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
 * Converts a validated, version-pinned manifest into renderer-neutral visual
 * tokens. This function is deliberately pure: it performs no I/O, does not
 * render documents, and never changes report data or business rules.
 */
export function buildReportTemplateTokens(
  manifest: ReportTemplateManifest,
): ReportTemplateTokens {
  const { brand, email } = manifest;
  const colors = { ...brand.colors };
  const fontFamily = brand.fontFamily.trim();
  const spacingUnit = brand.spacingUnit;

  return {
    brand: {
      name: brand.name,
      colors,
      fontFamily,
      spacingUnit,
    },
    cssVariables: {
      "--arquem-color-primary": colors.primary,
      "--arquem-color-secondary": colors.secondary,
      "--arquem-color-accent": colors.accent,
      "--arquem-color-background": colors.background,
      "--arquem-color-text": colors.text,
      "--arquem-font-family": fontFamily,
      "--arquem-spacing-unit": `${spacingUnit}px`,
    },
    pdf: {
      titleColor: colors.primary,
      headingColor: colors.secondary,
      bodyColor: colors.text,
      backgroundColor: colors.background,
      fontFamily,
      spacingUnit,
    },
    excel: {
      titleFill: colors.primary,
      headerFill: colors.secondary,
      accentFill: colors.accent,
      bodyFontColor: colors.text,
      fontFamily,
    },
    email: {
      maxWidth: email.maxWidth,
      fontFamily,
      textColor: colors.text,
      backgroundColor: colors.background,
      primaryColor: colors.primary,
      accentColor: colors.accent,
      spacingUnit,
    },
  };
}
