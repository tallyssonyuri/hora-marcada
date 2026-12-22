import { describe, expect, it } from "vitest";
import { testDb, token, ADMIN, OTHER } from "./db";

const t = testDb("hm_sinal");
const pix = () => t.q("update professionals set pix_key='pix@exemplo.com', deposit_cents=2000, deposit_minutes=60");
const one = async (id: string) => (await t.q("select status, deposit_cents, deposit_due, deposit_claimed_at, deposit_paid_at, cancelled_by, round(extract(epoch from deposit_due - now())/60)::int minutes from appointments where id=$1", [id]))[0];
const overdue = (id: string) => t.q("update appointments set deposit_due = now() - interval '1 minute' where id=$1", [id]);
const book = async (tok = token(), phone = "11988887777", email = "") => (await t.book(["Manicure"], "09:00", { tok, phone, email }))[0].id as string;

describe("sinal por Pix", () => {
  it("sem chave Pix, a reserva é confirmada na hora", async () => {
    await t.q("update professionals set pix_key=''");
    expect((await one(await book())).deposit_due).toBeNull();
    expect((await t.q("select deposit_cents from public_profile()"))[0].deposit_cents).toBe(0);
  });

  it("com chave, a reserva pelo site espera 1 hora e a do painel não espera", async () => {
    await pix();
    const tok = token(), a = await one(await book(tok));
    expect(a).toMatchObject({ status: "confirmed", deposit_cents: 2000, minutes: 60 });
    const [{ j }] = await t.as("anon", "select get_appointment($1) j", [tok]);
    expect(j.deposit).toMatchObject({ cents: 2000, claimed: false, pix_key: "pix@exemplo.com" });
    const [{ id }] = await t.save({ time: "14:00" });
    expect((await one(id)).deposit_due).toBeNull();
  });

  it("vencido, o horário volta a aparecer e pode ser reservado por outra pessoa", async () => {
    await pix();
    const tok = token(), id = await book(tok);
    expect(await t.slots(["Manicure"])).not.toContain("09:00");
    await overdue(id);
    expect(await t.slots(["Manicure"])).toContain("09:00");
    await expect(t.as("anon", "select claim_deposit($1)", [tok])).rejects.toThrow("deposit_expired");
    const other = await book(token(), "11977776666");
    expect(await one(id)).toMatchObject({ status: "cancelled", cancelled_by: "system" });
    expect((await one(other)).status).toBe("confirmed");
  });

  it("quem avisou que pagou não perde o horário, e só a profissional confirma", async () => {
    await pix();
    const tok = token(), id = await book(tok, "11988887777", "c@exemplo.com");
    await t.as("anon", "select claim_deposit($1)", [tok]);
    await overdue(id);
    await t.as("anon", "select expire_deposits()");
    expect((await one(id)).status).toBe("confirmed");
    expect(await t.slots(["Manicure"])).not.toContain("09:00");
    await expect(t.as("anon", "select admin_confirm_deposit($1)", [id])).rejects.toThrow("permission denied");
    await expect(t.as("authenticated", "select admin_confirm_deposit($1)", [id], OTHER)).rejects.toThrow("not_allowed");
    await t.as("authenticated", "select admin_confirm_deposit($1)", [id], ADMIN);
    const a = await one(id);
    expect(a.deposit_due).toBeNull();
    expect(a.deposit_paid_at).not.toBeNull();
    expect((await t.q("select count(*)::int n from notifications where audience='client' and type='confirmed'"))[0].n).toBe(2);
  });

  it("cliente não consegue ler a chave Pix sem ter reserva", async () => {
    await pix();
    await expect(t.as("anon", "select pix_key from professionals")).rejects.toThrow("permission denied");
    expect(Object.keys((await t.as("anon", "select * from public_profile()"))[0])).not.toContain("pix_key");
  });
});

describe("sinal automático (Mercado Pago)", () => {
  const auto = () => t.q("update professionals set pix_key='', deposit_auto=true, deposit_cents=2000, deposit_minutes=60");
  const charge = (id: string, order: string) => t.as("service_role", "select save_charge($1,$2,'codigo-pix','')", [id, order]);
  const settle = async (order: string, cents = 2000) => (await t.as("service_role", "select settle_deposit($1,$2) r", [order, cents]))[0].r;

  it("não aceita Já paguei e só o servidor confirma", async () => {
    await auto();
    const tok = token(), id = await book(tok);
    await charge(id, "ORDAAA111");
    const [{ j }] = await t.as("anon", "select get_appointment($1) j", [tok]);
    expect(j.deposit).toMatchObject({ auto: true, code: "codigo-pix", pix_key: "" });
    await expect(t.as("anon", "select claim_deposit($1)", [tok])).rejects.toThrow("deposit_expired");
    for (const role of ["anon", "authenticated"] as const)
      await expect(t.as(role, "select settle_deposit('ORDAAA111',2000)")).rejects.toThrow("permission denied");
    await expect(t.as("anon", "select code from deposit_charges")).rejects.toThrow("permission denied");
    expect(await settle("ORDAAA111", 100)).toBe("short");
    expect(await settle("ORDAAA111")).toBe("confirmed");
    expect(await settle("ORDAAA111")).toBe("already");
    expect((await one(id)).deposit_due).toBeNull();
    expect(await settle("ORDNAOEXISTE")).toBe("unknown");
  });

  it("pago logo depois de vencer, recupera o horário se ainda estiver livre", async () => {
    await auto();
    const id = await book();
    await charge(id, "ORDBBB222");
    await overdue(id);
    await t.as("anon", "select expire_deposits()");
    expect((await one(id)).status).toBe("cancelled");
    expect(await settle("ORDBBB222")).toBe("confirmed");
    expect(await one(id)).toMatchObject({ status: "confirmed", cancelled_by: null });
  });

  it("se outra pessoa já pegou o horário, marca para devolver", async () => {
    await auto();
    const id = await book();
    await charge(id, "ORDCCC333");
    await overdue(id);
    const other = await book(token(), "11977776666");
    expect(await settle("ORDCCC333")).toBe("late");
    const a = await one(id);
    expect(a).toMatchObject({ status: "cancelled", cancelled_by: "system" });
    expect(a.deposit_paid_at).not.toBeNull();
    expect((await one(other)).status).toBe("confirmed");
  });
});
