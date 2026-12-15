# QST — continuação funcional de 7c767b0

## Indicadores separados

QST/P1: **96 → 98 IMPLEMENTED de 143** (68,53%); 44 PARTIAL e uma exclusão local preservada. Dos 98, um usa a equivalência funcional expressamente aprovada pelo operador para SC+ CO; esse desvio não altera a definição Zephyr e não é homologação formal. Resultado funcional atual: **35 PASS, 3 FAIL, 1 BLOCKED e 104 NOT_RUN**. O baseline do checkpoint era 32 PASS, 4 FAIL e 107 NOT_RUN. Os resultados históricos não foram substituídos.

DST/P2 permanece **83/218** (38,07%), sem expansão nesta rodada. Uma jornada financeira comprovada não homologa cláusulas oficiais adicionais nem altera a prioridade de um SAM.

| País | Loja | Oficial P1 | IMPLEMENTED | PARTIAL | Excluído local | PASS | FAIL | BLOCKED | NOT_RUN |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| MX | Base Store | 30 | 17 | 12 | 1 | 8 | 0 | 0 | 22 |
| MX | EPP | 7 | 5 | 2 | 0 | 0 | 0 | 0 | 7 |
| PE | Base Store | 28 | 17 | 11 | 0 | 12 | 1 | 0 | 15 |
| PE | EPP | 6 | 5 | 1 | 0 | 0 | 0 | 0 | 6 |
| CO | Base Store | 28 | 20 | 8 | 0 | 7 | 0 | 0 | 21 |
| CO | EPP | 6 | 6 | 0 | 0 | 2 | 1 | 0 | 3 |
| CL | Base Store | 31 | 22 | 9 | 0 | 4 | 1 | 1 | 25 |
| CL | EPP | 7 | 6 | 1 | 0 | 2 | 0 | 0 | 5 |

Todos os números acima são P1/QST. O quadro usa `currentRuntime`, separado de Jenkins histórico e dos PASS parciais de finalização MX registrados em `cardOrderRuntime`. PASS funcional pode ser reconciliação de uma execução real; isso não muda seu raw Playwright nem declara execução individual de outro spec.

## Resultados desta continuação

| SAM | Resultado funcional | Order ID | Evidência e limite |
|---|---|---|---|
| SAM-25096 PE Base | PASS reconciliado | PE261214-79066192 | Mesmo trace da execução: submit 101, GET do pedido criado depois da submissão, SKU/quantidade/total corretos e recibo com número. `pe-cash-functional-reconciliation.json`; raw FAIL mantido. Nenhuma nova compra. |
| SAM-25002 MX Base | PASS da criação do pedido reconciliado | MX261210-79046066 | Execução manual existente: GET autenticado confirmou criação em 14/12 às 20:37:40 UTC, após submit às 20:37:36 UTC, SKU SM-F741BAKJLTM, quantidade 1, total 24.999 MXN e SHIPPING_REQUESTED. Página branca/raw FAIL separados; não homologa ClearSale/CronJob nem prova UI de confirmação. |
| SAM-24866 CL EPP | PASS por reaproveitamento de evidência real | CL261214-79066340_261214163205057 | O Expected Result exige número na confirmação após pedido com qualquer método. A execução canônica já aprovada do SAM-24864 contém prova causal e screenshot do mesmo número. Spec SAM-24866 não reexecutado; nenhuma compra adicional. |
| SAM-24824 CL Base | BLOCKED por massa | — | Checkout real ofereceu somente `1 cuota`; nenhuma opção múltipla explicitamente sem juros. Nenhuma submissão. Raw skipped e motivo preservados. |
| SAM-25097 PE Base | FAIL por integração externa; criação comprovada separadamente | PE261214-79067777_261214210429444 | Kibana comprovou criação TEMPORARY após submit e, na mesma correlação, `java.net.SocketException: Connection reset` no cliente HTTP do backend e URL de pagamento SafetyPay nula. Falha anterior ao handoff; não é reprovação por TEMPORARY ou falta de captura financeira. Nenhuma repetição do pagamento. |
| SAM-24892 CO Base | PASS canônico com equivalência aprovada | — | Operador aprovou produto pela PDP + serviço no carrinho. Execução nova em guest isolado comprovou A34, plano P-GT-NCXCS0HV, serviço 200.000 COP, total 2.399.920 COP, persistência e remoção/restauração para 2.199.920 COP. Não declara seletor SC+ na PDP nem homologação formal. |

Evidências locais isoladas sob `test-results/qst-priority/`:

- `pe-cash-functional-reconciliation.json`: hashes do trace e screenshot originais, criação após submit, recibo e valores; raw em `pe-card-1797283125325`.
- `mx-existing-2026-12-14/`: cópia preservada da execução manual MX, sem modificar a origem; `mx-existing-order-readback.json`: GETs somente leitura com referência completa e pública, ambos retornando o mesmo pedido.
- `cl-epp-confirmation-reconciliation.json`: vínculo explícito ao SAM-24864 e hash do screenshot intacto em `test-results/epp/cl/s2/2026-12-14T16-28-28-947Z-41024`.
- `cl-installments-1797288198080`: bloqueio antigo antes da jornada; `cl-installments-1797288348419`: revalidação real e opção nativa única de uma parcela, anexada no relatório Playwright.
- `co-care-pdp-1797287449004`: primeira leitura sem resposta do produto; diagnóstico posterior obteve produto 200. `co-care-pdp-1797287883076`: Add A34 200 e modal “Artículo agregado”, sem seleção de serviço. A falha do diagnóstico por dois dialogs não constitui defeito de produto.
- `co-care-canonical-1797299275333`: SAM-24892 canônico, 1 PASS em 66,4 segundos; `evidence/storefront/qst-evidence.json` contém SKU, plano, quantidades, composição do preço, persistência, remoção e aprovação da equivalência. Contexto guest novo e fechado pelo próprio fluxo; carrinho da FIRST preservado.

## Correções

- Cash PE: o recibo validado pode identificar o GET exato do pedido antes de ele aparecer na listagem. Mantidas as verificações de novo pedido, próprio site, tempo de criação, SKU, quantidade e valor. Os demais consumidores continuam com o comportamento anterior por padrão.
- CL parcelas: retirada somente a quarentena incondicional do SAM-24824 baseada na antiga hipótese global de impossibilidade de pedidos. O PASS real do cartão S2 no mesmo fluxo contradiz essa hipótese. RT histórico permanece OPEN; transferência Base e EPP continuam separadas. A exigência de parcela múltipla sem juros permanece intacta.
- Limpeza MX corrigida anteriormente em `ade7cf5`: nenhum diretório de evidências de outro mercado é apagado. Os resultados novos usam pastas isoladas. O incidente anterior de arquivos brutos removidos continua explicitamente documentado em `QST_CARD_COMPLETION_2026-12-14.md`.

## Dependências e próximos alvos

- CL SAM-24824: cartão/condição aprovada que ofereça parcelas múltiplas sem juros. A opção única de uma parcela não satisfaz o cenário.
- PE SAM-25097: causa externa ao Playwright comprovada em `pe-safetypay-final-diagnosis.json`. O cliente HTTP do SAP perdeu a conexão e a facade SafetyPay retornou URL nula, na mesma correlação de requisição, às 21:04:32 UTC. Solicitar verificação da conectividade/configuração da integração backend–SafetyPay e retorno de uma URL válida. O ponto da rede responsável pelo reset não foi determinado. A tentativa criada foi marcada OBSERVED_ORDER e impede repetição; não foi cancelada nem confirmada como pagamento concluído.
- SC+ CO: equivalência aprovada e execução concluída. A seleção do serviço na própria PDP não foi demonstrada; o desvio permanece explícito no inventário e no resultado. Nenhuma definição oficial foi reescrita.
- MX Cash SAM-25005: produto de até 10.001 MXN com estoque. Flip6 padrão excede o limite; A06 e variantes consultadas têm estoque zero, embora o objeto principal exponha `purchasable=true`. Diagnóstico real `mx-cash-readiness-1797289096395` parou antes do checkout e da submissão. Nenhum fallback de SKU foi incorporado.
- CO ADDI SAM-24914: GET atual de métodos retornou Rewards, cartão, PSE, carteiras e Line of Credit; ADDI não foi anunciado. `co-native-payment-catalog.json`. PSE não foi submetido nem tratado como equivalente a ADDI.
- PayPal MX: permanece PARTIAL; o componente atual valida o seletor, sem jornada de pagamento/retorno ou comprador sandbox comprovados nesta entrega. Preservar a distinção entre seletor e pagamento concluído.
- PE EPP, PSE/Cobre CO e quarentenas específicas EPP permanecem preservados, sem novas tentativas.
- S1: MX/PE/CO/CL retornaram 302 para `/onlinestore/uk/SystemParking.html`, inclusive com cookies dos estados existentes. `s1-existing-state-preflight.json`. Não se conclui expiração de sessão; nenhuma renovação ou submissão S1 foi realizada.

## Validação e versionamento

36 testes focados de leitura causal/recibo/Cash/CL/PE, quatro de inventário, 11 de contrato CL e dez de SC+/isolamento aprovados. Gates de escopo oficial, passos e arquitetura aprovados. Nenhuma campanha completa, CronJob, nova compra nesta continuação ou investigação dos tickets manuais foi realizada.

Kibana: corrigido somente o rótulo inglês `Passcode`, observado no SSO S2; bootstrap anterior reconhecia Código/Code e encerrava por timeout mesmo com o campo correto aberto. Cinco regressões de login passaram, sem ler/preencher/submeter TOTP. Após autorização legítima nova, health READY e consultas reais somente leitura correlacionaram a tentativa PE. O índice não anunciou `logs.contextMap.order_code`; não se inventou o campo. A correlação usou o código exato em `logs.message` e seus UUIDs de requisição, no intervalo original, produzindo a causa acima. Nenhum log bruto, credencial ou sessão foi publicado.

`aa974e5`: correção Cash e PASS reconciliado; `af9a9a0`: Care, CL e reconciliações funcionais; ambos publicados no origin. O staging seletivo do proprietário CO incluiu somente import, corpo e título do SAM-24892; o WIP Summary continua fora do índice. Os 144 hashes de proprietários do histórico de proposta foram conferidos contra a árvore publicada, sem incorporar WIP para satisfazer o teste de digest do working tree. WIPs MX, Summary, Address e exports internos não integram esses commits. O ajuste mínimo Passcode e a conclusão do diagnóstico compõem o último bloco.
