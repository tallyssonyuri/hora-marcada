import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { duration, phoneLabel, toIso, ymd } from "@/lib/format";
import { ics } from "@/lib/ics";
import { processQueue, render, type Notification } from "@/lib/mail";
import type { Profile } from "@/lib/types";

const appointment = {
  id: "a1", starts_at: "2027-01-06T01:30:00Z", ends_at: "2027-01-06T02:30:00Z", status: "confirmed", name: "Ana <b>", notes: "",
  total_cents: 4000, can_change: true, service_ids: [], services: ["Manicure"], phone: "11988887777",
};
const n: Notification = {
  id: "n1", type: "confirmed", audience: "client", recipient: "ana@exemplo.com", token: "f".repeat(64),
  salon: { name: "Studio", phone: "5511999999999", address: "Rua A, 1", policy_text: "", reply_to: "pro@exemplo.com" }, appointment, agenda: null,
};
const db = (list: Notification[]) => ({ rpc: vi.fn(async (f: string) => ({ data: f === "claim_notifications" ? list : null, error: null })) });

beforeEach(() => { vi.stubEnv("RESEND_API_KEY", "k"); vi.stubEnv("MAIL_FROM", "agenda@exemplo.com"); vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://site.test/"); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("e-mails", () => {
  it("mostra a hora do salão, escapa o conteúdo e leva o link", () => {
    const m = render(n);
    expect(m.subject).toContain("05 de janeiro, às 22:30");
    expect(m.html).not.toContain("<b>");
    expect(m.text).toContain("Ana <b>");
    expect(m.text).toContain(`https://site.test/agendamento/${n.token}`);
  });
  it("profissional não recebe o link secreto", () => {
    expect(render({ ...n, audience: "professional" }).html).not.toContain(n.token!);
  });
  it.each([["servidor recusa", async () => new Response("", { status: 500 })], ["rede fora do ar", async () => { throw new Error("offline"); }]])(
    "%s: registra a falha sem interromper", async (_, impl) => {
      vi.stubGlobal("fetch", vi.fn(impl));
      const d = db([n, { ...n, id: "n2" }]);
      expect(await processQueue(d as never)).toEqual({ sent: 0, failed: 2, configured: true });
      expect(d.rpc).toHaveBeenCalledWith("finish_notification", expect.objectContaining({ p_id: "n2", p_ok: false }));
    });
  it("envia com chave de idempotência", async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", f);
    expect((await processQueue(db([n]) as never)).sent).toBe(1);
    expect((f.mock.calls[0][1].headers as Record<string, string>)["idempotency-key"]).toBe("n1");
  });
  it("sem Resend configurado, não retira nada da fila", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const d = db([n]);
    expect((await processQueue(d as never)).configured).toBe(false);
    expect(d.rpc).not.toHaveBeenCalled();
  });
});

describe("datas e formatos", () => {
  it("virada do dia usa o fuso do salão", () => {
    expect(ymd(new Date("2027-01-06T01:30:00Z"))).toBe("2027-01-05");
    expect(new Date(toIso("2027-01-05", "22:30")).toISOString()).toBe("2027-01-06T01:30:00.000Z");
  });
  it("formata duração e telefone", () => {
    expect([45, 60, 95].map(duration)).toEqual(["45 min", "1h", "1h35"]);
    expect([phoneLabel("5511988887777"), phoneLabel("1133334444")]).toEqual(["(11) 98888-7777", "(11) 3333-4444"]);
  });
  it("arquivo de calendário é válido e escapa vírgulas", () => {
    const s = ics(appointment, { name: "Studio", address: "Rua A, 1" + "é".repeat(80) } as Profile);
    expect(s).toContain("DTSTART:20270106T013000Z");
    expect(s).toContain("Rua A\\, 1");
    expect(s).toContain("TRIGGER:-PT24H");
    expect(ics(appointment, { name: "S", address: "" } as Profile, [48, 2]).match(/TRIGGER:-PT\d+H/g)).toEqual(["TRIGGER:-PT48H", "TRIGGER:-PT2H"]);
    expect(s.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });
});
