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

## Registro

| Versão | Data | Windows | Instalação | Atualização | Portátil | Segurança | Provedores | Resultado |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1.0.2 | 2026-12-05 | 11 x64 | ok | 1.0.1 → 1.0.2 ok | ok | pendente | pendente | publicado sem assinatura |
| dev | 2026-12-05 | 11 x64 | — | — | ok (14/14 no pacote; SHA-256 `10CCC04A772F5836A469C2EDE2D70C6D8701D0D37AA96A6C6480A0D441E38091`) | ok (14/14 no pacote) | pendente | 226/226 testes; bandeja e saída limpa validadas no Electron |
| 1.0.3 | — | — | — | — | — | — | — | reservado |

## Limitações conhecidas

- A matriz em VMs Windows 10/11 ainda não é executada pelo maintainer neste ambiente; precisa de máquina limpa ou VM.
- Chaves reais de OpenRouter/Groq/Gemini são fornecidas pelo testador e não entram no CI.
- A assinatura Authenticode depende da aprovação do SignPath Foundation; até lá o SmartScreen pode avisar.
- O teste de atualização automática precisa do instalador NSIS publicado, não do ZIP portátil.
