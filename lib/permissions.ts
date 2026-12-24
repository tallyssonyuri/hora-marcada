/** O que a administradora pode liberar para cada profissional. O banco confere cada uma (migração 0015). */
export const PERMISSIONS = [
  { id: "own_revenue", label: "Ver o próprio faturamento", note: "Só os atendimentos dela." },
  { id: "salon_revenue", label: "Ver o faturamento do salão", note: "Total e por profissional." },
  { id: "team_agenda", label: "Ver a agenda das colegas", note: "Cliente e serviço, sem telefone." },
  { id: "book", label: "Marcar horários", note: "Só na própria agenda e dentro do expediente." },
  { id: "services", label: "Mudar serviços e valores", note: "Vale para o salão inteiro." },
  { id: "hours", label: "Mudar o próprio expediente e folgas", note: "Sem isso, só bloqueia horários avulsos." },
] as const;
export type Permission = (typeof PERMISSIONS)[number]["id"];
