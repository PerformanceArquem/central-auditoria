import type { ReportTemplateContext } from "./report-template-provider.ts";

export type ReportPacketWithTemplate = Record<string, unknown> & {
  templateTokensV2?: ReportTemplateContext["tokens"];
};

/**
 * Opt-in packet adapter for the existing report pipeline.
 * Disabled mode returns the original packet untouched; enabled mode creates
 * a shallow copy and adds only the validated visual tokens. It never changes
 * metrics, filters, recipients, schedule, attachments, or delivery behavior.
 */
export function withReportTemplateTokens(
  packet: Record<string, unknown>,
  context: ReportTemplateContext,
  enabled: boolean,
): ReportPacketWithTemplate | Record<string, unknown> {
  if (!enabled) return packet;
  if (Object.prototype.hasOwnProperty.call(packet, "templateTokensV2")) {
    throw new Error("report packet already contains templateTokensV2");
  }
  if (!context?.tokens || !context?.renderers || !context?.manifest) {
    throw new Error("validated report template context is required");
  }
  return { ...packet, templateTokensV2: context.tokens };
}
