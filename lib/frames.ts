/** Formato das fotos da página inicial. As formas estão em app/globals.css (classes "moldura"). */
export const FRAMES = [
  { id: "arco", name: "Arco", text: "Topo em curva, delicado." },
  { id: "arredondado", name: "Arredondado", text: "Cantos suaves, limpo." },
  { id: "reto", name: "Reto", text: "Cantos retos, mais editorial." },
  { id: "organico", name: "Orgânico", text: "Cantos desiguais, mais solto." },
] as const;
export type FrameId = (typeof FRAMES)[number]["id"];
export const frameId = (v: unknown): FrameId => FRAMES.find((f) => f.id === v)?.id ?? "arco";
