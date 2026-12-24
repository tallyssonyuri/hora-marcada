import { describe, expect, it } from "vitest";
import { testDb, ADMIN, OTHER } from "./db";

const t = testDb("hm_pagina");
const site = async () => (await t.as("anon", "select public_site() s"))[0].s;
const set = (sub: string) => t.as("authenticated", "update professionals set headline='Manicure no centro' returning id", [], sub);

describe("página inicial editável", () => {
  it("começa vazia em uma instalação nova, sem nada de outra profissional", async () => {
    expect(await site()).toMatchObject({ logo_url: "", headline: "", gallery: [], about_text: "" });
  });
  it("só a profissional altera, e a galeria tem limite", async () => {
    expect(await set(OTHER)).toHaveLength(0);
    expect(await set(ADMIN)).toHaveLength(1);
    expect((await site()).headline).toBe("Manicure no centro");
    await expect(t.q("update professionals set gallery = array_fill('a'::text, array[9])")).rejects.toThrow();
  });
});
