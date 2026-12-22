import { describe, expect, it } from "vitest";
import { ADMIN, OTHER, P, testDb, token } from "./db";

const t = testDb("hm_seguranca");

describe("acesso", () => {
  it("anônimo não lê dados privados nem usa funções internas", async () => {
    for (const x of ["clients", "appointments", "appointment_services", "admins", "audit_log", "professionals", "notifications", "consents", "client_health", "request_log"])
      await expect(t.as("anon", `select * from ${x}`), x).rejects.toThrow("permission denied");
    for (const f of [`admin_block('${P}', now(), now() + interval '1h', '')`, "claim_notifications()", "recover_links('a@a.com')", "daily_routine()",
      `free_slots('${P}', '{}', current_date, null)`, `admin_erase_client('${P}')`, "by_token('x')",
      `book_appointment('${P}', '{}', now(), 'Ana', '11988887777', '', '', '${token()}', true)`])
      await expect(t.as("anon", `select ${f}`), f).rejects.toThrow("permission denied");
    await expect(t.as("anon", "update services set price_cents = 0")).rejects.toThrow("permission denied");
  });
  it("usuária logada que não é admin não vê nem altera nada", async () => {
    await t.book(["Manicure"], "09:00");
    for (const x of ["clients", "appointments", "audit_log", "consents", "client_health", "professionals"])
      expect(await t.as("authenticated", `select * from ${x}`, [], OTHER), x).toEqual([]);
    expect(await t.as("authenticated", "update appointments set status='cancelled' returning id", [], OTHER)).toEqual([]);
    expect(await t.as("authenticated", "select * from my_appointments()", [], OTHER)).toEqual([]);
    await expect(t.as("authenticated", "insert into admins values ($1,$2)", [OTHER, P], OTHER)).rejects.toThrow("permission denied");
    await expect(t.as("authenticated", "select admin_block($1, now(), now() + interval '1h', '')", [P], OTHER)).rejects.toThrow("not_allowed");
    await expect(t.as("authenticated", "select admin_set_conflicts($1, '{}')", [t.svc.Manicure], OTHER)).rejects.toThrow("not_allowed");
  });
  it("cliente só vê os próprios agendamentos", async () => {
    await t.as("service_role", "select book_appointment($1,$2,$3,'Bia','11911112222','','',$4,true,$5)", [P, [t.svc.Manicure], `${t.day} 09:00-03`, token(), OTHER]);
    await t.book(["Manicure"], "13:00");
    expect(await t.as("authenticated", "select * from my_appointments()", [], OTHER)).toHaveLength(1);
  });
  it("com segundo fator ativado, só a senha não basta", async () => {
    await t.book(["Manicure"], "09:00");
    expect(await t.as("authenticated", "select id from clients", [], ADMIN)).toHaveLength(1);
    await t.q("insert into auth.mfa_factors values ($1,'verified')", [ADMIN]);
    expect(await t.as("authenticated", "select id from clients", [], ADMIN)).toEqual([]);
    expect(await t.as("authenticated", "select id from clients", [], ADMIN, "aal2")).toHaveLength(1);
  });
  it("só a dona grava fotos, e apenas na própria pasta", async () => {
    const put = (path: string, sub: string) => t.as("authenticated", "insert into storage.objects (bucket_id, name) values ('fotos', $1)", [path], sub);
    await put(`${P}/a.webp`, ADMIN);
    await expect(put("outra/a.webp", ADMIN)).rejects.toThrow("row-level security");
    await expect(put(`${P}/a.webp`, OTHER)).rejects.toThrow("row-level security");
  });
});

describe("privacidade", () => {
  const client = async () => { await t.book(["Manicure"], "09:00", { email: "ana@exemplo.com" }); return (await t.q("select id from clients"))[0].id as string; };
  it("registra o aceite da política", async () => {
    await client();
    expect(await t.q("select purpose from consents")).toEqual([{ purpose: "policy" }]);
  });
  it("dado de saúde só existe com consentimento", async () => {
    const c = await client();
    await t.as("authenticated", "select admin_save_health($1,true,'alergia a acrilato')", [c], ADMIN);
    expect(await t.as("authenticated", "select notes from client_health", [], ADMIN)).toEqual([{ notes: "alergia a acrilato" }]);
    await expect(t.as("authenticated", "update client_health set notes='x'", [], ADMIN)).rejects.toThrow("permission denied");
    await t.as("authenticated", "select admin_save_health($1,false,'alergia')", [c], ADMIN);
    expect(await t.q("select * from client_health")).toEqual([]);
    expect(await t.q("select id from consents where purpose='health' and revoked_at is not null")).toHaveLength(1);
  });
  it("exclusão apaga o que identifica a cliente, inclusive na auditoria", async () => {
    const c = await client();
    await expect(t.as("authenticated", "select admin_erase_client($1)", [c], ADMIN)).rejects.toThrow("has_future");
    await t.q("update appointments set status='completed'");
    await t.as("authenticated", "select admin_erase_client($1)", [c], ADMIN);
    const dump = JSON.stringify([await t.q("select * from clients"), await t.q("select * from appointments"), await t.q("select * from audit_log"), await t.q("select * from notifications")]);
    for (const s of ["Cliente Teste", "11988887777", "ana@exemplo.com"]) expect(dump).not.toContain(s);
    expect(await t.q("select total_cents from appointments")).toEqual([{ total_cents: 4000 }]);
  });
  it("a auditoria nunca guarda o link secreto", async () => {
    await client();
    expect(JSON.stringify(await t.q("select * from audit_log"))).not.toContain("token_hash");
  });
});
