/** Lê uma lista colada: "nome; telefone; dd/mm/aaaa" (ou separada por tabulação ou vírgula). Linhas inválidas ficam de fora. */
export function parseClients(text: string, limit = 500) {
  const seen = new Map<string, { name: string; phone: string; birthday: string | null }>();
  for (const line of text.split(/\r?\n/)) {
    const [name = "", phone = "", birthday = ""] = line.split(/[;\t,]/).map((c) => c.trim());
    const digits = phone.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
    if (name.length < 2 || name.length > 80 || !/^[1-9]\d{9,10}$/.test(digits)) continue;
    const [, d, m, y] = birthday.match(/^(\d\d)\/(\d\d)\/(\d{4})$/) ?? [];
    const iso = y ? `${y}-${m}-${d}` : "";
    const valid = iso >= "1900-01-01" && !Number.isNaN(Date.parse(iso))
      && new Date(iso).toISOString().startsWith(iso) && Date.parse(iso) < Date.now();
    seen.set(digits, { name, phone: digits, birthday: valid ? iso : null });
    if (seen.size >= limit) break;
  }
  return [...seen.values()];
}
