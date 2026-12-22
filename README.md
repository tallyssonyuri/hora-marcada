# Hora Marcada

Agendamento online para uma Nail Designer. Next.js 16, TypeScript, Tailwind e Supabase.

## O que já funciona
- Cliente: ver serviços, agendar sem cadastro, remarcar e cancelar por link secreto, adicionar ao Google Agenda, falar no WhatsApp, entrar com Google (opcional).
- Profissional (`/admin`): resumo do dia, agenda (dia, semana, mês), encaixe, bloqueio, concluir ou marcar falta, serviços, expediente, folgas, regras e clientes.
- Banco: RLS em todas as tabelas e restrição que impede dois horários sobrepostos.

## Ainda falta (antes de abrir para clientes)
- E-mails de confirmação e aviso à profissional (Resend). Hoje não há envio automático.
- Proteção contra robôs (ex.: Cloudflare Turnstile). Hoje só há limite de reservas por telefone.
- Upload de fotos (hoje o serviço aceita o link de uma imagem).
- Revisar o texto de privacidade e definir prazo de guarda dos dados.
- Testar o login com Google com credenciais reais.
- Segundo fator para a conta da profissional.
- Combinações proibidas de serviços.
- Ícones PNG para a tela inicial do iPhone.

## Como rodar
1. Instale Node 22 e rode `npm install`.
2. Crie um projeto em supabase.com (região São Paulo).
3. No **SQL Editor**, execute `supabase/migrations/0001_schema.sql` e depois `supabase/seed.sql` (dados de exemplo).
4. Em **Authentication > Users**, crie o usuário da profissional. Copie o ID e execute:
   ```sql
   insert into admins values ('ID-DO-USUARIO', '00000000-0000-0000-0000-000000000001');
   ```
5. Copie `.env.example` para `.env.local` e preencha com a URL e a chave `anon` do projeto. Nunca use a chave `service_role` aqui.
6. `npm run dev` e abra http://localhost:3000.
7. No painel, em **Ajustes** e **Serviços**, troque os dados de exemplo pelos reais.

Login com Google: ative o provedor em **Authentication > Providers** e inclua `https://SEU-SITE/auth/callback` em **URL Configuration > Redirect URLs**.

## Testes
Os testes usam um PostgreSQL local (não use o banco de produção, eles criam e apagam um banco `hora_marcada_test`):

```bash
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/postgres npm test
```

## Publicação
Importe o repositório na Vercel, cadastre as duas variáveis do `.env.example` e use a região São Paulo (gru1). Uso comercial exige o plano Pro.
