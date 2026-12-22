import { beforeEach, describe, expect, it } from "vitest";
import { ADMIN, testDb, token } from "./db";

const t = testDb("hm_avisos");
const claim = async () => (await t.as("service_role", "select claim_notifications(50) n")).map((r) => r.n);
const finish = (id: string, ok: boolean) => t.as("service_role", "select finish_notification($1,$2,'erro')", [id, ok]);
const email = "ana@exemplo.com";

beforeEach(() => t.q("update professionals set notify_email='pro@exemplo.com'"));

describe("fila de e-mails", () => {
  it("avisa a cliente (com link) e a profissional (sem link)", async () => {
    const tok = token();
    await t.book(["Manicure", "Nail art"], "09:00", { email, tok });
    const n = await claim();
    expect(n.map((x) => [x.audience, x.type, x.token]).sort()).toEqual([["client", "confirmed", tok], ["professional", "confirmed", null]]);
    expect(n[0].appointment.services).toEqual(["Manicure", "Nail art"]);
  });
  it("não entrega o mesmo aviso duas vezes, nem com dois envios simultâneos", async () => {
    await t.book(["Manicure"], "09:00", { email });
    const both = (await Promise.all([claim(), claim()])).flat();
    expect(both).toHaveLength(2);
    expect(await claim()).toEqual([]);
  });
  it("falha no envio mantém a reserva, tenta de novo e desiste na quinta vez", async () => {
    await t.q("update professionals set notify_email=''");
    await t.book(["Manicure"], "09:00", { email });
    for (let i = 1; i <= 5; i++) {
      const [n] = await claim();
      await finish(n.id, false);
      expect(await claim()).toEqual([]); // espera antes de tentar outra vez
      await t.q("update notifications set next_try_at=now()");
    }
    expect(await t.q("select status, token from notifications")).toEqual([{ status: "failed", token: null }]);
    expect(await t.q("select status from appointments")).toEqual([{ status: "confirmed" }]);
  });
  it("apaga o token depois do envio", async () => {
    await t.book(["Manicure"], "09:00", { email });
    for (const n of await claim()) await finish(n.id, true);
    expect(await t.q("select count(token)::int c, count(sent_at)::int s from notifications")).toEqual([{ c: 0, s: 2 }]);
  });
  it("remarcação e cancelamento avisam; confirmação vencida não sai", async () => {
    const tok = token();
    await t.book(["Manicure"], "09:00", { email, tok });
    await t.as("anon", "select reschedule_appointment($1,$2)", [tok, `${t.day} 13:00-03`]);
    await t.as("anon", "select cancel_appointment($1)", [tok]);
    expect((await claim()).map((n) => n.type)).toEqual(["cancelled", "cancelled"]);
  });
  it("ação da profissional avisa só a cliente", async () => {
    await t.save({ time: "09:00", email });
    await t.as("authenticated", "update appointments set status='cancelled', cancel_reason='imprevisto'", [], ADMIN);
    const n = await claim();
    expect(n.map((x) => [x.audience, x.type, x.appointment.cancel_reason])).toEqual([["client", "cancelled", "imprevisto"]]);
  });
  it("recuperação troca o link só para o e-mail certo e não repete em seguida", async () => {
    const old = token();
    await t.book(["Manicure"], "09:00", { email, tok: old });
    await claim();
    await t.as("service_role", "select recover_links('outra@exemplo.com')");
    expect(await claim()).toEqual([]);
    await t.as("service_role", "select recover_links(' ANA@exemplo.com ')");
    await t.as("service_role", "select recover_links($1)", [email]);
    const [n, ...rest] = await claim();
    expect(rest).toEqual([]);
    expect((await t.as("anon", "select get_appointment($1) a", [n.token]))[0].a.status).toBe("confirmed");
    expect(await t.as("anon", "select get_appointment($1) a", [old])).toEqual([{ a: null }]);
  });
  it("agenda do dia sai uma vez por dia, só com os horários de hoje", async () => {
    await t.book(["Manicure"], "09:00");
    await t.q("update notifications set status='sent'");
    await t.as("service_role", "select daily_routine()");
    await t.as("service_role", "select daily_routine()");
    const n = await claim();
    expect(n.map((x) => [x.type, x.agenda])).toEqual([["daily_agenda", []]]);
  });
});
