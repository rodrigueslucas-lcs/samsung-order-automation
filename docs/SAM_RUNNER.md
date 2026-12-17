# Executar SAMs localmente

Na raiz do projeto, com as dependências e o Chrome instalados, use o ID oficial para selecionar o caso ou informe o mercado para selecionar a suíte. O padrão é S2, sem janela. O ID define o mercado, a loja e a suíte. Para a suíte inteira, a loja padrão é Base Store.

```powershell
npm run sam -- SAM-24789 --headless
npm run sam -- SAM-24914 --headed
npm run sam -- SAM-24914 --debug
npm run sam -- SAM-24914 --pause-before-payment
npm run sam -- SAM-25021 --store=epp --list
npm run qst -- --market=mx
npm run qst -- --market=mx --store=epp --list
npm run dst -- --market=co --headed
npm run dst -- --market=cl --store=base-store --env=S1 --list
```

Acrescente `--list` para conferir a seleção sem abrir navegador, reservar contas ou submeter pedidos. `--env=S1` usa apenas S1. A disponibilidade de massa, programas e sessões varia por ambiente. `--debug` abre o Playwright Inspector. Combinar `--headless` com qualquer modo visual é inválido.

## Escopo e execução

- QST usa o inventário de P1 em `governance/qst-implementation.json`. A exclusão oficial MX SAM-25006 permanece explícita em `utils/mxQstScope.cjs`. O PSE citado na massa desse Rewards pertence à Colômbia. O inventário guarda o histórico.
- DST usa os P2 registrados em `governance/dst-static-expansion.json` e o plano de `utils/dstExecution.cjs`. O comando por mercado inclui somente as definições vinculadas ao runner, inclusive as parciais. A listagem não prova homologação dos 218.
- EPP QST usa a configuração e a reserva de conta do runner EPP. Base Store QST usa as mesmas specs e projetos Playwright da campanha, com seleção local, um worker e zero retries. As etapas de empacotamento, publicação de sessões, consolidação de defeitos e relatórios executivos do Jenkins continuam na pipeline.
- Prepare uma sessão verificada para casos autenticados e uma segunda identidade independente quando exigida. A execução local desliga renovação automática e não publica credenciais. Feche ou conclua a execução que utiliza o perfil antes de iniciar outra. `BUSY` retorna 73.
- Os opt-ins de pagamento, perfil, Rewards e cron permanecem desativados por padrão. Use apenas os opt-ins autorizados do caso no ambiente do processo. Exemplo em PowerShell para uma única execução com autorização financeira já concedida, **após reconciliar qualquer tentativa pendente**.

```powershell
$env:ALLOW_PAYMENT_SUBMIT = '1'
try { npm run sam -- SAM-25004 --pause-before-payment }
finally { Remove-Item Env:ALLOW_PAYMENT_SUBMIT -ErrorAction SilentlyContinue }
```

O exemplo pode gerar um pedido real em staging ao retomar. O runner preserva as travas de tentativas pendentes e os demais requisitos de massa. A execução de um conjunto DST que mistura escrita de perfil e leitura exige retirar a permissão ou selecionar somente o caso de escrita.

As suítes DST e o modo `--list` sempre desabilitam pagamentos. A única exceção para execução individual DST é `npm run sam -- SAM-24916 --env=S2`, no CO Base Store. Essa execução pode criar um pedido em staging quando `ALLOW_ORDER_SUBMIT=1` e `ALLOW_PAYMENT_SUBMIT=1` estiverem autorizados e o controle de tentativas pendentes permitir o envio. O S2 precisa ser explícito no comando ou em `DST_ENVIRONMENT=S2`. Um valor conflitante de `DST_ENVIRONMENT` impede o envio.

## Pausa antes do pagamento

`--pause-before-payment` abre uma janela e pausa no checkout quando o fluxo chega ao ponto de intervenção. O Inspector permite revisar o estado e retomar com **Resume**. Não clique manualmente em pagar durante a pausa. Se houver navegação ou tentativa de `submitOrder` nessa janela, o runner interrompe a continuação e exige reconciliação. A pausa não concede permissão de compra, remove bloqueios nem substitui os pré-requisitos anteriores ao checkout.

| Mercado | SAMs com ponto de pausa | Momento |
|---|---|---|
| CO | SAM-24914 | Painel Addi validado em S2. Ao retomar, a proteção do RT-806107 continua ativa e nenhuma compra é submetida pela automação. |
| CO | SAM-24912, SAM-24919 | Antes dos dados do cartão |
| MX | SAM-25002, SAM-25004 | Antes dos dados do cartão ou do clique no botão PayPal |
| PE | SAM-25095, SAM-25096, SAM-25097, SAM-25099 | Antes dos dados do cartão ou após validar o painel do método escolhido |
| CL | SAM-24822, SAM-24823, SAM-24824, SAM-24826 | Antes dos dados do cartão ou após selecionar o botão nativo |

Outros IDs ou conjuntos com pausa são rejeitados antes de iniciar. Se a proteção de duplicidade impedir o checkout, a pausa não ocorrerá.

## Evidências e validação

Cada execução imprime o diretório exclusivo em `test-results/sam`, `test-results/epp` ou `test-results/dst`. Consulte `results.json`, `html/index.html` e `evidence`. O runner local mantém traces e vídeos desligados e preserva as políticas de evidência das specs. Os detalhes podem conter dados privados e devem permanecer fora do Git.

O comando propaga erros do Playwright. Resultado ausente, duplicado ou pulado também retorna código diferente de zero. Um código de saída por si só não comprova os resultados esperados do Zephyr.

Em 16/12/2026, `npm run sam -- SAM-24789 --headless` executou o guest CL S2, verificou variante, preço e carrinho e terminou com 1 PASS em 59,1 s. Evidência local em `test-results/dst/cl/base_store/p2/1797469515966-67152/results.json`. Discovery confirmou as seleções QST Base Store MX 29, CL 31, PE 28 e CO 28, EPP MX 7 e DST Base Store CO 8 naquele snapshot. As variações com Inspector e janela foram verificadas em testes técnicos e discovery. Não houve submissão ou reteste funcional de pagamento nesta validação.
