export const THEMES = [
  { id: "nude", name: "Nude", text: "Nude quente e marrom.", colors: ["#f8f4f0", "#ece3da", "#7a5a43", "#3b2a20"] },
  { id: "areia", name: "Areia e preto", text: "Neutro e sóbrio.", colors: ["#faf9f7", "#f0ede8", "#cbbfa2", "#1c1814"] },
  { id: "vinho", name: "Vinho", text: "Vinho fechado e marcante.", colors: ["#fbf7f6", "#f3e6e5", "#8a3d4c", "#4a1724"] },
 { id: "rose", name: "Rosé", text: "Rosa queimado, delicado e feminino.", colors: ["#fcf7f6", "#f7e7e8", "#ddb4ba", "#4a252f"] },
  { id: "caramelo", name: "Caramelo", text: "Quente e dourado.", colors: ["#fbf6f0", "#f3e4d3", "#d4b08c", "#3f2514"] },
  { id: "oliva", name: "Oliva", text: "Verde suave, com ar natural.", colors: ["#f8f8f2", "#e9ebdc", "#bec3a0", "#2c3020"] },
  { id: "ameixa", name: "Ameixa", text: "Roxo fechado e elegante.", colors: ["#faf7fb", "#efe6f1", "#c6acce", "#361f40"] },
] as const;
/** Fundo de cada tema no modo escuro, para a barra do navegador. As cores completas estão em app/globals.css. */
export const DARK_PAPER: Record<(typeof THEMES)[number]["id"], string> = {
  nude: "#17110e", areia: "#121110", vinho: "#170e10", rose: "#170f11", caramelo: "#17100a", oliva: "#11130d", ameixa: "#130f16",
};
export type ThemeId = (typeof THEMES)[number]["id"];
export const themeId = (v: unknown): ThemeId => THEMES.find((t) => t.id === v)?.id ?? "nude";
