# Ponto unificado - revisão de 15/12/2026

Substitui a proposta anterior de regras diferentes para internos e externos. Implementação na branch fix/unified-attendance-20261215, validada localmente. A ativação no Supabase oficial e a publicação no site são etapas separadas. A alteração de regras não modifica batidas existentes.

## Regras solicitadas e implementadas

- Todos os funcionários ativos e vinculados usam as mesmas regras para registro normal.
- Quatro tipos: entrada, início do almoço, término do almoço e saída do expediente.
- Cada tipo pode ser registrado uma vez por funcionário e dia, no fuso America/Sao_Paulo, independentemente de restaurante. Seu botão fica desativado quando o registro está presente; o banco também recusa repetição, inclusive ao trocar de restaurante ou ficar sem restaurante.
- A sequência é uma sugestão. Nenhum tipo exige que os tipos anteriores tenham sido registrados. Uma saída sem entrada ou um término de almoço sem início podem ser registrados, ficando para conferência de jornada incompleta; nenhuma batida anterior é inventada.
- Uma saída já registrada não impede completar tipos diferentes que estejam faltando nesse dia.
- Selfie obrigatória, conforme confirmação expressa do usuário. A foto precisa estar armazenada para confirmar o registro.
- GPS do aparelho obrigatório e reconhecido para todos. A opção sem restaurante significa registrar apenas o GPS do dispositivo, não dispensar sua localização.
- Restaurante opcional para todos; sugestão baseada na própria agenda e no horário. Não há remoção forçada de restaurante por regime interno.
- Trocar restaurante, estar fora do raio ou não obter nome da rua não impede a sequência. Sem coordenadas do restaurante, o ponto com GPS válido pode ser registrado sem validação do raio. Seleções inválidas/conta sem acesso continuam sendo rejeitadas; não há bypass de segurança.
- Horário normal é estabelecido pelo servidor. Registros antigos permanecem com seus horários originais. Ajustes retroativos continuam exclusivos de Alexandre e Larissa, com motivo e auditoria.

## Correções na confiabilidade do envio

- Sincronização geral em carregamento, erro ou recuperação não é pré-requisito da rota própria do ponto. Sessão expirada e ambiente sem configuração ainda precisam ser resolvidos para autenticar o registro.
- A câmera/selfie continua preservada se GPS ou conexão demorarem. Enquanto o formulário está aberto e autorizado, um watcher atualiza a posição, sem repetir a busca de endereço por extenso. Permissão revogada impede o envio.
- Falha de localStorage/quota deixa de impedir a chamada ao servidor. O aviso pede manter a tela aberta até a confirmação, pois não é possível garantir persistência local quando o navegador recusa armazenamento.
- Falha ao limpar o rascunho após sucesso no servidor não transforma o sucesso em erro.
- Recusa de regra aparece como ponto não confirmado, em vez de apenas aguardando confirmação. O código HTTP é preservado para distinguir uma recusa de uma falha transitória.
- Tentativa de outro dia é arquivada separadamente, sem apagar a foto e o horário original; a tela permite as batidas do dia atual. Se não for possível criar o arquivo local, a cópia ativa anterior é mantida e o envio atual ainda pode ser tentado.
- Após recusa definitiva, há opção de preservar a tentativa e iniciar outra. Erro temporário mantém a repetição do mesmo identificador, evitando duplicação.
- As tentativas preservadas da própria conta podem ser baixadas para conferência. O arquivo contém dados pessoais e deve permanecer no canal interno autorizado; não há envio automático desses dados a terceiros.

## Banco e publicação

Migration incremental `028_unified_attendance_day.sql`, após 027, troca somente o trecho de regras na função agency_commit. A migration é transacional, reaplicável e verifica o formato esperado antes de executar. Preserva validação de conta, selfie, GPS, serialização de escrita, identificadores, tombstones, auditoria e idempotência. Não faz UPDATE/DELETE de registros oficiais nem cria pontos fictícios.

Para valer no site oficial, ainda são necessários a ativação revisada da migration e o deploy do código correspondente, mediante autorização. Não basta publicar somente o frontend. Nenhuma dessas ações foi executada nesta tarefa.

O cálculo do banco de horas não foi alterado: não foi feito recálculo histórico ou inventado horário para completar jornadas. Permitir registro faltante fora de ordem não significa afirmar que uma jornada incompleta já está corretamente apurada. Alterações nessa apuração devem ser revisadas separadamente.

## Testes e limites

- Regressão completa: 262 aprovados, zero falhas, duração aproximada 19,1 s.
- Teste SQL específico: oito combinações (dois regimes x quatro primeiros tipos), todas as batidas aceitas sem pré-requisitos, repetição recusada em outro restaurante e sem restaurante, selfie/GPS/identidade/auditoria preservados. Migration reaplicável e histórico anterior intacto.
- Casos de armazenamento: quota, acesso indisponível, falha na limpeza após confirmação, arquivo anterior preservado e repetição com o mesmo payload.
- Sugestão e bloqueio dos tipos: independentes do restaurante, do regime e do estado da sincronização geral.
- TypeScript sem erros. ESLint sem erros; permanecem recomendações de usar Image nos dois elementos existentes de selfie/preview, que não foram convertidos nesta tarefa.

Testes locais não são promessa de disponibilidade de 100%. Câmera, permissão/sinal de GPS, autenticação, conexão e disponibilidade do servidor continuam necessários. A alteração elimina bloqueios de negócio indevidos e reduz falhas de recuperação, preservando registros; não falsifica confirmações quando a base não respondeu.
