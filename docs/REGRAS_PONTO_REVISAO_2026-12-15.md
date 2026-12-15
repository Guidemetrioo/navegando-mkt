> Substituído pela regra unificada em REGRAS_PONTO_UNIFICADO_2026-12-15.md. Inventário anterior preservado para rastreabilidade.

# Regras do ponto para revisão - 15/12/2026

Escopo: inventário do código da release 4011941 e alteração local incremental 027. Não é confirmação de que a migration 027 esteja ativa no Supabase oficial. Não houve alteração de dados oficiais, publicação ou commit nesta tarefa.

## Alteração solicitada

A entrada que autoriza intervalo/saída passa a ser procurada pelo funcionário e pelo dia em São Paulo, sem exigir o mesmo restaurante. O início do almoço que autoriza o retorno externo também deixa de exigir o mesmo restaurante. Cada batida conserva o próprio restaurante, GPS e foto; o histórico não é reescrito.

A sugestão da próxima batida considera as batidas do funcionário no dia inteiro, inclusive quando muda de restaurante ou escolhe sem restaurante. Sequência sugerida: entrada, início do almoço, término do almoço e saída. A seleção manual do tipo continua disponível.

Migration nova: `027_attendance_cross_location_prerequisites.sql`. Atualiza somente a função de gravação, verifica o formato esperado e permite reaplicação. Não altera migrations anteriores nem registros existentes.

## Identificação e evidências

- Sessão autenticada e funcionário ativo/vinculado à conta. Batida normal é pessoal; não pode ser enviada em nome de outro funcionário.
- Foto obrigatória. O servidor confere a referência privada e a existência da foto no Storage antes de gravar.
- Localização do dispositivo obrigatória: permissão concedida, latitude/longitude válidas e precisão positiva.
- A tela exige posição com até dois minutos de idade; GPS expirado requer atualização. A busca tem timeout de 30 segundos. O servidor também valida coordenadas, mas não reproduz essa verificação de idade do sensor.
- Rua/endereço por extenso não é pré-requisito: pode existir GPS válido sem nome de rua identificado.
- Restaurante é opcional. Para equipe interna, o servidor remove vínculo de restaurante/evento. Para externa, preserva o restaurante informado, quando existente.
- Restaurante sem coordenadas cadastradas não impede o registro com GPS válido. Sem restaurante não há validação de raio de restaurante.
- Quando há coordenadas do restaurante, até 300 m de distância e precisão até 100 m são classificados como no local. Fora desses parâmetros fica sinalizado; a distância, por si só, não impede gravar.

## Horário e sequência no servidor

- Registro normal recebe horário do servidor. Dia operacional conferido no fuso America/Sao_Paulo. Não há impedimento simplesmente por ser antes/depois da agenda; a agenda recomenda local, não confirma presença.
- Intervalo ou saída exigem entrada do mesmo funcionário no mesmo dia. Após 027, o restaurante pode ser diferente ou nulo.
- Internos: retorno exige início do almoço; saída de jornada nova exige início e término do almoço. Compatibilidade de jornadas antigas de três batidas é preservada.
- Internos: depois da saída, o servidor impede novas batidas normais nesse dia.
- Externos: retorno exige início do almoço. O servidor NÃO exige os dois registros de almoço para aceitar saída; exige entrada. A tela, entretanto, sugere as quatro etapas. Essa diferença já existia e permanece para revisão.
- Duplicidade ainda é conferida por funcionário + tipo + dia + restaurante (ou sem restaurante). Essa regra não foi retirada com a eliminação do requisito de restaurante na entrada.
- A tela agora entende saída como fim da sequência do dia, independentemente do restaurante. Para externos, a função SQL ainda pode aceitar tipo em outro restaurante pela seleção manual, se respeitar seus demais controles. Unificar duplicidade/encerramento diário exige decisão separada.

## Confirmação, falhas e tentativas antigas

- A foto capturada não significa ponto confirmado: só há confirmação após resposta do servidor com o registro e evidência correspondentes.
- Ponto usa rota própria, independente da sincronização das outras categorias. Identificador estável permite repetir o mesmo pedido sem duplicar um registro já confirmado.
- Erros temporários de envio têm até quatro tentativas. Uma recusa de regra não é resolvida por repetir os mesmos dados.
- A tentativa fica preservada no navegador. Hoje uma recusa definitiva ainda pode aparecer como aguardando confirmação; essa apresentação e a recuperação de tentativas antigas continuam como pendências, sem descarte automático.
- Tentativa ainda não salva de outro dia é recusada pela API, para não transformar um horário antigo em batida de hoje. Uma operação já confirmada é consultada antes dessa recusa. Correção de histórico deve usar ajuste autorizado.
- Por isso a tentativa de 14/12 mostrada no vídeo da Mi não deve ser recriada como entrada/saída de 15/12. Não limpar navegador nem inventar batidas para contornar a sequência.

## Ajustes e horas

- Alexandre e Larissa são os autorizados a incluir, ajustar ou apagar pelo fluxo específico de ajuste, com motivo, revisão e histórico/auditoria. Acesso financeiro não concede ajuste de ponto.
- A mudança de restaurante não concede edição retroativa a outros funcionários nem apaga evidências.
- Cálculo de banco de horas não foi alterado nesta tarefa. Internos usam entrada/saída e intervalo real quando completo, mantendo leitura de jornadas antigas. Externos usam lógica própria com agenda e batidas; não é o mesmo cálculo dos internos. Sugestão do tipo de ponto não é cálculo de horas.

## Conferências locais

Teste de integração em PostgreSQL incorporado, sem dados oficiais: entrada no restaurante A, início do almoço sem restaurante, retorno no B e saída sem restaurante. Verifica rejeição sem entrada de hoje, retorno sem almoço, identidade divergente, GPS inválido e duplicidade. Confere quatro eventos de auditoria, preservação de registro anterior e migration reaplicável.

Teste da sugestão cobre mudança de A para B e sem restaurante, isolamento entre funcionários/dias e término do dia. Regressão completa registrada no diretório local work/ponto-cross-location.

Resultado da regressão nesta branch de release: 255 testes aprovados, 0 falhas (19.321 ms). ESLint e git diff --check sem erros. Os testes de laboratório de backup da outra branch não estão incluídos nesta contagem. Nenhum commit ou deploy realizado.
