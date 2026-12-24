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


## Vários salões (white label)

Um site e um banco atendem vários salões. Cada um tem o seu endereço (`/nome-do-salao`), serviços, agenda, clientes, cores, fotos e conta de pagamento. O salão mais antigo é o **principal**: continua em `/`, e os links antigos seguem valendo.

### Ligar (uma única vez)
1. No SQL Editor, rode `supabase/migrations/0012_multi_salao.sql`. Ela depende da `0011_pagina_inicial.sql`: se a 0011 foi desfeita nesse banco, rode-a antes. Ensaie no banco de testes.
2. Torne a sua conta a dona da plataforma (crie o usuário em Authentication > Users, se ainda não existir):
   ```sql
   insert into platform_owners select id from auth.users where email = 'seu-email@exemplo.com' returning *;
   ```
3. Na Vercel, crie `CREDENTIALS_KEY` com um texto aleatório de 32 caracteres ou mais e guarde uma cópia. Ela cifra as contas do Mercado Pago; se mudar, as contas precisam ser digitadas de novo.
4. Entre em `/plataforma`. A verificação em duas etapas é opcional (migração `0018`); ative em Segurança, no topo da tela.

### Cadastrar um salão
1. Entre em `/plataforma` e toque em **Novo salão**. Escolha o modelo de serviços.
2. Envie o link de convite à profissional. Vale 7 dias, uma vez.
3. Ela cria a conta, aceita o convite e segue a lista **Falta para o seu site ficar pronto**, na tela Hoje.

O login dela fica em `/nome-do-salao/admin`.

### No dia a dia
- **Pausar:** o site deixa de aceitar reservas; o que já está marcado continua.
- **Cobrança:** manual. Anote mensalidade e "pago até" em cada salão. Vencido, o salão vê um aviso na tela Hoje; a pausa é decisão sua.
- **Endereços:** por enquanto, o da Vercel. Domínio próprio e endereço do salão principal ficaram para depois.
- **Saída de um salão:** a profissional baixa a cópia dos dados em Ajustes > Acessos e dados; depois pause e exclua em `/plataforma`. A exclusão apaga também as fotos dele no Storage (com `SUPABASE_SECRET_KEY` configurada).
- **Pagamentos:** cada profissional cadastra o próprio token em Ajustes > Conta do Mercado Pago. O `MERCADOPAGO_ACCESS_TOKEN` da Vercel vale só para o salão principal.

## Equipe (várias profissionais no mesmo salão)

Ligar: no SQL Editor, rode `supabase/migrations/0013_equipe.sql`, depois da 0012. Ela transforma o salão atual em uma profissional, com todos os serviços e a agenda existente. Rode e publique o código juntos.

- **Cadastrar:** Ajustes > Equipe. Marque os serviços que cada uma faz e, se precisar, o horário próprio. Sem horário próprio, vale o expediente do salão.
- **Folgas:** em Ajustes, escolha "Toda a equipe" ou uma pessoa.
- **Sem preferência:** fica com quem tem menos tempo ocupado no dia; no empate, pela ordem da equipe.
- **Saída de alguém:** desmarque "Atendendo" e passe os horários futuros listados na tela para outra pessoa.

### Acesso de cada profissional

Rode também `supabase/migrations/0014_login_profissional.sql`. Em Ajustes > Equipe > Acesso ao painel, gere o convite e envie à profissional. Ela cria a conta e cai em `/minha-agenda`, onde vê só os próprios horários, marca como concluído ou falta, cancela e bloqueia o próprio tempo. Não vê faturamento, outras agendas, lista de clientes nem ajustes. Ao desativar a profissional ou retirar o acesso, a conta deixa de entrar.

### Permissões

Rode `supabase/migrations/0015_permissoes.sql`. No mesmo lugar do convite, marque o que cada profissional pode: ver o próprio faturamento, o faturamento do salão, a agenda das colegas, marcar horários, mudar serviços e valores e mudar o próprio expediente. Tudo começa desligado. Para dar acesso total, igual ao seu, convide a pessoa em Ajustes > Acessos, com um e-mail que não seja o do acesso de profissional.

### Seu painel de dono

Depois de `supabase/migrations/0017_painel_dono.sql`, `/plataforma` lista os salões, e cada um tem uma tela com os acessos (e-mail, papel, última entrada) e os dados do salão. Ela não mostra clientes nem agenda. Para se tornar o dono, crie em Authentication > Users uma conta só sua e rode no SQL Editor:

```sql
insert into platform_owners select id from auth.users where email = 'seu-email@exemplo.com' on conflict do nothing returning *;
```

Entre em `/admin/login` com essa conta. A verificação em duas etapas é opcional (`supabase/migrations/0018_dono_2fa_opcional.sql`). Ative antes de haver salões de outras pessoas.
