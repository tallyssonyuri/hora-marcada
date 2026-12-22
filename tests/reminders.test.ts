import { describe, expect, it } from "vitest";
import { dueReminder } from "../lib/reminders";
import { testDb, token, ADMIN, OTHER } from "./db";

const t = testDb("hm_lembretes");
const at = (s: string) => `2027-01-${s}:00-03:00`;
const appt = (start: string, reminded: number[] = [], created = at("01T10:00")) => ({ starts_at: at(start), created_at: created, reminded });
const due = (a: ReturnType<typeof appt>, now: string) => dueReminder(a, [24, 3], Date.parse(at(now)))?.hours ?? null;

describe("quando enviar o lembrete", () => {
  it("segue os tempos configurados, um de cada vez", () => {
    expect(due(appt("12T15:00"), "10T08:00")).toBeNull(); // cedo demais
    expect(due(appt("12T15:00"), "11T08:00")).toBe(24); // vence hoje
    expect(due(appt("12T15:00", [24]), "12T08:00")).toBe(3);
    expect(due(appt("12T15:00"), "12T13:00")).toBe(3); // o de 24h já passou da hora
    expect(due(appt("12T15:00", [24, 3]), "12T13:00")).toBeNull();
    expect(due(appt("12T15:00"), "12T16:00")).toBeNull();
    expect(due(appt("12T15:00", [], at("12T13:00")), "12T13:30")).toBeNull(); // marcou em cima da hora
  });

  it("só a profissional marca, e remarcar recomeça", async () => {
    await t.q("update professionals set reminder_hours='{24,3}'");
    const [{ id }] = await t.book(["Manicure"], "09:00", { tok: token() });
    const sent = async () => (await t.q("select reminded from appointments where id=$1", [id]))[0].reminded;
    await expect(t.as("anon", "select admin_mark_reminder($1,3)", [id])).rejects.toThrow("permission denied");
    await expect(t.as("authenticated", "select admin_mark_reminder($1,3)", [id], OTHER)).rejects.toThrow("not_allowed");
    await t.as("authenticated", "select admin_mark_reminder($1,3)", [id], ADMIN);
    expect((await sent()).sort()).toEqual([24, 3].sort());
    await t.save({ id, time: "14:00" });
    expect(await sent()).toEqual([]);
    expect((await t.as("anon", "select public_reminders() h"))[0].h).toEqual([24, 3]);
    await expect(t.q("update professionals set reminder_hours='{1,2,3,4}'")).rejects.toThrow();
    await t.q("update professionals set reminder_hours='{24}'");
  });
});
