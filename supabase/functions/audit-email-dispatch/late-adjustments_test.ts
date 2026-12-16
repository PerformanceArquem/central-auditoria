import {allowedAppointment, summarizeAdjustments} from "./late-adjustments.ts";

function check(value: boolean, message: string) {
  if (!value) throw new Error(message);
}

Deno.test("invalidated appointment is not eligible for report metrics", () => {
  const recipient = {scope:"management"};
  check(!allowedAppointment(recipient, {sector:"Suporte", is_valid:false}), "invalid rows must be blocked");
  check(allowedAppointment(recipient, {sector:"Suporte"}), "legacy rows remain eligible");
});

Deno.test("explicit invalidation appears as a historical correction, not current time", () => {
  const before = {ticket_id:"123", appointment_date:"2026-12-10", collaborator_name:"Ana", sector:"Suporte", duration_minutes:60};
  const after = {...before, duration_minutes:60, is_valid:false};
  const rows = summarizeAdjustments(
    [{appointment_key:"123:456:1", observed_at:"2026-12-16T10:00:00Z", before_data:before, after_data:after}],
    {scope:"management"},
    [{status:"sent", dispatch_key:"official:1", period_from:"2026-12-10", period_to:"2026-12-10", sent_at:"2026-12-11T10:00:00Z"}],
    "2026-12-10",
    "2026-12-16",
  );
  check(rows.length === 1, "one historical correction expected");
  check(rows[0].previousMinutes === 60 && rows[0].currentMinutes === 0, "deleted action must be removed from current total");
});
