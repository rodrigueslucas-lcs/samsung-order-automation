# Diagnóstico de execução local de QST e DST

Revisão de 16/12/2026 sobre o checkout de trabalho com o runner de SAMs e o ajuste de SAM-24911. As classificações abaixo registram o que a implementação permite provar. O resultado funcional por SAM continua nos inventários e nas evidências de execução.

## Escopo do levantamento

Cruzei os 143 IDs de `governance/qst-implementation.json` com as 35 specs indicadas e os 96 P2 então registrados em `governance/dst-static-expansion.json` com suas 60 specs. As demais linhas do universo de 218 P2 não entram nessa contagem de definições estáticas. O número de definições pode aumentar em paralelo.

- QST tinha 59 chamadas a `test.skip` e 70 linhas contendo `catch` nas specs. Uma condição em fixture ou hook pode atingir vários casos. Nenhum `only`, `fixme` ou `test.fail` encontrado nas specs do recorte.
- Os wrappers P2 não tinham `test.skip` ou `catch` diretos. Os principais desvios estão nos fluxos de endereço e serviços em `flows/smb/dst*.js`.
- O levantamento textual orientou a leitura dos trechos relevantes, das dependências de pagamento e dos escopos. Ele não certifica toda ramificação de Page Objects ou toda combinação de mercado e ambiente. A disponibilidade de cada pré-requisito deve ser confirmada em runtime.

## Correções validadas

| Caso | Situação encontrada | Resultado |
|---|---|---|
| SAM-24911 CO Base Store | Um skip em S2 interrompia o caso antes do carrinho e impedia o reteste do RT-746043. O fallback para um ID sem handler também pulava silenciosamente. | Removidos o bloqueio estático e a tag de exclusão. A execução exige produto no carrinho, rolagem, sobreposição do tooltip e retorno ao topo. Se o controle estiver ausente, o teste verifica o rodapé carregado e anexa uma imagem. O relatório exige a assinatura específica da falha. Um handler ausente gera erro. |
| SAM-24911 CO S2 | Comando `npm run sam -- SAM-24911 --headless` | PASS autônomo, uma execução, zero skips, sem pedido. Evidência local em `test-results/sam/co/s2/4fc64104-c7c9-4985-a01e-7cf25c827b89/results.json`. Duração total de 82,7 s. |
| SAM-24789 CL S2 DST | O novo caso guest foi usado para verificar a execução por ID sem tocar nas contas registradas. | PASS autônomo em 59,1 s. `npm run sam -- SAM-24789 --headless` validou cor, preço e SKU no carrinho por PDP direta, adaptação de entrada aprovada. Evidência em `test-results/dst/cl/base_store/p2/1797469515966-67152/results.json`. |
| Seleção local | A seleção explícita podia herdar filtros de uma execução anterior. Um skip isolado podia encerrar o Playwright com código zero. | O [runner local](SAM_RUNNER.md) resolve o ID, exige escopo único e verifica os resultados por caso. Mantém as proteções de escrita e diretórios separados. |

## Prioridades para reteste

| SAM | Ponto de interrupção ou risco | Próxima ação segura |
|---|---|---|
| SAM-24823 CL | A versão inspecionada de `flows/cl/paymentFlows.js` fazia skip para S2 com base no RT-751761 antes da tentativa. | Revisar na frente de CL. Exigir evidência da falha na transferência e conciliar pedido anterior antes de repetir qualquer submit. |
| SAM-25046 MX EPP e SAM-24865 CL EPP | `utils/eppRegisteredPaymentDefect.cjs` reconhece programa e ambiente e anexa `QUARANTINED_NOT_REEXECUTED` antes da ação. Os registros históricos são RT-779284 em pymesmx e SAM-25161 em alianzas. | Conciliar iniciativas pendentes antes de permitir reteste controlado. Enquanto houver apenas registro histórico, não registrar nova reprodução ou PASS. |
| SAM-24914 CO — Payment using ADDI pay | Em 18/12, a execução automática falhou antes do clique por encontrar dois botões PAGAR AHORA. Após a correção do seletor, a execução com clique manual chegou ao submitOrder e registrou HTTP 200 com código de negócio 601 e alerta de pagamento. A assinatura corresponde ao [RT-806107](https://jira.secext.samsung.net/browse/RT-806107). | O [modo manual](SAM_RUNNER.md#pagamentos-locais-em-s2) comprovou a rejeição. Continuam pendentes a execução automática completa, a confirmação do pedido e o callback. |
| SAM-24915 CO e SAM-24825 CL | A proteção impede repetir resgates. Nos fluxos parciais, preparar pontos não prova a cobrança complementar. | Preservar o histórico e a autorização única. Implementar o restante do fluxo antes de conceder nova autorização. |
| SAM-25005 e SAM-25006 MX | O primeiro verifica a disponibilidade de Cash até a seleção. O segundo tem exclusão local explícita, devido ao caminho PSE da Colômbia na massa histórica. | Completar Cash até o pedido com massa elegível. Revisar o contrato Rewards MX com o export vigente antes de mudar a exclusão. |
| SAM-25004 MX, SAM-24912 CO, SAM-25096 e SAM-25097 PE | Os guards de tentativa ou pedido e as proteções de pagamento podem bloquear outro envio. | Preservar o PASS anterior quando aplicável. Obter uma conciliação antes de qualquer nova compra. Tratar os RTs de PE somente com os sintomas registrados. |
| SAM-25010 MX | O caminho S2 exige pedido causal e `MX_QST_TRACKING_CREATE_ORDER=1`, além da permissão de pagamento. | Não substituir por pedido anterior nem habilitar compra implicitamente. Validar o rastreio com as autorizações e dados corretos. |
| SAM-24952 CO EPP | O trigger de tooltip ausente só é defeito conhecido no programa e condição registrados. | Manter o motivo de massa separado do RT-746043 fora do programa comprovado. |

## Cobertura que ainda requer prova

Os grupos abaixo refletem lacunas de implementação observadas no inventário. A presença de um teste executável ou de uma validação parcial não encerra esses casos.

| Grupo | IDs | Verificação ainda necessária |
|---|---|---|
| Login | SAM-24962, SAM-25055, SAM-24873, SAM-24784, SAM-25109, SAM-24836, SAM-25080 | Transição de login a partir da entrada oficial. Reutilização de estado por si só não demonstra login pelo ponto de entrada exigido. |
| Conta e pedidos | SAM-25057, SAM-24786, SAM-24986 | Seções de pedidos exigidas e, no MX, logout e entrada com identidade independente. |
| Serviço e produto | SAM-24981, SAM-24982, SAM-25075, SAM-25076, SAM-24893, SAM-24880 | Origem, vínculo e persistência conforme o caso, com remoção quando exigida. Uma oferta visível não prova a aplicação. |
| Endereço e entrega | SAM-24993, SAM-24994, SAM-25000, SAM-25084, SAM-25090, SAM-24811, SAM-24817, SAM-24818 | Confirmar a leitura posterior no resumo e a diferença entre seleção, edição e persistência. |
| Visual desktop | SAM-25079, SAM-24806 | Conferir páginas e recursos dos passos oficiais além da home. |
| Pagamento e BackOffice | SAM-25002, SAM-25045, SAM-25104, SAM-24831 | Validar cláusulas condicionais de aprovação aplicáveis ao caso e origem do pedido para o processamento exigido. |
| DST endereço | SAM-24996, SAM-25035, SAM-25037, SAM-25038, SAM-25039, SAM-25128, SAM-24854, SAM-24943 | Revisar o ramo por ação em `dst*Addresses.js`. Alguns ramos terminam em `DST_OFFICIAL_GAP` após validar campos. Os cenários de gravação têm permissão separada. |
| DST serviço | SAM-25119, SAM-25120 | `dstServices.js` explicita lacunas de vínculo, preço e remoção. A prova de pré-requisito isolada não conclui o TC. |

## Erros tratados e preparação de massa

- Em SAM-25056 e SAM-25084, `profile-destructive.spec.js` ignora algumas falhas de limpeza de endereços. Verificar resíduos por identificador exclusivo e registrar erros de limpeza sem encobrir a falha original. Preservar `ALLOW_PROFILE_WRITE`.
- Em PE, `official-gap-safe.spec.js` recupera navegação e consulta o carrinho durante a aplicação de Trade-in. Se o carregamento ou a leitura falharem, evitar repetir mutação até confirmar o estado. Em MX, `tracking-safe.spec.js` usa fallbacks de popup e leitura. Diferenciar timeout de navegação de ausência legítima de pedido.
- Em DST, `dstCartQuantity.js`, `dstAddressNegative.js` e `dstRewards.js` observam promessas antes do clique. Uma captura imediata de rejeição requer revisão junto da espera posterior da promessa original. `dstSaveAddresses.js` já distingue falha principal de limpeza.
- O runner local preenche a URL de staging requerida pelas specs PE. Preservar guards de conta independente, permissão financeira, escrita de perfil, credenciais BackOffice e SKU elegível. Um bloqueio de sessão ou massa não justifica substituir o caso por outro teste.

Os checks técnicos associados foram `npm run qst:steps:gate`, `node --test reporting/tests/knownDefectsDashboard.test.cjs` e `node --test governance/tests/samRunner.test.cjs`. O gate de passos passou a detectar os 34 testes literais de CO. Os 12 testes de classificação e os sete do runner são validações técnicas.
