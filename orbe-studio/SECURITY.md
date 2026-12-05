# Segurança

## Como reportar

Não abra uma issue pública com detalhes de exploração, chaves ou dados de
usuário. Envie um relato privado ao maintainer pelo contato do repositório,
com versão, passos para reproduzir e impacto. Você receberá uma confirmação
quando o relato for triado.

## Gateway local

- O gateway escuta em `127.0.0.1` por padrão. Se você mudar `host` para
  `0.0.0.0` ou `::`, ele fica acessível na rede e a checagem estrita de
  `Host`/`Origin` é desligada; nesse caso o token é a proteção principal.
- Instalações novas criam um token de 32 bytes em
  `%APPDATA%\Orbe Studio\data\gateway-token.txt`. O valor aparece na interface
  para você colar no `gameKey` do addon e nunca é enviado para fora do PC.
- O token também pode vir de `token` no `config.json` ou de `GATEWAY_TOKEN`.
  Nesse caso ele vence o arquivo e a interface não pode trocá-lo.
- A comparação do token é feita em tempo constante. As rotas `/v1` aceitam
  `player2-game-key` ou `Authorization: Bearer`; sem o token correto, respondem
  `401` com `WWW-Authenticate: Bearer`.
- Requisições com `Host` ou `Origin` de outro site são recusadas com `403`,
  mesmo que tenham o header `x-orbe-ui`. Isso impede que uma página aberta no
  navegador fale com o gateway (CSRF/DNS rebinding).
- O token protege contra acesso pela rede e pelo navegador, não contra outro
  processo rodando como o mesmo usuário do Windows: esse processo já pode ler a
  pasta de dados e o próprio `gateway-token.txt`.
- `/api/status` devolve o token para a interface copiar; `/api/diagnostics` e o
  pacote de suporte mostram apenas `tokenConfigured`.
- A interface entrega CSP com `object-src 'none'` e `frame-src 'none'`, além de
  COOP, CORP e Permissions-Policy restritivos.

## Chaves de API

- As chaves ficam em `secrets.json`, separado de `profiles.json`, e nunca são
  devolvidas para a interface.
- No aplicativo Electron do Windows, o arquivo é criptografado com DPAPI e
  vinculado ao usuário do sistema.
- No modo standalone (`node src/main.js`), o arquivo fica em texto puro com
  permissão restrita; use variáveis de ambiente se preferir não gravá-lo.
- Nunca faça commit de `secrets.json`, `.env`, `.pfx` ou senhas. O `.gitignore`
  cobre os arquivos locais, mas confira `git status` antes de publicar.
- Chaves de provedores gratuitos (OpenRouter, Groq, Gemini) também são suas:
  o app não inclui chave embutida nem baixa chave de modelo.

## Comunidade

A aba **Comunidade** só grava arquivos locais em
`%APPDATA%\Orbe Studio\data\community\submissions`. Nada é enviado, instalado
ou publicado automaticamente; o criador baixa o `.orbe` e o JSON e abre uma
issue pública no GitHub.

O app mostra um aviso local e **não bloqueante** quando encontra padrões de
e-mail, caminho de usuário do Windows, chave de API, chave privada,
token/segredo ou webhook do Discord nas notas ou no pacote. O aviso é uma ajuda
de revisão, não uma garantia: o criador continua responsável por remover dados
sensíveis antes de publicar. `npm run community:check` repete a checagem para a
curadoria.

## Dependências de build

A 1.0.1 publicada foi gerada antes do ajuste e o `npm audit` dela reporta 12
alertas (11 moderados e 1 alto) que vêm de ferramentas de **build**, não do
aplicativo empacotado. A 1.0.2 corrigiu isso com `overrides` no `package.json`,
e a 1.1.0 mantém a mesma árvore:

- `tar` 8.1.3 (corrige o alerta alto);
- `@electron/asar` 4.3.4 e `@electron/universal` 3.0.6;
- `glob` 14.0.7, `minimatch` 11.0.10 e `rimraf` 6.1.4.

Com esses overrides, `npm audit` e `npm audit --omit=dev` reportam
**0 vulnerabilidades**. A árvore atual foi validada com 233/233 testes e o
workflow `.github/workflows/orbe-studio-ci.yml` repete auditoria, testes,
`release:check` e build portátil em `windows-latest`. O app instalado não é
afetado pelas ferramentas de build porque elas não são copiadas para o
`app.asar`.

Ainda assim, o build deve ser feito em uma máquina confiável e a release deve
ser conferida pelo SHA-256. Não use `npm audit fix --force`: ele sugere um
downgrade major do `electron-builder` para 25.1.0, que não é uma correção real
e pode quebrar o empacotamento.

## Assinatura

A 1.0.0, a 1.0.1, a 1.0.2, a 1.0.3, a 1.0.4 e a 1.1.0 são distribuídas sem assinatura Authenticode. O
código do app está público em `orbe-studio/` e o workflow de assinatura está
descrito em `SIGNING.md`; a assinatura passa a valer quando o SignPath
Foundation aprovar a conta e a política. Confira o SHA-256 publicado na
release antes de executar o instalador.
