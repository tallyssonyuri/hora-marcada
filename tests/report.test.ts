import { describe, expect, it } from "vitest";
import { summarize, type ReportRow } from "../lib/report";

const row = (day: string, status: string, cents: number, client = "a", services = [{ name: "Gel", price_cents: cents }]): ReportRow => ({
  status, total_cents: cents, client_id: client, appointment_services: services,
  starts_at: `${day}T13:00:00+00:00`, ends_at: `${day}T15:00:00+00:00`,
});

describe("resumo do painel", () => {
  const now = new Date("2026-03-10T18:00:00Z");
  const days = ["2026-03-09", "2026-03-10", "2026-03-11"];

  it("separa recebido, a receber, sem marcação, faltas e cancelamentos", () => {
    const r = summarize([
      row("2026-03-09", "completed", 15000, "a", [{ name: "Gel", price_cents: 14000 }, { name: "Formato", price_cents: 1000 }]),
      row("2026-03-09", "completed", 8500, "b"),
      row("2026-03-09", "confirmed", 4500, "c"),
      row("2026-03-09", "no_show", 11000, "d"),
      row("2026-03-10", "cancelled", 9900, "e"),
      row("2026-03-11", "confirmed", 13000, "a"),
    ], days, now);
    expect(r).toMatchObject({ done: 2, doneCents: 23500, ahead: 1, aheadCents: 13000, unmarked: 1, unmarkedCents: 4500, noShow: 1, lostCents: 11000, cancelled: 1, clients: 2, averageCents: 11750 });
    expect(r.days.map((d) => [d.done, d.ahead])).toEqual([[23500, 0], [0, 0], [0, 13000]]);
    expect(r.services).toEqual([{ name: "Gel", count: 3, cents: 35500 }, { name: "Formato", count: 1, cents: 1000 }]);
  });

  it("usa o dia de São Paulo e ignora o que é de fora do período", () => {
    const late = { ...row("2026-03-09", "completed", 100), starts_at: "2026-03-10T01:30:00+00:00" };
    const r = summarize([late, row("2026-03-01", "completed", 999)], days, now);
    expect(r.days[0].done).toBe(100);
    expect(r.doneCents).toBe(100);
  });

  it("período vazio não divide por zero", () => {
    expect(summarize([], days, now)).toMatchObject({ averageCents: 0, done: 0, services: [] });
  });
});
