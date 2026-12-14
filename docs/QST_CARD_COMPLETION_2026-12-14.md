# Finalização com cartão — S2 antes de S1

Esta rodada prioriza a criação real de pedidos nos oito runners existentes. Discovery, implementação e evidência histórica não constituem homologação da execução atual. Rewards CO/CL já possuem pedidos causalmente comprovados; não devem gerar novas compras para repetir a evidência.

## Correção PE SAM-25095

O cenário registrado parava na seleção do cartão. A implementação passa a reutilizar checkout PE, cartão de teste PE, MarketPaymentPage e OrderConfirmationPage, com histórico anterior à submissão e leitura GET do novo pedido contendo SKU, quantidade e total esperados. Um journal local protegido impede repetir uma submissão ambígua, inclusive antes de limpar o carrinho.

A primeira execução S2 de 14/12 chegou ao cartão, mas falhou por interceptação do clique no iframe. Evidência local: `test-results/evidence/qst-completion/pe-card-1797264062200`. Nenhuma submissão financeira ocorreu nessa tentativa. A correção utiliza o caminho de foco/teclado já comprovado no CO, agora também no PE; mantém campos editáveis/focados e readback do cartão. MX/CL conservam seu comportamento.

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
# PE EPP
$env:PE_QST_ENVIRONMENT='S2'; $env:PE_QST_TARGET_IDS='SAM-25138'; npm run qst:pe:epp
# CO Base Store
$env:CO_QST_ENVIRONMENT='S2'; $env:CO_QST_TARGET_IDS='SAM-24912'; npm run qst:co:base-store
# CO EPP
$env:CO_QST_ENVIRONMENT='S2'; $env:CO_QST_TARGET_IDS='SAM-24953'; npm run qst:co:epp
# CL Base Store
$env:CL_QST_ENVIRONMENT='S2'; $env:CL_QST_TARGET_IDS='SAM-24822'; npm run qst:cl:base-store
# CL EPP
$env:CL_QST_ENVIRONMENT='S2'; $env:CL_QST_TARGET_IDS='SAM-24864'; npm run qst:cl:epp
```

Esses IDs correspondem aos cenários Registered. Guest deve seguir seu próprio SAM oficial; não se atribui aplicabilidade Guest ao EPP por equivalência. S1 requer sua própria sessão, massa e execução, alterando somente a variável de ambiente correspondente após validação dos pré-requisitos. Um PASS S2 não implica PASS S1.

MX SAM-25002/SAM-25045 conservam as lacunas oficiais condicionais de ClearSale/CronJob; criação de pedido isolada não comprova essas cláusulas adicionais. PSE/Cobre CO S2 permanece fora da reexecução (RT-804974). Não são publicados credenciais, journals ou artefatos de pagamento.
