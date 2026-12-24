# Requisitos do MVP

## Regras de agendamento
- Atendimento = soma das durações. Ocupação = maior preparo antes + atendimento + o maior entre limpeza, margem e intervalo geral.
- Preparo e limpeza precisam caber no expediente. O vão entre dois períodos é o almoço.
- Folga fecha o dia. Horário especial substitui o expediente do dia.
- A cliente respeita antecedência mínima, limite futuro, dias do serviço, combinações proibidas e máximo de reservas por telefone.
- Complemento não pode ser marcado sozinho.
- A confirmação é automática. A cliente remarca ou cancela sozinha até o prazo configurado.
- Remarcar é uma operação única: o horário antigo só é liberado se o novo for aceito. Valem a duração e o preço originais.
- A profissional pode encaixar fora do expediente, com confirmação, mas nunca sobrepor.
- Folga sobre clientes marcadas gera aviso. Nada é cancelado sozinho.

## Acesso
- Cliente: cadastro opcional (e-mail e senha). Sem conta, usa um link secreto, válido até 60 dias depois do atendimento. Recupera por e-mail ou com a profissional.
- Profissional: e-mail e senha, com verificação em duas etapas opcional. Quando ativada, o banco também a exige.

## Vários salões
- Um salão nunca lê nem altera dados de outro. O endereço e a situação (ativo ou pausado) são definidos pela plataforma.
- A dona da plataforma vê apenas números de uso. Uma conta administra um único salão.
- Salão pausado não recebe reservas pelo site; os horários marcados continuam.

## A confirmar com a profissional
Valores atuais são exemplos ou sugestões: serviços, preços, durações, expediente, prazo de 24h, tolerância de 15 min, 3 reservas por telefone, textos de política e privacidade, prazo de guarda dos dados, quem paga e quem administra.

## Fora do MVP
WhatsApp automático, sinal por Pix, lista de espera, sincronização com Google Calendar, lembrete de manutenção, relatórios.

## Várias profissionais no mesmo salão

- Cada profissional tem serviços e agenda próprios; duas podem atender no mesmo horário, e a mesma nunca atende duas clientes.
- A cliente escolhe a profissional ou "sem preferência". Só aparecem as que fazem todos os serviços escolhidos; se ninguém faz todos, a combinação não é aceita.
- Preço e duração são do serviço, iguais para todas. O sinal por Pix vai para o salão. Cada profissional pode ter um acesso limitado à própria agenda.
- Com uma só profissional ativa, nada disso aparece.
