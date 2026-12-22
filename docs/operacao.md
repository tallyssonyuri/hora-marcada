# Operação

## Ambientes
Use dois projetos Supabase: um de testes (`.env.local` e prévias da Vercel) e um de produção (variáveis de produção da Vercel). Aplique cada migração primeiro no de testes. Em produção, não execute `seed.sql`: cadastre a profissional com os dados reais.

## Publicar
1. Execute as migrações, em ordem, no projeto de produção.
2. Importe o repositório na Vercel (plano Pro para uso comercial) e cadastre as variáveis de `.env.example`. Marque `SUPABASE_SECRET_KEY`, `RESEND_API_KEY`, `CRON_SECRET` e `TURNSTILE_SECRET_KEY` como sensíveis.
3. Aponte o domínio e ajuste `NEXT_PUBLIC_SITE_URL`.
4. No Supabase, em Authentication, desative novos cadastros se não usar o login com Google.
5. No Resend, verifique o domínio de `MAIL_FROM`.
6. Faça uma reserva real, confira o e-mail, remarque e cancele.

## E-mails
Saem logo após cada ação. `vercel.json` chama `/api/cron?diario=1` às 7h: envia a agenda do dia e tenta de novo o que falhou. Para novas tentativas a cada 5 minutos, agende no Supabase (extensões `pg_cron` e `pg_net`):

```sql
select cron.schedule('emails', '*/5 * * * *', $$
  select net.http_get('https://SEU-SITE/api/cron',
    headers := '{"authorization":"Bearer SEU_CRON_SECRET"}'::jsonb) $$);
```

Situação de cada envio: painel, Ajustes, Atividade.

## Monitoramento
- Aponte um monitor gratuito (UptimeRobot, por exemplo) para `/api/saude`, a cada 5 minutos. 503 significa que o banco não respondeu.
- Erros do servidor ficam em Vercel, Logs.

## Se o sistema cair
1. Use o e-mail "Agenda de hoje" para saber quem atender.
2. Receba pedidos pelo WhatsApp e anote. Depois, lance em Novo horário: a data pode ser passada.
3. Veja status.supabase.com e vercel-status.com. Se o problema começou em uma publicação, use Instant Rollback na Vercel.

## Backup e restauração
- Supabase Pro: cópia diária por 7 dias. O plano gratuito não tem cópia automática.
- Cópia própria, uma vez por semana, guardada fora do computador e protegida, pois contém dados pessoais:
  `pg_dump "CONEXAO" --schema=public --schema=auth --format=custom --file=backup.dump`
- Teste antes do lançamento e a cada 3 meses: restaure em um projeto vazio com `pg_restore`, compare a quantidade de clientes e horários e abra o painel. As fotos (Storage) não entram nessa cópia.

## Pedidos de privacidade
- Correção e exclusão: ficha da cliente no painel. A exclusão apaga a identificação também do histórico de alterações.
- Defina com a profissional por quanto tempo guardar os dados e escreva o prazo na política de privacidade.

## Dar acesso ao painel para a profissional

1. No Supabase, em **Authentication > Users > Add user**, crie o usuário com o e-mail dela e uma senha provisória, marcando a confirmação automática do e-mail.
2. No **SQL Editor**, troque o e-mail e execute. Deve voltar uma linha:
   ```sql
   insert into admins
   select id, '00000000-0000-0000-0000-000000000001' from auth.users where email = 'email-dela@exemplo.com'
   returning *;
   ```
3. Ela entra em `/admin`, troca a senha em **Ajustes > Segurança** e, se quiser, ativa a verificação em duas etapas.

No painel ela cadastra serviços e preços em **Serviços**, expediente e folgas em **Ajustes**, e acompanha atendimentos e faturamento em **Resumo**. O faturamento "recebido" soma só os atendimentos marcados como **concluídos**.

## Conta das clientes

**E-mail da senha.** O envio padrão do Supabase só atende a equipe do projeto. Para "Esqueci a senha" funcionar, configure um SMTP próprio em Authentication > Emails > SMTP Settings (com o Resend: servidor `smtp.resend.com`, porta 465, usuário `resend`, senha = chave da API, remetente de um domínio verificado). Em Authentication > URL Configuration, informe o endereço do site em *Site URL* e adicione `https://SEU-SITE/auth/callback` e `http://localhost:3000/auth/callback` em *Redirect URLs*.

**Google.** No Google Cloud Console, crie uma credencial OAuth do tipo aplicativo da Web, com o URI de redirecionamento mostrado pelo Supabase em Authentication > Sign In / Providers > Google. Cole o Client ID e o Client Secret nessa tela do Supabase e ative. Depois defina `NEXT_PUBLIC_GOOGLE_LOGIN=1` (no `.env.local` e na Vercel) e publique de novo. O Google costuma recusar o login dentro do navegador do Instagram.

## Publicação

O site é publicado pelo GitHub Actions (`.github/workflows/ci.yml`): um PR para `main` gera uma prévia e o merge publica em produção. A publicação automática da Vercel por push está desligada em `vercel.json`. Segredos necessários no GitHub (Settings > Secrets and variables > Actions): `VERCEL_TOKEN`, `VERCEL_ORG_ID` e `VERCEL_PROJECT_ID`.

