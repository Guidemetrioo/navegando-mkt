# Distribuição de edição por restaurante

Um card por cadastro de restaurante e por mês de produção, com todos os briefings das gravações reunidos. Unidades diferentes permanecem separadas pelo ID.

Somente Guilherme Guimarães distribui restaurantes para Guilherme, Carol ou Mateus Maiellaro. Os três botões têm fundo transparente e borda branca arredondada no responsável confirmado. Editores e gestores consultam a carteira mensal, o progresso, as demandas e o histórico; os demais perfis não acessam a categoria.

As atribuições são confirmadas na base antes de atualizar a interface. Revisão otimista e request idempotente evitam sobrescritas e duplicação em reenvios. Cada alteração registra responsável anterior, novo responsável, autor e data. Trocar a carteira não altera roteiros, notas, prazos ou progresso já existentes.

A migração 044 acrescenta apenas carteiras de edição, histórico e consultas específicas. Não modifica regras ou registros de ponto, agenda ou permissões financeiras. A responsabilidade vale para o mês escolhido; não é herdada automaticamente no mês seguinte. Novos briefings do mesmo restaurante e mês usam a carteira vigente.

Paginação de 50 restaurantes e 100 briefings por consulta. Briefings só são buscados ao expandir um restaurante. Backups passam a incluir carteira, histórico e tabelas de edição, preservando compatibilidade com arquivos anteriores.

Esta entrega não contém Muse, seletor de perfis, rotas de demonstração ou simulação de distribuição no navegador.

Validação: testes SQL de agrupamento, persistência, permissões, concorrência, reenvio, histórico e restauração; testes das APIs; TypeScript, lint, build e regressão de ponto.
