import {
  deletedActionIds,
  hasCurrentAppointmentSyncVersion,
  isDeletedAction,
  isValidAppointment,
  markAppointmentSyncVersion,
  validTicketActions,
} from "./appointment-validity.ts";

function check(value: boolean, message: string) {
  if (!value) throw new Error(message);
}

Deno.test("only explicitly deleted actions are excluded", () => {
  const ticket = { actions: [
    { id: 10, isDeleted: false },
    { id: 11, isDeleted: true },
    { id: 12 },
    { id: 13, isDeleted: null },
  ] };
  check(validTicketActions(ticket).length === 3, "preserve valid and legacy actions");
  check(deletedActionIds(ticket).join(",") === "11", "identify deleted action id");
  check(isDeletedAction({ isDeleted: true }), "true means deleted");
  check(!isDeletedAction({ isDeleted: "true" }), "string true is not trusted");
});

Deno.test("legacy appointments remain valid unless explicitly invalidated", () => {
  check(isValidAppointment({}), "legacy row");
  check(isValidAppointment({ is_valid: null }), "null legacy row");
  check(!isValidAppointment({ is_valid: false }), "invalid row");
});

Deno.test("snapshot version forces old cache refresh", () => {
  check(!hasCurrentAppointmentSyncVersion({ actions: [] }), "legacy snapshot is stale");
  const current = markAppointmentSyncVersion({ id: "123", actions: [] });
  check(hasCurrentAppointmentSyncVersion(current), "versioned snapshot is reusable");
});
