import { describe, expect, it, vi } from "vitest";
import { csv } from "../lib/csv";
import { parseClients } from "../lib/import";
import { salonPath } from "../lib/salon";

vi.mock("server-only", () => ({}));

describe("importar e exportar", () => {
  it("lê a lista colada e descarta o que não dá para usar", () => {
    expect(parseClients("Ana Souza; (11) 98888-7777; 25/03/1995\nBia\t+55 11 97777-6666\nSem telefone;\nCarla; 11 96666-5555; 31/02/1990\nAna de novo; 11988887777")).toEqual([
      { name: "Ana de novo", phone: "11988887777", birthday: null },
      { name: "Bia", phone: "11977776666", birthday: null },
      { name: "Carla", phone: "11966665555", birthday: null },
    ]);
  });
  it("neutraliza fórmulas na planilha", () => {
    expect(csv([["=HYPERLINK(1)", 'a "b"']])).toContain(`"'=HYPERLINK(1)";"a ""b"""`);
  });
});

describe("endereços e credenciais", () => {
  it("o salão principal não tem prefixo", () => {
    expect(salonPath({ slug: "gabriella", is_default: true })).toBe("");
    expect(salonPath({ slug: "bela", is_default: false })).toBe("/bela");
    expect(salonPath({})).toBe("");
  });
  it("a credencial só abre com a mesma chave e sem alteração", async () => {
    process.env.CREDENTIALS_KEY = "uma-chave-de-teste-bem-longa";
    const { open, seal } = await import("../lib/secrets");
    const sealed = seal("APP_USR-exemplo");
    expect(sealed).not.toContain("APP_USR");
    expect(open(sealed)).toBe("APP_USR-exemplo");
    expect(() => open(sealed.slice(0, -4) + "AAAA")).toThrow();
    process.env.CREDENTIALS_KEY = "outra-chave-de-teste-bem-longa";
    expect(() => open(sealed)).toThrow();
  });
});
