import { describe, expect, it } from "vitest";
import { birthdayIso, brDate, maskDate, maskPhone, money } from "../lib/format";

describe("money", () => {
  it("omite os centavos quando são zero", () => {
    expect(money(0)).toBe("R$\u00a00");
    expect(money(5000)).toBe("R$\u00a050");
    expect(money(144000)).toBe("R$\u00a01.440");
  });
  it("mostra os centavos quando existem", () => {
    expect(money(4990)).toBe("R$\u00a049,90");
    expect(money(105)).toBe("R$\u00a01,05");
  });
});

describe("data de aniversário no padrão do Brasil", () => {
  it("põe as barras e converte", () => {
    expect(maskDate("28121995")).toBe("28/12/1995");
    expect(maskDate("281")).toBe("28/1");
    expect(birthdayIso("28/12/1995", "2026-12-22")).toBe("1995-12-28");
    expect(brDate("1995-12-28")).toBe("28/12/1995");
  });
  it("recusa data incompleta, inexistente, futura ou antiga demais", () => {
    for (const t of ["28/12", "31/02/1995", "12/28/1995", "23/12/2026", "01/01/1899", ""]) expect(birthdayIso(t, "2026-12-22")).toBe("");
  });
});

describe("WhatsApp", () => {
  it("aceita só números e formata", () => {
    expect(maskPhone("abc")).toBe("");
    expect(maskPhone("11a9b")).toBe("(11) 9");
    expect(maskPhone("11988887777")).toBe("(11) 98888-7777");
    expect(maskPhone("1133334444")).toBe("(11) 3333-4444");
    expect(maskPhone("+55 11 98888-7777")).toBe("(11) 98888-7777");
  });
});
