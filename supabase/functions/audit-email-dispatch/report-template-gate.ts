import type { ReportTemplateContext } from "./report-template-provider.ts";

export type ReportTemplateRequest = {
  enabled: boolean;
  context?: ReportTemplateContext;
};

/**
 * Enforces the server-side rollout gate.
 * - The environment flag is the final authority.
 * - Disabled mode preserves the legacy path exactly.
 * - If the flag is enabled, every report packet must explicitly provide a
 *   validated context; missing integration must fail closed, never silently
 *   send a legacy-looking report under a V2 rollout.
 */
export function resolveReportTemplateContext(options: {
  environmentEnabled: boolean;
  hasReportData: boolean;
  request?: ReportTemplateRequest;
}): ReportTemplateContext | null {
  const { environmentEnabled, hasReportData, request } = options;
  if (!environmentEnabled) {
    if (request?.enabled === true) {
      throw new Error("REPORT_TEMPLATE_V2_ENABLED is false; V2 request rejected");
    }
    return null;
  }
  if (!hasReportData) return null;
  if (request?.enabled !== true) {
    throw new Error("REPORT_TEMPLATE_V2_ENABLED is true but caller did not provide an explicit V2 context");
  }
  const context = request.context;
  if (!context?.manifest || !context?.tokens || !context?.renderers) {
    throw new Error("REPORT_TEMPLATE_V2_ENABLED requires a validated template context");
  }
  return context;
}
