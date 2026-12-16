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
 * Converts a validated, version-pinned manifest into renderer-neutral visual
 * tokens. This function is deliberately pure: it performs no I/O, does not
 * render documents, and never changes report data or business rules.
 */
function mixHex(base: string, tint: string, weight: number): string {
  const channel = (offset: number) => {
    const a = parseInt(base.slice(offset, offset + 2), 16);
    const b = parseInt(tint.slice(offset, offset + 2), 16);
    return Math.round(a * (1 - weight) + b * weight).toString(16).padStart(2, "0");
  };
  return ("#" + channel(1) + channel(3) + channel(5)).toUpperCase();
}

export function buildReportTemplateTokens(
  manifest: ReportTemplateManifest,
): ReportTemplateTokens {
  const { brand, email } = manifest;
  const colors = { ...brand.colors };
  const fontFamily = brand.fontFamily.trim();
  const spacingUnit = brand.spacingUnit;
  // A subtle tint derived from the approved palette keeps alternating rows
  // visible even when the manifest background itself is pure white.
  const alternateRowColor = mixHex(colors.background, colors.secondary, 0.08);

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
      alternateRowColor,
      fontFamily,
      spacingUnit,
    },
    excel: {
      titleFill: colors.primary,
      headerFill: colors.secondary,
      alternateRowFill: alternateRowColor,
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
