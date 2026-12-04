# Atualização operacional — 04/12/2026

Esta seção atualiza as evidências antigas deste documento.

- Banco real acessível, esquema versão 3. Aplicadas as migrações 012 e 013, sem substituir as demais permissões. Confirmação no SQL Editor: volta do almoço e consulta leve ativas.
- Ponto interno: entrada, saída para almoço, volta do almoço e saída do expediente. Próxima batida sugerida pelo histórico do dia em São Paulo. Jornadas iniciadas antes da atualização podem terminar pelo fluxo antigo.
- Foto capturada diretamente da câmera e GPS real. Um botão captura e envia; a interface diferencia envio pendente de confirmação central.
- Banco de horas passa a descontar o intervalo realmente registrado nas jornadas com quatro batidas. Históricos antigos não foram reescritos.
- Consulta de alterações por token, verificação a cada 30 segundos em aba visível e atualização ao voltar para a tela. Salvamentos continuam imediatos. Links privados de fotos são renovados periodicamente.
- Backup operacional real criado e verificado antes da atualização: 315 registros e 14 arquivos. A cópia criptografada está fora do repositório. Não inclui senhas nem configurações do Supabase Auth.
- Verificações locais: 131 testes aprovados, TypeScript e build de produção aprovados. Dependências de produção sem vulnerabilidades reportadas pelo npm audit.

## Operação contínua a confirmar

- Última execução bem-sucedida do backup agendado no GitHub e secrets do ambiente production-backup. O workflow a cada seis horas existe; sua execução remota ainda não foi comprovada nesta revisão.
- Ensaio de recuperação em projeto Supabase separado, incluindo contas, configuração de autenticação e evidências. A verificação do arquivo não equivale a esse ensaio completo.
- URL pública administrativa SITE_URL, monitoramento de disponibilidade e alertas de falhas/consumo.
- Homologação da câmera e do GPS em celulares reais. Nesta revisão não foram criadas batidas fictícias na base da empresa.

Nenhum sistema permite garantir falha zero ou perda zero; backups, restauração testada e acompanhamento de incidentes precisam permanecer ativos.

---

# Verificação de confiabilidade — 13/11/2026

Esta seção prevalece sobre os registros históricos abaixo.

## Correções desta revisão

- Produção exige sessão Supabase Auth e vínculo ativo em agency_members. Não aceita cookies de equipe antigos, identificação por nome ou senha padrão como autorização.
- Removido o workspace em memória. Falha de autenticação, autorização ou banco gera erro; nunca uma confirmação alternativa de salvamento.
- Respostas de produção não são enriquecidas com clientes, agenda, pontos, reembolsos, salários ou ajustes de horas demonstrativos. Dados existentes recebidos do banco são preservados, inclusive IDs com prefixos de simulação; removê-los automaticamente produziria exclusões involuntárias.
- Versão 2 continua atendendo os módulos compatíveis pelo RPC transacional existente. Lotes que contenham banco de horas são recusados integralmente antes de upload ou commit. Versão 3 usa os recibos com hash da migração 007.
- Corrigido Início para voltar ao topo mesmo quando já está na página inicial; área de toque ampliada.
- Atestados estavam exclusivamente no localStorage, sem armazenamento central e permissões de documentos. Novos envios e abonos foram bloqueados em produção até a implementação apropriada. Cópias locais existentes não foram apagadas; não representam registros corporativos confirmados.
- Preferências de WhatsApp ainda são de sessão; a interface não deve informar salvamento central dessas configurações. Automação e logs duráveis não foram certificados.
- Novo diagnóstico somente leitura: npm run check:cloud. Não certifica disponibilidade nem restauração real.

## Evidências e limites

- Consulta real em 13/11: Supabase acessível, esquema versão 2.
- 93 testes passaram, incluindo autorização SQL, rollback, concorrência, duplicação, criptografia, restauração operacional isolada e nove regressões das rotas de produção.
- TypeScript e build de produção passaram. Auditoria npm de dependências de produção: zero vulnerabilidades reportadas.
- Servidor compilado: workspace sem identidade válida retorna 401; login legado retorna 410; health retorna 200 com schemaVersion 2. Health verifica conectividade/esquema, não prontidão operacional completa.
- Não foram feitos cadastros, exclusões ou alterações na base real para os testes.
- Chave administrativa local não configurada. SITE_URL administrativo não preenchido. Não foi possível gerar o primeiro backup real nem confirmar agendamento/secrets remotos.

## Antes da adoção como única base

1. Exportar rascunhos e conferir registros que possam ter existido somente nas sessões antigas. Dados do antigo fallback não estavam no PostgreSQL e não podem ser presumidos recuperáveis.
2. Aplicar apenas supabase/migrations/007_durability.sql no SQL Editor. Não executar novamente o instalador completo. Confirmar SELECT public.agency_workspace_version(); retornando 3.
3. Configurar ambiente administrativo e secrets do backup conforme docs/IMPLANTACAO.md. Gerar backup, testar descriptografia e executar backup:drill.
4. Confirmar restauração em projeto Supabase de homologação, inclusive Auth e fotos; o ensaio local cobre tabelas operacionais e evidências, não contas/senhas/configuração do provedor.
5. Testar uma conta de cada perfil em celular e computador reais: cadastros, fotos, conflitos, internet interrompida, sessão expirada e recuperação de senha.
6. Configurar alertas de indisponibilidade/backup, responsáveis e política de retenção. Confirmar os requisitos de disponibilidade e recuperação com a agência.

Situação: correções locais verificadas; infraestrutura e homologação real pendentes. Não há garantia de ausência de falhas ou perda zero.

---

# Atualização de 12/11/2026

As informações abaixo de 22/10 são históricas. A atualização atual adiciona a migração 007 (versão 3), remove preenchimento demonstrativo em leituras de produção, compartilha banco de horas, isola rascunhos por sessão, preserva pendências após erro, protege repetições com fingerprint do conteúdo original e prepara backup a cada seis horas com ensaio de restauração isolado. O arquivo `docs/IMPLANTACAO.md`, seção Atualização de confiabilidade, contém a ativação.

Ainda NÃO foi confirmada ativação no Supabase/GitHub, não foi criado backup da base real e não houve commit/deploy. A chave administrativa local segue pendente de preenchimento pelo responsável. Não há garantia de perda zero.

---

# Estado da base central — 22/10/2026

## Implementado no código

- Modos explícitos de demonstração e produção; produção bloqueia acesso sem configuração.
- Cadastro inicial dos 20 membros oficiais, sem clientes nem atividades fictícias na base central.
- Login por Supabase Auth, definição/recuperação de senha e conferência da conta no servidor.
- Permissões por cargo aplicadas na interface, nas rotas e nas funções transacionais do PostgreSQL. Cargos não identificados não recebem acesso.
- Contratos e dados comerciais de clientes omitidos das respostas para equipe sem acesso a esse módulo.
- Persistência central dos clientes, agenda, relatórios, pontos, entregáveis, métricas cadastradas e menções cadastradas.
- Revisões por registro, rejeição de conflitos, transações de lote, recibos de requisição para evitar duplicação e histórico de alterações.
- Fotos privadas, endereços temporários, horário do servidor e cálculo de distância no banco para ponto externo.
- Estado explícito de confirmação, rascunhos recuperáveis por download, repetição de requisições e consulta periódica de alterações.
- Salvamento local da demonstração sem truncar listas/fotos quando falta espaço e sem sobrescrever dados antes de concluir a leitura inicial.
- Cópia criptografada complementar de dados e evidências, com teste de integridade. Workflow manual preparado; nenhuma automação externa foi ativada.
- Atualização corretiva do Next.js para 16.4.2, headers de proteção, rota de disponibilidade e configuração de verificações no GitHub.

## Verificado localmente

- Migrações executadas em PostgreSQL local via PGlite, com simulação das identidades e do esquema do Supabase.
- Testes de acesso anônimo, promoção indevida de cargo, isolamento dos pontos, restrição de contratos, relatórios do filmmaker, concorrência, transações e repetição de requisições.
- Exportação/restauração de snapshot do banco local, preservando registros e regras de acesso.
- Criptografia, recuperação binária e rejeição de backup alterado ou chave incorreta.
- Testes do cálculo de alterações e da preservação de edições feitas durante uma requisição.

Consulte o relatório de verificação entregue para o resultado final de lint, TypeScript, compilação e auditoria das dependências. PGlite não reproduz o serviço Auth, o serviço Storage, a rede e a hospedagem do Supabase; esses itens precisam ser validados na homologação real.

## Ainda depende da infraestrutura e da agência

- Criar os projetos empresariais, contratar/configurar os serviços adequados e cadastrar o domínio.
- Configurar SMTP, ativar os membros por e-mail e testar convite/recuperação de senha com o serviço real.
- Aplicar as migrações no Supabase, validar cookies, arquivos privados e sincronização em dois dispositivos reais.
- Ativar backups transacionais, retenção, alertas e agendamento da cópia independente; realizar o ensaio de recuperação na nuvem.
- Fornecer e cadastrar os clientes reais.
- Definir a geocerca da sede, eventuais exceções de jornada e validação pelo responsável por pessoal. O módulo de presença não é declarado como sistema de ponto certificado.
- Configurar a integração Meta/Instagram. As rotas antigas sem autenticação e assinatura deixaram de simular uma integração pronta.

## Limites desta etapa

- Esta é uma preparação técnica para uma única agência. Não é uma certificação de segurança, disponibilidade ou conformidade trabalhista.
- Dados são consultados por snapshots com atualização periódica. A sincronização não é instantânea e não usa assinatura Realtime. Antes de crescer significativamente o histórico, medir o volume e implementar paginação de relatórios/histórico conforme o uso real.
- Rascunhos podem conter dados internos e ficam temporariamente no navegador do usuário que editou. Use computadores protegidos; em conflito ou após expiração da sessão, a recuperação é por download e revisão, sem importação automática sobre a base central.
- Pontos são imutáveis e não podem ser excluídos pela interface. Fluxos de retificação e justificativa precisam ser definidos com a agência antes do uso formal.
- Campos de escala não podem ser sobrescritos por filmmakers; aprovação/publicação exige gestão. Exclusões com histórico relacionado são recusadas.
- O backup complementar pela API não é atomicamente consistente sob gravações simultâneas. Backups transacionais do provedor e recuperação dos arquivos são necessários.
- O backup complementar não restaura credenciais do Auth ou configurações do provedor; recuperação real deve seguir o procedimento validado em homologação.
- A auditoria npm de ferramentas de desenvolvimento ainda pode apontar avisos na cadeia do ESLint; isso não foi resolvido com downgrade incompatível ou atualização forçada. A auditoria de dependências de produção é verificada separadamente.

**Situação de liberação: não liberar como única base operacional antes de concluir os testes de homologação e recuperação descritos no guia.**

