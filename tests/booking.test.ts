import { describe, expect, it } from "vitest";
import { ADMIN, P, testDb, token } from "./db";

const t = testDb("hm_reservas");

describe("disponibilidade", () => {
  it("respeita expediente, almoço e limpeza", async () => {
    const s = await t.slots(["Manicure"]); // 60 + 15 min
    expect(s[0]).toBe("09:00");
    expect(s).toContain("10:30");
    expect(s).not.toContain("11:00"); // terminaria 12:15
    expect(s).toContain("13:00");
    expect(s.at(-1)).toBe("16:30");
  });
  it("soma a duração de vários serviços", async () => {
    expect((await t.slots(["Manicure", "Nail art"])).filter((h) => h < "12:00")).toEqual(["09:00", "09:30", "10:00"]);
  });
  it("aplica o preparo antes do atendimento", async () => {
    await t.q("update services set prep_minutes=30 where name='Manicure'");
    expect((await t.slots(["Manicure"]))[0]).toBe("09:30");
    await t.q("update services set prep_minutes=0 where name='Manicure'");
  });
  it("remove horários ocupados, incluindo a limpeza", async () => {
    await t.book(["Manicure"], "09:00");
    const s = await t.slots(["Manicure"]);
    expect(s).not.toContain("10:00"); // 09:00-10:15 ocupado
    expect(s).toContain("10:30");
  });
  it("não oferece folga, bloqueio nem dia sem expediente", async () => {
    await t.as("authenticated", "select admin_block($1,$2,$3,'curso')", [P, `${t.day} 09:00-03`, `${t.day} 12:00-03`], ADMIN);
    expect((await t.slots(["Manicure"]))[0]).toBe("13:00");
    await t.q("insert into schedule_exceptions (professional_id,start_date,end_date,kind) values ($1,$2,$2,'closed')", [P, t.day]);
    expect(await t.slots(["Manicure"])).toEqual([]);
  });
  it("usa o horário especial no lugar do expediente", async () => {
    await t.q("insert into schedule_exceptions (professional_id,start_date,end_date,kind,starts,ends) values ($1,$2,$2,'special','19:00','21:00')", [P, t.day]);
    expect(await t.slots(["Manicure"])).toEqual(["19:00", "19:30"]);
  });
  it("não aceita adicional sozinho nem combinação proibida", async () => {
    await expect(t.slots(["Nail art"])).rejects.toThrow("invalid_services");
    await t.as("authenticated", "select admin_set_conflicts($1,$2)", [t.svc["Manicure"], [t.svc["Alongamento em gel"]]], ADMIN);
    await expect(t.slots(["Manicure", "Alongamento em gel"])).rejects.toThrow("invalid_services");
    await expect(t.book(["Alongamento em gel", "Manicure"], "13:00")).rejects.toThrow("invalid_services");
    expect((await t.slots(["Manicure"])).length).toBeGreaterThan(0);
  });
  it("lista os dias livres e o próximo horário", async () => {
    const days = (await t.as("anon", "select to_char(d,'YYYY-MM-DD') d from available_days($1,$2,$3::date-2,$3::date) d", [P, [t.svc.Manicure], t.day])).map((r) => r.d);
    expect(days).toEqual([t.day]); // domingo e segunda são fechados
    const [{ ok }] = await t.as("anon", "select next_available($1) > now() ok", [P]);
    expect(ok).toBe(true);
  });
  it("trata a virada do dia no fuso do salão", async () => {
    await t.q("insert into schedule_exceptions (professional_id,start_date,end_date,kind,starts,ends) values ($1,$2,$2,'special','20:00','23:45')", [P, t.day]);
    expect((await t.slots(["Manicure"])).at(-1)).toBe("22:30"); // já é o dia seguinte em UTC
    const tok = token();
    await t.book(["Manicure"], "22:30", { tok });
    const [{ d }] = await t.as("anon", "select to_char((get_appointment($1)->>'starts_at')::timestamptz at time zone 'America/Sao_Paulo','YYYY-MM-DD HH24:MI') d", [tok]);
    expect(d).toBe(`${t.day} 22:30`);
  });
});

describe("conflitos", () => {
  it("20 pedidos simultâneos: só 1 confirmado", async () => {
    const r = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) => t.book(["Manicure"], "09:00", { phone: `119000000${String(i).padStart(2, "0")}` })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    for (const x of r) if (x.status === "rejected") expect(x.reason.message).toContain("slot_unavailable");
  });
  it("clique duplo simultâneo não duplica", async () => {
    const tok = token();
    const r = await Promise.all([1, 2, 3].map(() => t.book(["Manicure"], "09:00", { tok })));
    expect(new Set(r.map((x) => x[0].id)).size).toBe(1);
    expect(await t.q("select id from appointments")).toHaveLength(1);
  });
  it("recusa horário fora do expediente", async () => {
    await expect(t.book(["Manicure"], "20:00")).rejects.toThrow("slot_unavailable");
  });
  it("limita reservas abertas por telefone, com ou sem 55", async () => {
    for (const h of ["09:00", "10:30", "13:00"]) await t.book(["Manicure"], h);
    await expect(t.book(["Manicure"], "14:30", { phone: "+55 (11) 98888-7777" })).rejects.toThrow("too_many");
  });
  it("limita tentativas por origem", async () => {
    await t.q("insert into request_log (source, action) select 'ip', 'book' from generate_series(1,20)");
    await expect(t.book(["Manicure"], "09:00", { source: "ip" })).rejects.toThrow("rate_limited");
    await t.book(["Manicure"], "09:00", { source: "outro" });
  });
});

describe("remarcar e cancelar", () => {
  it("libera o horário antigo só quando o novo é aceito", async () => {
    const tok = token();
    await t.book(["Manicure"], "09:00", { tok });
    await t.book(["Manicure"], "13:00", { phone: "11977776666" });
    await expect(t.as("anon", "select reschedule_appointment($1,$2)", [tok, `${t.day} 13:00-03`])).rejects.toThrow("slot_unavailable");
    expect(await t.slots(["Manicure"])).not.toContain("09:00");
    await t.as("anon", "select reschedule_appointment($1,$2)", [tok, `${t.day} 09:30-03`]); // sobrepõe o próprio horário
    await t.as("anon", "select cancel_appointment($1,'imprevisto')", [tok]);
    expect(await t.slots(["Manicure"])).toContain("09:00");
    expect(await t.q("select cancelled_by, cancel_reason from appointments where status='cancelled'")).toEqual([{ cancelled_by: "client", cancel_reason: "imprevisto" }]);
  });
  it("remarca mesmo se o serviço foi arquivado ou mudou de duração", async () => {
    const tok = token();
    await t.book(["Manicure"], "09:00", { tok });
    await t.q("update services set active=false, archived_at=now(), duration_minutes=200 where name='Manicure'");
    await t.as("anon", "select reschedule_appointment($1,$2)", [tok, `${t.day} 16:30-03`]);
    expect(await t.q("select extract(epoch from ends_at-starts_at)::int/60 m from appointments")).toEqual([{ m: 60 }]);
  });
  it("bloqueia alterações fora do prazo", async () => {
    const tok = token();
    await t.book(["Manicure"], "09:00", { tok });
    await t.q("update professionals set cancel_limit_hours = 700");
    await expect(t.as("anon", "select cancel_appointment($1)", [tok])).rejects.toThrow("too_late");
    await expect(t.as("anon", "select reschedule_appointment($1,$2)", [tok, `${t.day} 13:00-03`])).rejects.toThrow("too_late");
  });
  it("o link expira 60 dias depois do atendimento", async () => {
    const tok = token();
    await t.book(["Manicure"], "09:00", { tok });
    await t.q("update appointments set starts_at=now()-interval '61 days', ends_at=now()-interval '61 days'+interval '1h', busy='empty'");
    expect(await t.as("anon", "select get_appointment($1) a", [tok])).toEqual([{ a: null }]);
  });
});

describe("painel", () => {
  it("encaixe fora do expediente pede confirmação e nunca sobrepõe", async () => {
    await expect(t.save({ time: "20:00" })).rejects.toThrow("outside_hours");
    await t.save({ time: "20:00", force: true });
    await expect(t.save({ time: "20:30", force: true })).rejects.toThrow("slot_unavailable");
  });
  it("alterar preserva o preço já combinado", async () => {
    const [{ id }] = await t.save({ time: "09:00" });
    await t.q("update services set price_cents=99900 where name='Manicure'");
    await t.save({ id, time: "10:00", names: ["Manicure", "Nail art"] });
    expect(await t.q("select total_cents from appointments")).toEqual([{ total_cents: 6000 }]);
    await t.q("update services set price_cents=4000 where name='Manicure'");
  });
});
