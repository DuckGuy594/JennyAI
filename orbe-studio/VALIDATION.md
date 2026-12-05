# Validação

Checklist para confirmar uma release do Orbe Studio antes de publicá-la. As
checagens automáticas rodam no CI; as manuais precisam de uma máquina Windows
limpa (ou VM) e, para provedores de nuvem, de chaves fornecidas pelo testador.
Nenhuma chave real é gravada no repositório.

## Automático

Na pasta `orbe-studio`:

```powershell
npm ci
npm audit --audit-level=high
npm test
npm run release:check
npm run build:portable
```

O workflow `.github/workflows/orbe-studio-ci.yml` repete esses passos em
`windows-latest` com Node 24 e guarda o ZIP portátil como artefato por 7 dias.
O `release:check` confere a versão, a documentação, arquivos locais rastreados,
padrões de chave/caminho pessoal e o conteúdo do pacote portátil.

Teste opcional dos provedores com as suas chaves (nada é salvo em disco):

```powershell
$env:OPENROUTER_API_KEY = "..."
$env:GROQ_API_KEY = "..."
$env:GEMINI_API_KEY = "..."
node scripts/provider-smoke.mjs --all
node scripts/provider-smoke.mjs --ollama
```

Código de saída `0` = todos passaram; `1` = alguma falha; `2` = nada para
testar ou uso inválido.

## Matriz manual

Marque cada linha com a versão testada. Use `%APPDATA%\Orbe Studio\data` como
pasta de dados e confira que ela sobrevive a atualizações e remoções.

### Instalação limpa (Windows 10 22H2 e Windows 11 x64)

- [ ] O instalador abre, permite escolher a pasta e cria atalhos.
- [ ] O aviso 18+ aparece na primeira execução; recusar bloqueia o uso.
- [ ] O assistente de primeira execução abre e pode ser refeito depois.
- [ ] O gateway sobe em `http://127.0.0.1:4316` e `/health` responde.
- [ ] Uma instalação nova cria `gateway-token.txt` e mostra o token na Visão geral.
- [ ] O addon conecta com `gameKey` igual ao token e uma conversa funciona.
- [ ] Sem o token, as rotas `/v1` respondem 401.
- [ ] A voz local toca uma amostra em pt-BR (SAPI) ou mostra o aviso correto.
- [ ] Backup automático e backup manual são criados em `data\backups`.
- [ ] Com **Fechar para a bandeja** desligado, fechar a janela encerra o gateway e libera a porta 4316.
- [ ] Com **Fechar para a bandeja** ligado, fechar a janela mantém o gateway e o ícone da bandeja reabre a janela.
- [ ] **Sair** no menu da bandeja encerra o app e libera a porta.
- [ ] **Iniciar com o Windows** fica desabilitado no modo de desenvolvimento e, no app empacotado, inicia minimizado na bandeja.
- [ ] `app-preferences.json` é criado em `%APPDATA%\Orbe Studio` e `profiles.json` não muda.

### Atualização

- [ ] Instale a versão publicada anterior (por exemplo, 1.0.2).
- [ ] Crie perfis, converse, gere um backup e confira o idioma escolhido.
- [ ] Atualize para a versão nova pelo instalador ou pelo auto-update.
- [ ] `profiles.json`, histórico, backups, pacotes e tema continuam intactos.
- [ ] Instalação antiga sem token continua sem token e o addon antigo funciona.
- [ ] Gerar um token em Configurações não apaga dados; atualizar o `gameKey` faz o addon voltar a conectar.
- [ ] Remover o token volta a aceitar `gameKey` vazio.
- [ ] `config.json` ou `GATEWAY_TOKEN` continuam vencendo e não podem ser alterados pela interface.

### Portátil

- [ ] Extrair o ZIP em uma pasta com espaço e caractere não ASCII no caminho.
- [ ] Abrir `Orbe Studio.exe` sem Node.js instalado.
- [ ] Confirmar que a pasta portátil não se auto-atualiza e que o aviso está no `COMO USAR.txt`.
- [ ] Confirmar que `dist` não contém `config.json`, `secrets.json`, `gateway-token.txt`, `data`, `test` nem `scripts`.
- [ ] Confirmar o SHA-256 publicado contra o ZIP baixado.
- [ ] Ativar **Iniciar com o Windows** no portátil registra o caminho atual do executável e inicia minimizado na bandeja; mover a pasta exige desativar e ativar de novo.

### Segurança do gateway

- [ ] `curl` com `Host: evil.example` recebe 403.
- [ ] Requisição com `Origin: https://evil.example` recebe 403.
- [ ] Requisição sem token em `/v1/...` recebe 401 com `WWW-Authenticate: Bearer`.
- [ ] `Authorization: Bearer <token>` funciona tanto quanto `player2-game-key`.
- [ ] `/api/diagnostics` não contém o token, só `tokenConfigured`.
- [ ] A interface entrega CSP com `object-src 'none'` e `frame-src 'none'`.
- [ ] Host `0.0.0.0`/`::` desliga a checagem estrita; o token continua sendo a proteção.
- [ ] Um site aberto no navegador não consegue chamar o gateway (mesmo com `x-orbe-ui`).

### Provedores e formatos

- [ ] Ollama local responde com um modelo instalado (`provider-smoke --ollama`).
- [ ] OpenRouter, Groq e Gemini respondem com chaves reais do testador.
- [ ] OpenAI-compatível personalizado aceita URL e modelo editáveis.
- [ ] `profiles.json` v1 abre e regrava sem mudar de schema.
- [ ] Backup `orbe-backup` schema 1 restaura perfis, histórico, configurações e pacotes.
- [ ] Pacotes `.orbe` schema 1 e 2 importam, aplicam e revertem.
- [ ] Um arquivo de schema futuro é recusado com mensagem de atualização.
- [ ] Visualizador 3D abre `.bbmodel`, `.glb` e `.gltf` e exporta PNG/WebM.
- [ ] Interface em pt-BR, en, es e ru sem chaves de tradução faltando.

## Comunidade (1.1.0)

Smoke local em 2026-12-05, com dados temporários em vez de `%APPDATA%\Orbe Studio`:

- [x] `npm test`: 233/233; `npm audit --audit-level=high`: 0; `npm run release:check`: tudo certo para 1.1.0.
- [x] `npm run community:check -- submission.json`: aceitou um envio válido; recusou notas curtas e declaração SFW ausente.
- [x] `npm run community:check -- submission.json luna-v1.0.0.orbe`: confirmou que o `.orbe` anexado é o mesmo pacote do envio; um `.orbe` com versão diferente foi recusado. O script também imprimiu `sensitive-data: email, windowsPath` para um envio de teste, sem bloquear.
- [x] Interface em servidor local: o pacote `Luna` apareceu no seletor, o aviso **“Os criadores são responsáveis pelo que publicam.”** e as três declarações foram exibidos; um envio de teste foi preparado (HTTP 201) e o cartão mostrou **“Possível dado sensível no envio”** com os tipos `e-mail, caminho do Windows`. Um segundo envio pela UI mostrou o toast **“Envio preparado com avisos...”** e o cartão com `chave de API`.
- [x] Downloads reais do `.orbe` e do JSON concluíram com HTTP 200; o envio foi excluído (HTTP 200), o histórico voltou a zero e o console ficou limpo.
- [x] pt-BR, en, es e ru carregaram a página com o aviso de responsabilidade, as declarações e o novo aviso de dados sensível no cartão (`e-mail`/`caminho do Windows`/`chave de API` traduzidos), sem erros de console.
- [x] Pacote portátil 1.1.0 executado com `GATEWAY_DATA_DIR` temporário: `/health` respondeu 1.1.0, `/api/community` respondeu schema 1, o aviso apareceu no cartão e no toast, os downloads do `.orbe` e do JSON responderam HTTP 200, a exclusão respondeu HTTP 200 e não houve erro de console. ZIP de 161.508.972 bytes, SHA-256 `71F98433D83EEAAFF0477B177DD02FC256542B43BFB4331B422E388FB0108261`.
- [x] Instalador 1.1.0 instalado em silêncio numa pasta temporária (código 0): o app instalado respondeu `/health` 1.1.0, `/api/community` schema 1, criou um envio com avisos `email, apiKey`, baixou `.orbe`/JSON e excluiu o envio com HTTP 200. A desinstalação silenciosa removeu a pasta de instalação e preservou os dados temporários.
- [x] Os artefatos publicados da 1.0.4 foram preservados em `work/artifacts/orbe-studio-1.0.4-published/` antes do build; ZIP e instalador mantiveram os hashes publicados.
- [x] Atualização real 1.0.4 → 1.1.0 pelo updater: a instalação 1.0.4 encontrou a 1.1.0, baixou o diferencial de 1.805.801 bytes, instalou em silêncio e reabriu 1.1.0 respondendo `/health`; o app reaberto usou o `%APPDATA%\Orbe Studio` existente e preservou os 6 perfis, `pt_br`, `autoUpdate`, os 4 backups e `secrets.json`; apenas `savedAt` do `profiles.json` e o `updater-state.json` mudaram. A cópia temporária foi desinstalada e os atalhos e a entrada de desinstalação foram removidos.
- [ ] Pendente: curadoria real de um envio. Nada foi enviado ao PH.

## Registro

| Versão | Data | Windows | Instalação | Atualização | Portátil | Segurança | Provedores | Resultado |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1.0.2 | 2026-12-05 | 11 x64 | ok | 1.0.1 → 1.0.2 ok | ok | pendente | pendente | publicado sem assinatura |
| 1.0.3 | 2026-12-05 | 11 x64 | ok | 1.0.2 → 1.0.3 ok | ok (15/15 no pacote) | ok (15/15 no pacote) | pendente | 226/226 testes; instalado e portátil 15/15; auto-update real preservou 6 perfis, pt_br, 4 backups e autoUpdate; bandeja e saída limpa (código 0) |
| 1.0.4 | 2026-12-05 | 11 x64 | ok | 1.0.3 → 1.0.4 ok | ok (10/10 focado) | ok (10/10 focado) | pendente | 226/226 testes; correção do aviso do catálogo em 4 idiomas; auto-update real preservou 6 perfis, pt_br, 4 backups, autoUpdate, segredo, atalho e estado sem token; 17/17 checagens |
| 1.1.0 | 2026-12-05 | 11 x64 | ok (silenciosa em pasta temporária) | 1.0.4 → 1.1.0 ok (diferencial de 1.805.801 bytes; 6 perfis, pt_br, 4 backups e secrets preservados; savedAt e updater-state alterados) | ok (comunidade) | ok (comunidade) | pendente | 233/233 testes; aba Comunidade com aviso local de dados sensíveis em 4 idiomas; portátil e instalador responderam 1.1.0, schema 1, downloads e exclusão HTTP 200; desinstalação preservou os dados temporários; publicado sem assinatura |

Artefatos da 1.0.3:

- `Orbe-Studio-1.0.3-win-x64.zip`: 161.485.357 bytes, SHA-256 `43750EB60F6F721E6182CD5C009345D573B309846D0566364CFEB263031E2708`.
- `Orbe-Studio-Setup-1.0.3-win-x64.exe`: 122.869.985 bytes, SHA-256 `50C90C75804F0BC4C79BF6D7D9427C47A164DD1AD2ED134D42854CE485019EDD`; instalação silenciosa em pasta temporária OK, executável e desinstalador criados, versão 1.0.3 confirmada e remoção completa da pasta.
- `latest.yml`: 367 bytes, SHA-256 `B088D857B6316CF7F4AA83F14F709D633572FEB91855772DCE2921AA1B25EA38`.
- `Orbe-Studio-Setup-1.0.3-win-x64.exe.blockmap`: 129.919 bytes, SHA-256 `0C762C7DD6D8D2343768DDE39A0C8FEC6E84929EF2883BC079E384B7BE2E3FF9`.

Atualização real 1.0.2 → 1.0.3: o updater encontrou a 1.0.3, baixou o instalador exato de 122.869.985 bytes, instalou ao fechar e reabriu a 1.0.3 respondendo `/health`. Os 6 perfis, o idioma `pt_br`, os 4 backups, `autoUpdate` e o atalho da área de trabalho foram preservados; a instalação antiga continuou sem token. Um token criado na 1.0.3 sobreviveu a um reinício e foi removido depois; apenas o campo `savedAt` do `profiles.json` foi atualizado.

Artefatos da 1.0.4:

- `Orbe-Studio-1.0.4-win-x64.zip`: 161.486.074 bytes, SHA-256 `562C93CF116372B260188DF6A80A00DBF544775C19330E1807931D5301085B61`.
- `Orbe-Studio-Setup-1.0.4-win-x64.exe`: 122.870.088 bytes, SHA-256 `D292AD9E67C5C4ADDD7C75BC3EB4F20AED5A9681D02A36E6D5DDA9186087CD67`.
- `latest.yml`: 367 bytes, SHA-256 `94A51ACE505964633CE03D53A5F405BC3BA5E8897122F6CEBF89CFDFBB5294A1`; o SHA-512 confere com o instalador.
- `Orbe-Studio-Setup-1.0.4-win-x64.exe.blockmap`: 129.922 bytes, SHA-256 `69DB62F28775429B0113C640316B2D3AA65F053645C2F7658D9B7F72E150397F`.

Atualização real 1.0.3 → 1.0.4: o updater encontrou a 1.0.4, baixou a atualização diferencial (1.752.722 bytes), instalou pelo mesmo IPC do botão e reabriu a 1.0.4 respondendo `/health`. A verificação pós-update passou 17/17: o texto “Baixe um JSON…” aparece na UI e o antigo não; os 6 perfis, `pt_br`, `autoUpdate`, os 4 backups (nomes e hashes), `secrets.json`, o atalho da área de trabalho e o estado sem token foram preservados; apenas `savedAt` do `profiles.json` mudou. O `updater-state.json` passou a reportar `currentVersion` 1.0.4.

Artefatos da 1.1.0:

- `Orbe-Studio-1.1.0-win-x64.zip`: 161.508.972 bytes, SHA-256 `71F98433D83EEAAFF0477B177DD02FC256542B43BFB4331B422E388FB0108261`.
- `Orbe-Studio-Setup-1.1.0-win-x64.exe`: 122.883.520 bytes, SHA-256 `9493665680494D3EE78AA423DFBE045678D75D583AAC2CE380D731464F913B6E`; instalação silenciosa em pasta temporária OK, `/health` 1.1.0, Comunidade e downloads OK, desinstalação silenciosa removeu a pasta e preservou os dados temporários.
- `latest.yml`: 367 bytes, SHA-256 `DD9FDAB208717C686FF794FAA7656C8F4BD29E734A0A806A2054768A5742FB1B`; o SHA-512 confere com o instalador.
- `Orbe-Studio-Setup-1.1.0-win-x64.exe.blockmap`: 129.966 bytes, SHA-256 `4486CCA21F9B70BEE2207F30C6DA5E0BB2C02774192DF14DE0063A6B2A10DCF0`.
- `SHA256SUMS.txt` lista os quatro arquivos acima.

Publicação pós-release: a tag `orbe-studio-v1.1.0` e a release **Orbe Studio 1.1.0** foram publicadas com cinco assets, aparecem como **Latest** em `gh release list` e os hashes locais conferem com os digests da API do GitHub (`SHA256SUMS.txt` digest `7a099b7b...`). Os assets publicados foram preservados em `work/artifacts/orbe-studio-1.1.0-published/` com os mesmos hashes.

Atualização real 1.0.4 → 1.1.0: o updater da instalação 1.0.4 encontrou a 1.1.0, baixou o diferencial de 1.805.801 bytes (blockmap), instalou em silêncio pelo mesmo IPC do botão e reabriu 1.1.0 respondendo `/health`. O app reaberto usou o `%APPDATA%\Orbe Studio` existente: os 6 perfis, `pt_br`, `autoUpdate`, os 4 backups e `secrets.json` foram preservados (hash do segredo inalterado); apenas `savedAt` do `profiles.json` e o `updater-state.json` mudaram. O `updater-state.json` passou a reportar `currentVersion` 1.1.0 e `status` `not-available` na checagem seguinte. A instalação temporária foi desinstalada, os atalhos e a entrada de desinstalação foram removidos e a porta 4316 foi liberada.

## Limitações conhecidas

- A matriz em VMs Windows 10/11 ainda não é executada pelo maintainer neste ambiente; precisa de máquina limpa ou VM.
- Chaves reais de OpenRouter/Groq/Gemini são fornecidas pelo testador e não entram no CI.
- A assinatura Authenticode depende da aprovação do SignPath Foundation; até lá o SmartScreen pode avisar.
- O teste de atualização automática precisa do instalador NSIS publicado, não do ZIP portátil.
- O app reaberto pelo instalador do updater não herda `APPDATA`/`GATEWAY_DATA_DIR` de um teste isolado; ele usa o `%APPDATA%\Orbe Studio` existente. Para um teste realmente isolado, use uma conta do Windows ou VM separada.
