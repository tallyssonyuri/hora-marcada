# Hora Marcada

Agendamento online para uma Nail Designer. Next.js 16, TypeScript, Tailwind e Supabase.

## O que funciona
- **Cliente:** serviços com fotos, próximo horário livre, reserva em 4 passos sem cadastro, link secreto para remarcar e cancelar, recuperação do link por e-mail, calendário, mapa e WhatsApp.
- **Profissional (`/admin`):** dia com lembretes de amanhã, agenda (dia, semana, mês), encaixes, bloqueios, clientes, dados de saúde com consentimento, serviços, combinações proibidas, expediente, folgas, regras, atividade e verificação em duas etapas.
- **Banco:** RLS em todas as tabelas, restrição contra horários sobrepostos, fila de e-mails e auditoria.

## Como rodar
1. Instale Node 22 e rode `npm install`.
2. Crie um projeto em supabase.com (região São Paulo).
3. No **SQL Editor**, execute, nesta ordem: `supabase/migrations/0001_schema.sql`, `supabase/seed.sql` (dados de exemplo) `supabase/migrations/0002_mvp_completo.sql`, `supabase/migrations/0003_tema.sql` `supabase/migrations/0004_mais_cores.sql` `supabase/migrations/0005_sinal.sql` e `supabase/migrations/0006_sinal_automatico.sql`. Para os dados reais da Gabriella, `supabase/dados_gabriella.sql`.
4. Em **Authentication > Users**, crie o usuário da profissional. Copie o ID e execute:
   ```sql
   insert into admins values ('ID-DO-USUARIO', '00000000-0000-0000-0000-000000000001');
   ```
5. Copie `.env.example` para `.env.local` e preencha. Sem `SUPABASE_SECRET_KEY`, o site abre, mas não aceita reservas.
6. `npm run dev` e abra http://localhost:3000.
7. Em `/admin`, abra **Ajustes** e **Serviços** e troque os dados de exemplo.

Opcionais, em `.env.example`: e-mails (Resend), proteção contra robôs (Cloudflare Turnstile) e login com Google. Para o Google, ative o provedor em **Authentication > Providers** e inclua `https://SEU-SITE/auth/callback` em **Redirect URLs**.

## Testes
`npm test` sobe um PostgreSQL temporário, sem instalar nada. Para usar outro servidor, defina `TEST_DATABASE_URL`: os testes criam e apagam bancos `hm_*` e `hora_marcada_modelo`, então nunca aponte para produção.

## Mais
[Requisitos e regras](docs/requisitos.md) · [Publicação, backup e operação](docs/operacao.md)
