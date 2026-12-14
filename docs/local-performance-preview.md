# Otimizações de ponto e comprovantes — release

Escopo: envio independente do ponto, histórico paginado, miniaturas e comprovante opcional. Muse e controle editorial de teste não fazem parte desta entrega.

Migrações 024/025/026 ativadas na base central em 14/12/2026. Nenhum comprovante antigo foi transferido nesta etapa. Novos comprovantes são arquivos privados; no banco ficam referência, tamanho e hash.

Histórico: 25 registros por página e filtro por período, autorização no banco. Metadados de pontos continuam disponíveis para o banco de horas. Miniaturas JPEG 160×160 são carregadas sob demanda, preservando o original para ampliação; cache privado limitado a 64 miniaturas, com autorização por requisição.

Upload: foto ou PDF opcional, limite de envio de 4 MB. Imagens de até 20 MB são preparadas no navegador para JPEG até 1600 px, qualidade 82; o servidor valida e normaliza novamente. PDFs não são comprimidos. Limite de 4 MB mantém margem em relação ao payload padrão do Vercel. Progresso e preservação do formulário em falhas. Nenhuma imagem Base64 nova entra na sincronização do workspace.

Arquivos são imutáveis; novas tentativas usam ID e hash estáveis. Arquivos enviados mas nunca vinculados a um pedido são preservados; limpeza de órfãos não foi automatizada. Backups incluem os dois buckets e verificam hashes. O utilitário de transferência de legados inicia em simulação e aceita aplicação somente em Supabase local.

Teste real pelo localhost: upload 200, arquivo sintético 4.808.831 bytes reduzido para 43.833 bytes, hash conferido; paginação SQL 200, 25 registros e escopo pessoal conferido. Arquivo sintético removido sem criar despesa financeira. O limite final de 4 MB foi verificado novamente com uma imagem sintética menor. SQL/permissões/recuperação são também exercitados em PostgreSQL embarcado isolado.
