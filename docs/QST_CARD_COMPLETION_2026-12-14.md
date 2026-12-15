# Finalização com cartão — S2 antes de S1

Esta rodada prioriza a criação real de pedidos nos oito runners existentes. Discovery, implementação e evidência histórica não constituem homologação da execução atual. Rewards CO/CL já possuem pedidos causalmente comprovados; não devem gerar novas compras para repetir a evidência.

## Correção PE SAM-25095

O cenário registrado parava na seleção do cartão. A implementação passa a reutilizar checkout PE, cartão de teste PE, MarketPaymentPage e OrderConfirmationPage, com histórico anterior à submissão e leitura GET do novo pedido contendo SKU, quantidade e total esperados. Um journal local protegido impede repetir uma submissão ambígua, inclusive antes de limpar o carrinho.

A primeira execução S2 de 14/12 chegou ao cartão, mas falhou por interceptação do clique no iframe. Evidência local: `test-results/evidence/qst-completion/pe-card-1797264062200`. Nenhuma submissão financeira ocorreu nessa tentativa. A correção utiliza o caminho de foco/teclado já comprovado no CO, agora também no PE; mantém campos editáveis/focados e readback do cartão. Uma execução posterior de CL SAM-24822 apresentou a mesma assinatura (`cl-card-1797266317285`), justificando estender o caminho ao CL. MX conserva a entrada por ponteiro. Sete regressões com Chromium real comprovam campos cobertos e somente leitura.

A segunda execução expôs o repasse incorreto de pseudo-cabeçalhos HTTP/2 ao cliente HTTP de evidência, antes da submissão. Corrigido para reutilizar somente a autorização observada, conforme o adapter CL existente. A terceira execução canônica terminou **PASS**: pedido **PE261214-79066094**, submissão `pe-mercadoCC` HTTP 200, confirmação pública e GET autenticado do novo pedido com SKU, quantidade e total exatos. Journal `CONFIRMED`; evidência local `test-results/evidence/qst-completion/pe-card-1797264863727/runtime-summary.json`. As duas falhas anteriores permanecem no histórico.

## Comandos individuais — PowerShell

Cada comando permite submissão de cartão no sandbox. Executar sequencialmente, com sessão verificada e S2 disponível. Não repetir após resultado ambíguo sem reconciliar o journal e o histórico. `ALLOW_PROFILE_WRITE=0` e `ALLOW_CRONJOB_RUN=0` preservam os limites desta missão.

```powershell
$env:ALLOW_PAYMENT_SUBMIT='1'
$env:ALLOW_PROFILE_WRITE='0'
$env:ALLOW_CRONJOB_RUN='0'
$env:ALLOW_REWARDS_REDEEM='0'

# MX Base Store
$env:MX_QST_ENVIRONMENT='S2'; $env:MX_QST_TARGET_IDS='SAM-25002'; npm run qst:mx:base-store
# MX EPP
$env:MX_QST_ENVIRONMENT='S2'; $env:MX_QST_TARGET_IDS='SAM-25045'; npm run qst:mx:epp
# PE Base Store
$env:PE_QST_ENVIRONMENT='S2'; $env:PE_QST_TARGET_IDS='SAM-25095'; npm run qst:pe:base-store
# PE Base Store Guest — confirmação com cartão explícito
$env:PE_QST_ENVIRONMENT='S2'; $env:PE_QST_TARGET_IDS='SAM-25099'; $env:PE_QST_CONFIRMATION_METHOD='card'; $env:PE_QST_GUEST_DELIVERY_MODE='pe-NORMAL2-0to1KG'; npm run qst:pe:base-store
# PE EPP
$env:PE_QST_ENVIRONMENT='S2'; $env:PE_QST_TARGET_IDS='SAM-25138'; npm run qst:pe:epp
# CO Base Store
$env:CO_QST_ENVIRONMENT='S2'; $env:CO_QST_TARGET_IDS='SAM-24912'; npm run qst:co:base-store
# CO EPP
$env:CO_QST_ENVIRONMENT='S2'; $env:CO_QST_TARGET_IDS='SAM-24953'; $env:CO_EPP_ALLOW_PRIMARY_MARKETING='1'; npm run qst:co:epp
# CL Base Store
$env:CL_QST_ENVIRONMENT='S2'; $env:CL_QST_TARGET_IDS='SAM-24822'; npm run qst:cl:base-store
# CL EPP
$env:CL_QST_ENVIRONMENT='S2'; $env:CL_QST_TARGET_IDS='SAM-24864'; npm run qst:cl:epp
```

Esses IDs correspondem aos cenários Registered. Guest deve seguir seu próprio SAM oficial; não se atribui aplicabilidade Guest ao EPP por equivalência. S1 requer sua própria sessão, massa e execução, alterando somente a variável de ambiente correspondente após validação dos pré-requisitos. Um PASS S2 não implica PASS S1.

MX SAM-25002/SAM-25045 conservam as lacunas oficiais condicionais de ClearSale/CronJob; criação de pedido isolada não comprova essas cláusulas adicionais. PSE/Cobre CO S2 permanece fora da reexecução (RT-804974). Não são publicados credenciais, journals ou artefatos de pagamento.

## Execuções desta rodada

**Retenção de evidências:** a limpeza inicial de uma execução manual MX em 14/12 removeu a pasta compartilhada `test-results/evidence`. A correção `ade7cf5` limita a limpeza aos dois JSONs do relatório corrente e possui regressões para raízes padrão e personalizada. Trinta referências de resultados observados foram marcadas com `rawEvidenceAvailable=false` e um índice local em `test-results/qst-priority/evidence-retention-2026-12-14/observations.json`. Esse índice não substitui os traces originais e nenhum arquivo bruto foi reconstruído. Resultados e Order IDs previamente observados permanecem no histórico; novos artefatos ficam em pasta isolada. Os artefatos EPP fora dessa pasta compartilhada não foram removidos por essa limpeza.

| País/loja | SAM | Jornada de cartão | Pedido | Limite da evidência |
|---|---|---|---|---|
| PE Base Store S2 | SAM-25095 | PASS canônico | PE261214-79066094 | Novo pedido, SKU/quantidade/total e confirmação comprovados |
| PE Base Store Guest S2 | SAM-25099 | PASS canônico | PE261214-79067744 | Pedido e confirmação; modo nativo elegível `pe-NORMAL2-0to1KG` selecionado explicitamente; falha do primeiro transportador preservada |
| MX Base Store S2 | SAM-25002 | PASS canônico da finalização | MX261214-79066105 | Mantidas as lacunas oficiais condicionais ClearSale/CronJob |
| MX EPP S2 | SAM-25045 | PASS canônico da finalização | MX261214-79066194 | Não homologa as cláusulas adicionais ClearSale/CronJob; implementação oficial permanece PARTIAL |
| CL EPP S2 | SAM-24864 | PASS canônico | CL261214-79066340_261214163205057 | Pedido causal da execução e confirmação; journal CONFIRMED |
| CO EPP S2 | SAM-24953 | PASS canônico | CO261214-79066165 | Consentimento da FIRST autorizado pelo operador; pedido causal e confirmação comprovados; raw FAIL inicial preservado |
| CL Base Store S2 | SAM-24822 | PASS canônico | CL261214-79066377_261214165216555 | Reexecução após correção de foco; FAIL anterior preservado |
| CO Base Store S2 | SAM-24912 | PASS canônico | CO261214-79066106 | Submissão única, confirmação e Order ID comprovados |
| PE EPP S2 | SAM-25138 | BLOCKED por pré-requisito conhecido | — | pe_membership_vip: CORPORATE_ACTIVATION_REQUIRED confirmado pelo keeper em 14/12; nenhum novo login tentado |

Evidências locais EPP: `test-results/epp/mx/s2/2026-12-14T16-20-57-985Z-43152`, `test-results/epp/cl/s2/2026-12-14T16-28-28-947Z-41024` e `test-results/epp/co/s2/2026-12-14T16-44-01-192Z-51128`. O bloqueio CO anterior permanece em `test-results/epp/co/s2/2026-12-14T16-34-13-691Z-29656`. Os preflights reutilizaram sessões verificadas, sem login. Execuções usam o working tree compartilhado, com os WIPs anteriores preservados; não se atribui todo o conteúdo local aos commits desta entrega. Nenhum resultado S1 é inferido.

PE Guest: trace e relatório do PASS preservados em `test-results/qst-priority/pe-card-1797281552370`. O modo anterior `pe-NORMAL-0to1KG` retornou HTTP 500 no endpoint nativo `deliverymodes/update`, antes do pagamento; evidência intacta em `test-results/qst-priority/pe-card-1797281114159`. O modo alternativo estava presente no DOM e no catálogo nativo. Não existe fallback automático nem alegação de correção do transportador.

PE Internet Banking SAM-25097: jornada completa adicionada usando o SafetyPay sandbox existente, mas a execução real permaneceu **FAIL**, em `test-results/qst-priority/pe-card-1797282157369`. A submissão nativa `pe-Bancapor/submitOrder` retornou HTTP 200, código de negócio `601`, mensagem `payment generic error`; não houve redirecionamento ao provedor. A referência inicial, isolada, era insuficiente para comprovar pedido. A consulta posterior ao Kibana comprovou a criação TEMPORARY de `PE261214-79067777_261214210429444` e, na mesma correlação, `Connection reset` no cliente HTTP do backend e URL SafetyPay nula. Criação comprovada separadamente; o FAIL permanece pela ausência do handoff do método, sem exigir captura financeira ou evolução do status. Journal OBSERVED_ORDER impede outra submissão. Prova: `test-results/qst-priority/pe-safetypay-final-diagnosis.json`. Esta ocorrência é distinta do PSE/Cobre CO e não foi atribuída ao mesmo ticket. S1 ainda não validado.

PE Cash SAM-25096: **PASS funcional reconciliado**, pedido **PE261214-79066192**. O FAIL bruto em `test-results/qst-priority/pe-card-1797283125325` permanece inalterado: a automação exigia a inclusão imediata na listagem de histórico. A revisão do mesmo trace comprovou `submitOrder` HTTP 200/código 101, GET autenticado do pedido criado seis segundos após a submissão, SKU/quantidade/total idênticos ao carrinho (4.969,60 PEN, abaixo do limite de 10.000) e confirmação “¡Muchas gracias por tu compra!” com o mesmo Order ID. Prova local com hashes: `test-results/qst-priority/pe-cash-functional-reconciliation.json`. A correção aceita GET do pedido exato validado no recibo, conservando as verificações de identidade, site, data, produto, quantidade e valor. Código 101 isolado continua insuficiente; liquidação financeira não é exigida para Cash. Nenhuma compra adicional foi feita. Implementação completa, raw Playwright ainda `failed`, resultado funcional revisado `PASS`.
