@AGENTS.md

# Hora Marcada

Agendamento online de uma nail designer. Next.js 16, TypeScript, Tailwind 4 e Supabase. Interface e código comentado em português.
Requisitos e regras de negócio: `docs/requisitos.md`. Operação: `docs/operacao.md`.

## Comandos
- `npm run dev`, `npm run typecheck`, `npm test` (sobe um PostgreSQL temporário sozinho), `npm run build`

## Regras
- A disponibilidade tem uma única implementação: `free_slots`, no banco. Não recalcule horários em TypeScript.
- Quem impede horário duplicado é a restrição `appointments_no_overlap`. Nunca a contorne.
- `professionals` é o salão; `staff` é quem atende nele. Agenda, expediente e sobreposição são por `staff`. Na tela, escolha e nome da profissional só aparecem quando há mais de uma.
- O site atende vários salões. Toda consulta e função nova filtra pelo salão (`professional_id`); teste o isolamento em `tests/salons.test.ts`. O salão do pedido vem de `publicProfile()`, e os links da cliente levam o prefixo `salonPath()`.
- Nada de marca de um salão no código: nome, logo, fotos e textos vêm do banco.
- Toda tabela tem RLS. Função nova nasce liberada para todos no Supabase: revogue e conceda só o necessário, como no fim de `0002`.
- O banco só muda por um arquivo novo em `supabase/migrations`. Não edite migração já aplicada.
- `SUPABASE_SECRET_KEY` só em `lib/supabase-service.ts`. Páginas e ações do painel usam `requireAdmin()`.
- O link secreto fica no banco apenas como hash. Não o registre em log nem na auditoria.
- E-mail nunca bloqueia uma reserva: passa pela fila `notifications`.
- Datas no banco com fuso; na tela, sempre America/Sao_Paulo, pelas funções de `lib/format.ts`.
- Informação de saúde só em `client_health`, com consentimento.
- Cores e componentes visuais: tokens e classes de `app/globals.css`. Confira a tela em 360 px.
- Mudou regra de agendamento ou de acesso? Escreva o teste junto.
