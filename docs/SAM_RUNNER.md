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

Em execuções individuais com relatório, confira o arquivo `sam-run.json` ao lado de `results.json`. Ele registra o modo solicitado, a intervenção manual e o código de saída sem copiar dados de sessão. Para reproduzir um PASS local com navegador aberto, confira o mesmo SAM e ambiente, o modo `headed`, saída zero e resultado `passed` no Playwright. Confirme o pedido nos cenários que exigem compra. A listagem serve apenas para localizar o teste.

## Pagamentos locais em S2

Execute **uma linha por vez**. Cada comando com `--new-order` autoriza uma nova compra de teste em S2. Selecione só o caso que pretende executar. A opção `--headed` mostra o navegador. Para conferir apenas a seleção, acrescente `--list`. O modo de listagem desliga os envios.

```powershell
# CO FIRST · Rewards de 1 ponto e cartão
npm run sam -- SAM-24915 --env=S2 --new-order --headed
# CL FIRST · Rewards de 50 CLP e cartão
npm run sam -- SAM-24825 --env=S2 --new-order --headed
# CO FIRST · crédito
npm run sam -- SAM-24912 --env=S2 --new-order --headed
# CO convidado · débito DST
npm run sam -- SAM-24913 --env=S2 --new-order --headed
# CO convidado · Addi até a resposta do checkout
npm run sam -- SAM-24914 --env=S2 --new-order --headed
# CO convidado · Addi com clique manual em PAGAR AHORA
npm run sam -- SAM-24914 --env=S2 --headed --new-order --manual-payment
# MX convidado · PayPal sandbox e Cash
npm run sam -- SAM-25004 --env=S2 --new-order --headed
npm run sam -- SAM-25005 --env=S2 --new-order --headed
# MX FIRST · crédito
npm run sam -- SAM-25002 --env=S2 --new-order --headed
# PE FIRST · cartão e Pago Efectivo
npm run sam -- SAM-25095 --env=S2 --new-order --headed
npm run sam -- SAM-25096 --env=S2 --new-order --headed
# PE convidado · SafetyPay
npm run sam -- SAM-25097 --env=S2 --new-order --headed
# PE FIRST · Pagamento com Rewards de 10 pontos e cartão, carrinho vazio
npm run sam -- SAM-25098 --env=S2 --new-order --headed
# CL · cartão registrado, transferência e parcelas sem juros
npm run sam -- SAM-24822 --env=S2 --new-order --headed
npm run sam -- SAM-24823 --env=S2 --new-order --headed
npm run sam -- SAM-24824 --env=S2 --new-order --headed
```

O comando vale para um SAM Base Store por vez. Ele habilita os opt-ins do pedido no processo filho, mantém perfil e cron desligados e habilita resgate apenas nos pagamentos com Rewards de CO (SAM-24915), CL (SAM-24825) e PE (SAM-25098). Em CO use carrinho vazio ou uma unidade de RF32CG5910B1CO sem outro resgate ativo. O PayPal usa o comprador sandbox do runtime protegido. As sessões FIRST exigem autenticação válida. Nenhum dos comandos acima exige SECOND.

Para retomar o pagamento com Rewards de PE após erro por campos duplicados de titular, use o mesmo SKU e a pasta da execução original em `test-results/dst/pe/base_store/p2`. Substitua `ID_DA_PASTA` pelo nome numérico completo em `npm run sam -- SAM-25098 --env=S2 --headed --resume-rewards=ID_DA_PASTA`. Essa opção pode enviar o saldo ao cartão de teste uma vez. Ela exige o comprovante anterior, a mesma conta e o mesmo item no carrinho, o saldo e o valor pendente originais e ausência de tentativa de cartão. Não adiciona produtos nem resgata pontos novamente. Se houver divergência, confira a tentativa original antes de fazer outra compra.

Cada nova invocação explícita tem seu próprio identificador no terminal e registros independentes. O runner mantém um worker, zero retries e reserva exclusiva por mercado. Os registros antigos continuam disponíveis para conciliação. Se houver dúvida sobre um pagamento, confira o pedido antes de iniciar outra compra. A opção não muda Jenkins, S1, EPP nem as suítes. Para a execução comum sem `--new-order`, os controles anteriores continuam valendo.

**SAM-24914 — Payment using ADDI pay** continua parcial. Escolha apenas uma das duas linhas da Addi. Com `--manual-payment`, aguarde o contorno roxo no botão PAGAR AHORA da seção de parcelas. Clique nele uma vez e confira o resultado. Feche a janela para encerrar. O runner não clica nesse modo e impede um segundo envio pela mesma página. A opção `--pause-before-payment` serve apenas para inspeção. O modo manual usa um carrinho de visitante isolado e pode coexistir com a renovação das sessões registradas.

Uma rejeição ou transição sem confirmação do pedido e do callback termina sem PASS. Não contrate crédito real no provedor. Cash PE e SafetyPay podem reproduzir RT-806097 e RT-806098. Para conferir o erro da execução atual, abra o relatório indicado na saída.

Em CL, se o checkout ainda exibir `Puntos canjeados` de uma compra anterior, o teste mostra o motivo e termina com erro. Uma nova tentativa local tem seu próprio registro. Ela não cancela nem reaproveita o resgate de outro pedido. Confira o ID e o estado do carrinho antes de repetir. No MX, o SAM-25002 ainda tem etapas posteriores ao pedido pendentes e o SAM-25005 ainda depende da confirmação do Mercado Pago.

### Mobile sem pagamento

```powershell
npm run sam -- SAM-24924 --env=S2 --headed
npm run sam -- SAM-24834 --env=S2 --headed
npm run sam -- SAM-25107 --env=S2 --headed
npm run sam -- SAM-25015 --env=S2 --headed
```

## Escopo e execução

- QST usa o inventário de P1 em `governance/qst-implementation.json`. A exclusão oficial MX SAM-25006 permanece explícita em `utils/mxQstScope.cjs`. O export de 30/11 cita mx-mercadoCc. A combinação com Rewards ainda precisa de validação em MX. O inventário guarda o histórico.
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

As suítes DST e o modo `--list` sempre desabilitam pagamentos. Os pedidos DST individuais aceitos estão em `utils/dstExecution.cjs`. Os cenários de e-mail também exigem `VALIDATE_ORDER_EMAIL=1`. Use S2 explícito e evite um valor conflitante de `DST_ENVIRONMENT`.

## Pausa antes do pagamento

`--pause-before-payment` abre uma janela e pausa no checkout quando o fluxo chega ao ponto de intervenção. O Inspector permite revisar o estado e retomar com **Resume**. Não clique manualmente em pagar durante a pausa. Se houver navegação ou tentativa de `submitOrder` nessa janela, o runner interrompe a continuação e exige reconciliação. A pausa não concede permissão de compra, remove bloqueios nem substitui os pré-requisitos anteriores ao checkout.

| Mercado | SAMs com ponto de pausa | Momento |
|---|---|---|
| CO | SAM-24914 — Payment using ADDI pay | Para inspecionar, use apenas `--pause-before-payment`. Com `--new-order`, o Resume libera o envio automático. Para clicar pessoalmente, use o modo manual descrito acima. |
| CO | SAM-24912, SAM-24919 | Antes dos dados do cartão |
| MX | SAM-25002, SAM-25004 | Antes dos dados do cartão ou do clique no botão PayPal |
| PE | SAM-25095, SAM-25096, SAM-25097, SAM-25099 | Antes dos dados do cartão ou após validar o painel do método escolhido |
| CL | SAM-24822, SAM-24823, SAM-24824, SAM-24826 | Antes dos dados do cartão ou após selecionar o botão nativo |

Outros IDs ou conjuntos com pausa são rejeitados antes de iniciar. Se a proteção de duplicidade impedir o checkout, a pausa não ocorrerá.

## Login pela Home do México

Para executar **SAM-24962 — Login Home page** em uma sessão vazia, use o comando abaixo no PowerShell. A janela pede intervenção se o Samsung Account exigir CAPTCHA ou MFA. O teste exige retorno à Home MX, identidade da FIRST confirmada pela loja e opção de logout disponível. A execução padrão da campanha usa a sessão restaurada. O passo exportado cita CO, embora o inventário oficial atribua o caso a MX.

```powershell
$env:MX_QST_HOME_LOGIN='interactive'
try { npm run sam -- SAM-24962 --env=S2 --headed }
finally { Remove-Item Env:MX_QST_HOME_LOGIN }
```

## Troca de conta e de aparelho no DST S2

Use `npm run sam -- SAM-25031 --env=S2 --headed` para **Cart value when Reg user logs out** no México. O mesmo cenário usa SAM-24939 na Colômbia, SAM-24849 no Chile e SAM-25122 no Peru. São necessárias duas contas distintas com acesso ao mesmo programa, carrinhos vazios e produto configurado. O VIP do Peru exige Membership ativo.

O teste começa em um navegador temporário com a SECOND. Se o e-mail esperado não estiver configurado, o runner consulta a identidade da SECOND na Base Store de origem. Para CL e PE as consultas MX e CO devem identificar a mesma conta. A sessão da Base Store fica na origem. Conclua o login da SECOND no programa quando solicitado. Após o logout, o teste verifica a FIRST e o contato no checkout. Cada carrinho recebe um produto, sem compra ou limpeza automática.

**SAM-24981 — Samsung Care+ na página do produto (MX S2)**

Execute `npm run sam -- SAM-24981 --env=S2 --headed` com a aba MX do PreQA2 disponível e o carrinho de visitante vazio. Verifique o WMC com `npm run preqa2:health`. O teste usa uma aba temporária, seleciona o Galaxy S25+ de 512 GB na cor Negro Azulado e adiciona a proteção contra dano acidental. Depois de conferir o vínculo, o preço e o total, remove o produto de teste com o plano vinculado e confere o carrinho vazio. Um carrinho que já contém produtos é preservado. Não há pagamento.

Para **Add trade-in from BC/PDP page**, use o mesmo formato com SAM-24980 no México ou SAM-24891 na Colômbia. Mantenha a aba PreQA2 do país disponível. No México, deixe o carrinho de visitante vazio. Na Colômbia, o SAM-24891 abre um carrinho de visitante isolado. **Verify trade-in on cart page** (SAM-24894) usa a FIRST da Colômbia com carrinho vazio. No México, forneça `MX_TRADE_IN_IMEI` pelo ambiente local protegido. Nas execuções locais de S2 de SAM-24891 e SAM-24894, a ausência de `CO_TRADE_IN_IMEI` gera um IMEI sintético de 15 dígitos com verificador Luhn. Para usar um aparelho de QA específico, configure a variável no ambiente local. Não inclua o valor em argumentos ou relatórios. Os três casos aguardam validação funcional da avaliação e do vínculo da troca no carrinho.

## Evidências e validação

Cada execução imprime o diretório exclusivo em `test-results/sam`, `test-results/epp` ou `test-results/dst`. Consulte `results.json`, `html/index.html` e `evidence`. O runner local mantém traces e vídeos desligados e preserva as políticas de evidência das specs. Os detalhes podem conter dados privados e devem permanecer fora do Git.

O comando propaga erros do Playwright. Resultado ausente, duplicado ou pulado também retorna código diferente de zero. Um código de saída por si só não comprova os resultados esperados do Zephyr.

Em 16/12/2026, `npm run sam -- SAM-24789 --headless` executou o guest CL S2, verificou variante, preço e carrinho e terminou com 1 PASS em 59,1 s. Evidência local em `test-results/dst/cl/base_store/p2/1797469515966-67152/results.json`. Discovery confirmou as seleções QST Base Store MX 29, CL 31, PE 28 e CO 28, EPP MX 7 e DST Base Store CO 8 naquele snapshot. As variações com Inspector e janela foram verificadas em testes técnicos e discovery. Não houve submissão ou reteste funcional de pagamento nesta validação.

### Troca de conta e login EPP em janela nova

O **SAM-24986 — Cart value when Reg user logs out** usa as duas identidades MX Base Store já verificadas e exige os dois carrinhos vazios. Entre com a SECOND na primeira etapa. O teste adiciona um item, sai, verifica o carrinho anônimo e entra com a FIRST no mesmo navegador. Em seguida, confere o carrinho e os dados da FIRST no checkout. Pode ficar uma unidade de teste em cada conta. Não há envio de pedido.

```powershell
$env:MX_QST_CART_LOGOUT='interactive'
try { npm run sam -- SAM-24986 --env=S2 --headed }
finally { Remove-Item Env:MX_QST_CART_LOGOUT }
```

Os cenários **SAM-24836 — Epp Login, Chile** e **SAM-25109 — Epp Login, Peru** podem iniciar uma sessão vazia. Use apenas o bloco do país desejado. O modo interativo exige execução local, sem permissões de escrita, e reserva as sessões da loja e do programa. Conclua o CAPTCHA ou MFA quando solicitado. O programa VIP peruano exige uma assinatura ativa.

```powershell
$env:CL_EPP_QST_LOGIN='interactive'
try { npm run sam -- SAM-24836 --env=S2 --headed }
finally { Remove-Item Env:CL_EPP_QST_LOGIN }

$env:PE_EPP_QST_LOGIN='interactive'
try { npm run sam -- SAM-25109 --env=S2 --headed }
finally { Remove-Item Env:PE_EPP_QST_LOGIN }
```

### Resumo do carrinho registrado e avaliação de troca

No México, o **SAM-24973 — Order Summary on cart page** usa visitante por padrão. Para validar o resumo com a FIRST já autenticada, rode no PowerShell

```powershell
$env:DST_MX_SUMMARY_IDENTITY='registered'
try { npm run sam -- SAM-24973 --env=S2 --headed }
finally { Remove-Item Env:DST_MX_SUMMARY_IDENTITY }
```

No Chile, o **SAM-24800 — Add Recycle & Save from BC/PDP** depende da aba PreQA2 CL e da variável local `CL_QST_RECYCLE_SERIAL` com série de QA aprovada. A execução usa um carrinho de visitante isolado e preserva o carrinho da aba compartilhada. Execute `npm run sam -- SAM-24800 --env=S2 --headed`. A automação escolhe «Ninguno» em Samsung Care+, confirma a troca e verifica o serviço vinculado ao celular no carrinho.

### EPP S2 — e-mail de confirmação e rastreamento

| Cenário | MX | PE | CO | CL |
| --- | --- | --- | --- | --- |
| E-mail de confirmação do pedido | SAM-25048 | SAM-25141 | SAM-24956 | SAM-24867 |
| Rastrear pedido por e-mail e número | SAM-25050 | SAM-25143 | SAM-24958 | SAM-24869 |

Cada execução funcional cria um pedido de teste. Use um único ID por vez com a FIRST autorizada no programa, caixa sintética exclusiva e vazia, carrinho vazio e cartão sandbox. O rastreamento também exige um formulário de consulta do próprio programa. Se o endereço exibido no checkout divergir do destinatário validado, a execução para antes do pagamento.

Para listar sem comprar, use `npm run sam -- SAM-25048 --env=S2 --list`. Para executar, substitua o ID do exemplo no PowerShell. Os parâmetros de escrita valem apenas para o processo filho.

```powershell
cmd.exe /d /c "set ALLOW_ORDER_SUBMIT=1&&set ALLOW_PAYMENT_SUBMIT=1&&set VALIDATE_ORDER_EMAIL=1&&npm run sam -- SAM-25048 --env=S2 --headed"
```

A validação de e-mail exige `VALIDATE_ORDER_EMAIL=1`. O rastreamento lê o código de verificação na mesma caixa. Se houver confirmação de pedido e a prova posterior falhar, confira a evidência do pedido antes de iniciar outra compra.
