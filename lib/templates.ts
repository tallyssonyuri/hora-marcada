/** Serviços iniciais de um salão novo. São só um ponto de partida: preços e durações ficam para a profissional revisar. */
const t = (list: [string, number, number][]) => list.map(([name, price, duration_minutes], position) => ({ name, price_cents: price * 100, duration_minutes, position }));

export const TEMPLATES: Record<string, { label: string; services: ReturnType<typeof t> }> = {
  vazio: { label: "Começar sem serviços", services: [] },
  unhas: { label: "Unhas", services: t([["Manicure", 40, 60], ["Pedicure", 45, 60], ["Esmaltação em gel", 80, 90], ["Alongamento", 150, 150]]) },
  cilios: { label: "Cílios", services: t([["Extensão fio a fio", 130, 120], ["Volume", 160, 150], ["Manutenção", 90, 90], ["Remoção", 40, 30]]) },
  sobrancelhas: { label: "Sobrancelhas", services: t([["Design", 40, 30], ["Design com henna", 55, 45], ["Laminação", 120, 60]]) },
  cabelo: { label: "Cabelo", services: t([["Corte", 70, 60], ["Escova", 60, 45], ["Coloração", 160, 150], ["Hidratação", 80, 60]]) },
};
