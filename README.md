# Mantra Ateliê

Sistema de comissões de costura do Mantra · Outlet · Brechó · Ateliê com a Bendita Costura.

- Endereço: https://canasvieiras.github.io/mantra/ (só abre com o link completo de cada pessoa).
- Os dados ficam no ramo `mantra-dados`, no arquivo `mantra.json`, criptografados. Cada gravação vira um commit, que serve de histórico.
- As chaves dos links não ficam neste repositório. Nunca coloque nenhuma delas aqui.

## Como atualizar pelo chat

1. A pessoa envia as fotos dos talões ou descreve a mudança, e o link do brechó, se for uma conversa nova (o código curto abre a chave longa em `k.m` do arquivo, com `deCodigo` do app.js).
2. Baixe o `mantra.json` mais recente do ramo `mantra-dados`.
3. Rode `ferramentas/dados.mjs` com `ver` e depois com `aplicar`. As operações estão descritas no próprio arquivo.
4. Grave o resultado como novo commit no ramo `mantra-dados`, sem forçar.

Regras: comissão de 50% sobre a costura captada, mesmo que a cliente não tenha pago; peças do brechó ficam de fora; a semana vai de sábado a sexta, com pagamento na sexta; o recibo só é emitido depois do pagamento feito.
