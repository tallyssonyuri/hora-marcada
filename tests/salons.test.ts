import { describe, expect, it, beforeEach } from "vitest";
import { testDb, ADMIN, OTHER, P, token } from "./db";

// Isolamento entre dois salões: A é o principal (P, da ADMIN) e B é criado pela plataforma.
const t = testDb("hm_saloes");
const OWNER = "00000000-0000-0000-0000-0000000000cc";
const asOwner = (sql: string, args: unknown[] = []) => t.as("authenticated", sql, args, OWNER, "aal2");
const asA = (sql: string, args: unknown[] = []) => t.as("authenticated", sql, args, ADMIN);
const asB = (sql: string, args: unknown[] = []) => t.as("authenticated", sql, args, OTHER);
let B = "", serviceB = "";

beforeEach(async () => {
  await t.q("insert into auth.users (id, email) values ($1, 'dona@exemplo.com') on conflict do nothing", [OWNER]);
  await t.q("insert into platform_owners values ($1) on conflict do nothing", [OWNER]);
  await t.q("delete from professionals where id <> $1", [P]);
  await t.q("update professionals set name = 'Salão A', status = 'active'");
  await t.q("delete from salon_billing");
  const invite = token();
  B = (await asOwner("select owner_create_salon('Salão B', 'salao-b', $1, $2) id",
    [JSON.stringify([{ name: "Corte", price_cents: 5000, duration_minutes: 60, position: 1 }]), invite]))[0].id;
  await asB("select accept_invite($1)", [invite]);
  serviceB = (await t.q("select id from services where professional_id = $1", [B]))[0].id;
});

const bookB = (tok = token(), time = "10:00") =>
  t.as("service_role", "select book_appointment($1,$2,$3,'Cliente B','11988887777','','',$4,true,null,'') id",
    [B, [serviceB], `${t.day} ${time}-03`, tok]);
const hoursB = () => asB("insert into working_hours (professional_id, weekday, starts, ends) values ($1, 2, '09:00', '18:00')", [B]);

describe("isolamento entre salões", () => {
  it("um salão não lê as clientes, a agenda nem o histórico do outro", async () => {
    await t.book(["Manicure"], "10:00");
    for (const table of ["clients", "appointments", "notifications", "audit_log", "consents"]) {
      const columns = table === "notifications" ? "professional_id" : "*"; // o painel não lê o link secreto
      const rows = await asB(`select ${columns} from ${table}`);
      expect(rows.filter((r) => r.professional_id === P), table).toHaveLength(0);
      if (table === "clients" || table === "appointments" || table === "consents") expect(rows, table).toHaveLength(0);
    }
    expect((await asA("select * from clients")).length).toBe(1);
    expect(await asB("select * from professionals")).toHaveLength(1);
  });

  it("um salão não altera o outro", async () => {
    expect(await asB("update professionals set name = 'x' where id = $1 returning id", [P])).toHaveLength(0);
    expect(await asB("update services set price_cents = 1 where professional_id = $1 returning id", [P])).toHaveLength(0);
    await expect(asB("insert into services (professional_id, name, price_cents, duration_minutes) values ($1,'x',1,30)", [P])).rejects.toThrow();
    await expect(asB("select admin_save_booking($1,null,$2,$3,'Ana','11988887777','','',true)", [P, t.ids(["Manicure"]), `${t.day} 10:00-03`])).rejects.toThrow("not_allowed");
    await expect(asB("select admin_invite($1,$2)", [P, token()])).rejects.toThrow("not_allowed");
    await expect(asB("select admin_team($1)", [P])).rejects.toThrow("not_allowed");
  });

  it("não mistura serviços nem horários", async () => {
    await hoursB();
    await expect(t.as("service_role", "select book_appointment($1,$2,$3,'Ana','11988887777','','',$4,true,null,'')",
      [B, t.ids(["Manicure"]), `${t.day} 10:00-03`, token()])).rejects.toThrow("invalid_services");
    await t.book(["Manicure"], "10:00");
    await bookB(); // o mesmo horário e o mesmo telefone valem nos dois
    expect(await t.q("select professional_id from clients where phone = '11988887777'")).toHaveLength(2);
  });

  it("o link secreto leva ao salão da reserva", async () => {
    await hoursB();
    const tok = token();
    await bookB(tok);
    expect((await t.as("anon", "select salon_of_token($1) s", [tok]))[0].s).toBe("salao-b");
    expect((await t.as("anon", "select get_appointment($1) a", [tok]))[0].a.salon).toEqual({ name: "Salão B", path: "/salao-b" });
  });

  it("cada endereço mostra o seu salão, e sem endereço vale o principal", async () => {
    const name = async (slug: string | null) => (await t.as("anon", "select name from public_profile($1)", [slug]))[0]?.name;
    expect(await name(null)).toBe("Salão A");
    expect(await name("salao-b")).toBe("Salão B");
    expect(await name("nao-existe")).toBeUndefined();
    expect((await asB("select my_salon() s"))[0].s).toBe("salao-b");
    expect((await t.as("anon", "select public_site('salao-b') s"))[0].s).toMatchObject({ logo_url: "", gallery: [] });
  });

  it("a verificação em duas etapas é opcional, mas vale para quem ativou", async () => {
    const list = () => t.as("authenticated", "select owner_salons()", [], OWNER);
    expect((await t.as("authenticated", "select is_owner_account() o", [], OWNER))[0].o).toBe(true);
    expect(await list()).toHaveLength(2);
    await t.q("insert into auth.mfa_factors values ($1, 'verified')", [OWNER]);
    await expect(list()).rejects.toThrow("not_allowed");
    expect(await asOwner("select owner_salons()")).toHaveLength(2);
    await t.q("delete from auth.mfa_factors where user_id = $1", [OWNER]);
  });

  it("avisa só o salão com mensalidade em aberto", async () => {
    await asOwner("select owner_set_billing($1, 5000, current_date - 1, '')", [B]);
    expect((await asB("select my_billing_late() l"))[0].l).toBe(true);
    expect((await asA("select my_billing_late() l"))[0].l).toBe(false);
    await expect(asB("select * from salon_billing")).rejects.toThrow();
  });

  it("a profissional não muda o próprio endereço nem a situação", async () => {
    await expect(asB("update professionals set status = 'active', slug = 'outro' where id = $1", [B])).rejects.toThrow("not_allowed");
    await expect(asB("update professionals set status = 'suspended' where id = $1", [B])).rejects.toThrow("not_allowed");
  });

  it("salão suspenso não recebe reserva pelo site", async () => {
    await hoursB();
    await asOwner("select owner_set_status($1, 'suspended')", [B]);
    await expect(bookB()).rejects.toThrow("salon_unavailable");
    await expect(asOwner("select owner_set_status($1, 'suspended')", [P])).rejects.toThrow("default_salon");
  });

  it("só a dona da plataforma usa o painel da plataforma, sem ver clientes", async () => {
    for (const sql of ["select owner_salons()", "select owner_create_salon('X y', 'xy', '[]', repeat('a',64))", "select owner_set_status(default_salon(), 'active')"])
      await expect(asA(sql.replace("default_salon()", `'${B}'`))).rejects.toThrow("not_allowed");
    const list = (await asOwner("select owner_salons() s")).map((r) => r.s);
    expect(list.map((s) => s.slug)).toContain("salao-b");
    expect(await asOwner("select * from clients")).toHaveLength(0);
  });

  it("o convite vale uma vez, vence e não muda a conta de salão", async () => {
    const tok = token();
    await asB("select admin_invite($1,$2)", [B, tok]);
    await expect(asA("select accept_invite($1)", [tok])).rejects.toThrow("already_admin");
    await t.q("update salon_invites set expires_at = now() - interval '1 minute'");
    expect((await t.as("anon", "select invite_info($1) n", [tok]))[0].n).toBeNull();
    await expect(asOwner("select accept_invite($1)", [tok])).rejects.toThrow("invite_invalid");
  });

  it("as pastas de fotos de um salão ficam fechadas para o outro", async () => {
    await t.q("delete from storage.objects");
    await t.q("insert into storage.objects (bucket_id, name) values ('fotos', $1), ('inspiracoes', $2)", [`${P}/a.jpg`, `${P}/b.jpg`]);
    expect(await asB("select name from storage.objects")).toHaveLength(0);
    expect(await asB("delete from storage.objects returning id")).toHaveLength(0);
    await expect(asB("insert into storage.objects (bucket_id, name) values ('fotos', $1)", [`${P}/invasao.jpg`])).rejects.toThrow();
    expect(await asA("select name from storage.objects")).toHaveLength(2);
  });

  it("o aviso de um Pix leva sempre ao salão que criou a cobrança", async () => {
    await hoursB();
    await bookB();
    const [{ id }] = await t.q("select id from appointments where professional_id = $1", [B]);
    await t.as("service_role", "select save_charge($1,'ORDB00001','codigo','')", [id]);
    expect((await t.as("service_role", "select charge_salon('ORDB00001') s"))[0].s).toBe(B);
    expect((await t.as("service_role", "select charge_salon('ORDXXXXXX') s"))[0].s).toBeNull();
  });

  it("excluir um salão exige suspensão e endereço, e não toca no outro", async () => {
    await hoursB();
    await bookB();
    await t.book(["Manicure"], "10:00");
    await expect(asOwner("select owner_delete_salon($1,'salao-b')", [B])).rejects.toThrow("confirm_delete");
    await asOwner("select owner_set_status($1,'suspended')", [B]);
    await asOwner("select owner_delete_salon($1,'salao-b')", [B]);
    expect(await t.q("select id from professionals")).toHaveLength(1);
    expect(await t.q("select id from appointments")).toHaveLength(1);
    expect(await t.q("select user_id from admins")).toHaveLength(1);
  });

  it("credenciais e cobranças ficam com o servidor", async () => {
    await expect(asB("select * from salon_credentials")).rejects.toThrow();
    await expect(asB("select salon_payment($1)", [B])).rejects.toThrow();
    await t.as("service_role", "select save_salon_payment($1,'cifrado','')", [B]);
    expect((await t.as("service_role", "select salon_payment($1) p", [B]))[0].p).toMatchObject({ token: "cifrado", is_default: false });
    expect((await t.as("service_role", "select salon_payment($1) p", [P]))[0].p).toMatchObject({ token: "", is_default: true });
  });
});

describe("painel do dono", () => {
  const edit = (who: typeof asOwner, id: string, name: string, slug: string) =>
    who("select owner_update_salon($1,$2,$3,'(11) 98888-7777','Rua X','salao','a@b.com')", [id, name, slug]);
  const view = async (id: string) => (await asOwner("select owner_salon($1) s", [id]))[0].s;

  it("mostra os acessos do salão, sem dados de clientes", async () => {
    await hoursB();
    await bookB();
    const salon = await view(B);
    expect(salon.access).toHaveLength(1);
    expect(salon.access[0]).toMatchObject({ user_id: OTHER, role: "admin" });
    expect(JSON.stringify(salon)).not.toContain("11988887777");
  });

  it("edita os dados, sem mudar o endereço do salão principal", async () => {
    await edit(asOwner, B, "Studio B", "studio-b");
    expect(await view(B)).toMatchObject({ name: "Studio B", slug: "studio-b", phone: "11988887777" });
    const before = (await view(P)).slug;
    await edit(asOwner, P, "Salão A", "outro-nome");
    expect((await view(P)).slug).toBe(before);
    await expect(edit(asOwner, B, "Studio B", "admin")).rejects.toThrow("invalid_data");
    await expect(edit(asOwner, B, "Studio B", before)).rejects.toThrow("slug_taken");
  });

  it("retira o acesso", async () => {
    await asOwner("select owner_remove_access($1,$2)", [B, OTHER]);
    expect((await view(B)).access).toHaveLength(0);
    expect(await asB("select * from professionals")).toHaveLength(0);
  });

  it("é só do dono", async () => {
    for (const who of [asA, asB]) {
      await expect(who("select owner_salon($1)", [B])).rejects.toThrow("not_allowed");
      await expect(edit(who, B, "Invadido", "salao-b")).rejects.toThrow("not_allowed");
      await expect(who("select owner_remove_access($1,$2)", [B, OTHER])).rejects.toThrow("not_allowed");
    }
  });
});
