import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { testDb, ADMIN, OTHER, P } from "./db";

const t = testDb("hm_demo");
const sql = readFileSync("supabase/demo.sql", "utf8");

describe("salão de demonstração", () => {
  it("pode ser recriado, não toca no salão principal e não envia e-mail", async () => {
    await t.book(["Manicure"], "10:00");
    await t.q("delete from notifications");
    await t.q("insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000dd', 'demo@exemplo.com') on conflict do nothing");
    await t.q(sql);
    await t.q(sql);
    const demo = (await t.q("select id from professionals where slug = 'demo'"))[0].id;
    const count = async (table: string, id: string) => (await t.q(`select count(*)::int n from ${table} where professional_id = $1`, [id]))[0].n;
    expect(await count("clients", demo)).toBe(20);
    expect(await count("appointments", demo)).toBeGreaterThan(200);
    expect(await count("staff", demo)).toBe(3);
    expect(await count("admins", demo)).toBe(1);
    expect((await t.q("select count(*)::int n from staff where professional_id = $1 and photo_url <> ''", [demo]))[0].n).toBe(3);
    expect((await t.q("select count(*)::int n from services where professional_id = $1 and image_url <> ''", [demo]))[0].n).toBe(7);
    expect((await t.q("select count(*)::int n from appointments where professional_id = $1 and inspiration <> ''", [demo]))[0].n).toBeGreaterThan(0);
    expect(await count("appointments", P)).toBe(1);
    expect(await t.q("select * from notifications")).toHaveLength(0);
    expect((await t.q("select count(*)::int n from appointments where professional_id = $1 and status = 'completed'", [demo]))[0].n).toBeGreaterThan(50);
    for (const user of [ADMIN, OTHER]) expect((await t.as("authenticated", "select * from clients where professional_id = $1", [demo], user))).toHaveLength(0);
    expect((await t.as("anon", "select count(*)::int n from public_team('demo')"))[0].n).toBe(3);
  });
});
