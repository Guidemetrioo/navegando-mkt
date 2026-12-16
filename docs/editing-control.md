# Controle de edição — entrega preparada

## Acesso
- Leitura: equipe de edição e membros ativos com perfil gerente ou dono, incluindo Alexandre (migração 036).
- Escrita: somente usr-guilherme-guimaraes. A conta de gestão usr-guilherme é distinta e recebe apenas consulta.
- Verificação na navegação e nas funções SQL; tabelas sem acesso direto para anon/authenticated.

## Operação
Categoria Controle de edição. O mês corresponde à data da gravação. A demanda conta cada vídeo existente em briefing_videos de compromissos ativos de gravação. Gravações sem vídeos cadastrados aparecem como aviso, sem inventar uma quantidade.

Guilherme atribui responsável, prazo, status (pendente/em edição/editado), observações e link HTTPS da entrega. Carol e Maiellaro consultam. Os indicadores mostram total, editados, em edição, abertos, sem responsável e atrasados, progresso percentual e distribuição por editor. Atraso depende de prazo definido e anterior ao dia atual em São Paulo.

Consultas paginadas de até 100 vídeos, busca e filtros executados no banco; histórico em páginas de 50. A API de edição não consulta o snapshot global. Não inclui fotos nem arquivos.

Histórico permanente com autor, instante, vídeo, restaurante e valores anteriores e novos. Controle de revisão evita sobrescrever alterações concorrentes. Identificador de envio permite confirmar novamente a mesma operação sem duplicá-la. Confirmação visual de salvamento exige resposta positiva da base.

## Relação com briefings
Reordenar vídeos sem alterar seu conteúdo e validar briefings preserva a associação das tarefas. Modificar o conteúdo de um vídeo do briefing cria uma nova referência pendente para evitar atribuir uma tarefa antiga a um conteúdo diferente; tarefa anterior e auditoria permanecem armazenadas. Não existe publicação automática nem envio a clientes.

## Validação
- Compilação de produção e TypeScript aprovados.
- Lint dos componentes, API e biblioteca novos aprovado.
- Regressão completa: 273 testes aprovados antes dos quatro testes adicionais da API; os 35 testes direcionados finais também passaram.
- Banco PostgreSQL isolado (PGlite), sem alterar registros reais: restrição dos três membros, exclusividade do líder, negação de tabelas diretas e acesso anônimo, paginação 100+1, filtros, revisão otimista, reenvio idempotente, auditoria, rollback de lote, membro inativo e reordenação/revisão de briefing.
- Migração aditiva 035: três tabelas novas e funções próprias. Não substitui agency_commit, não altera pontos, reembolsos nem eventos existentes.

## Ativação e publicação
Migração 035 ativada no Supabase oficial em 15/12/2026 após autorização explícita. SQL Editor confirmou sucesso. Conferência posterior confirmou três tabelas com RLS ativado e forçado, funções presentes, acesso direto e anônimo negados e nenhuma tarefa criada pela migração.

Versão preparada para publicação com Controle de edição, botão para minimizar/expandir ajustes de ponto e ocultação de Análise de Conteúdo para todos os perfis, conforme solicitações do usuário. Nenhum arquivo ou integração do Muse incluído.
