import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { testDb, ADMIN } from "./db";
import { FRAMES } from "@/lib/frames";
import { DARK_PAPER, THEMES, themeId } from "@/lib/themes";

const t = testDb("hm_temas");
const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

describe("cores", () => {
  const css = readFileSync("app/globals.css", "utf8");
  const vars = (id: string) => {
    const block = id === "nude" ? css.split("@theme {")[1] : css.split(`[data-tema="${id}"] {`)[1];
    return Object.fromEntries([...block.split("}")[0].matchAll(/--color-(\w+): (#\w{6})/g)].map((m) => [m[1], m[2]]));
  };
  it.each(THEMES.map((x) => x.id))("%s: textos legíveis", (id) => {
    const c = vars(id);
    for (const bg of [c.papel, c.creme, "#ffffff"]) for (const fg of [c.taupe, c.tinta]) expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(THEMES.map((x) => x.id))("%s: textos legíveis no modo escuro", (id) => {
    const selector = id === "nude" ? `:root[data-modo="escuro"] {` : `[data-tema="${id}"][data-modo="escuro"] {`;
    const c = Object.fromEntries([...css.split(selector)[1].split("}")[0].matchAll(/--color-(\w+): (#\w{6})/g)].map((m) => [m[1], m[2]]));
    const all = { ...vars("nude"), ...Object.fromEntries([...css.split(`:root[data-modo="escuro"] {`)[1].split("}")[0].matchAll(/--color-(\w+): (#\w{6})/g)].map((m) => [m[1], m[2]])), ...c };
    for (const bg of [all.papel, all.creme, all.white]) for (const fg of [all.taupe, all.tinta, all.perigo, all.sucesso]) expect(contrast(fg, bg), `${fg} em ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(c.papel).toBe(DARK_PAPER[id]);
  });
  it("a profissional escolhe o formato das fotos e o site lê; valor inválido é recusado", async () => {
    for (const { id } of FRAMES) await t.as("authenticated", "update professionals set frame=$1", [id], ADMIN);
    expect((await t.as("anon", "select public_site() s"))[0].s.frame).toBe("organico");
    await expect(t.as("authenticated", "update professionals set frame='estrela'", [], ADMIN)).rejects.toThrow("check constraint");
  });
  it("valor desconhecido usa o padrão", () => expect(themeId("roxo")).toBe("nude"));
  it("a profissional troca o tema e o site lê; valor inválido é recusado", async () => {
    await t.as("authenticated", "update professionals set theme='vinho'", [], ADMIN);
    for (const { id } of THEMES) await t.as("authenticated", "update professionals set theme=$1", [id], ADMIN);
    await t.as("authenticated", "update professionals set theme='vinho'", [], ADMIN);
    expect((await t.as("anon", "select theme from public_profile()"))[0].theme).toBe("vinho");
    await expect(t.as("authenticated", "update professionals set theme='roxo'", [], ADMIN)).rejects.toThrow("check constraint");
  });
});
