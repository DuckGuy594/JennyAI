# Segurança

## Como reportar

Não abra uma issue pública com detalhes de exploração, chaves ou dados de
usuário. Envie um relato privado ao maintainer pelo contato do repositório,
com versão, passos para reproduzir e impacto. Você receberá uma confirmação
quando o relato for triado.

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

## Dependências de build

A 1.0.1 publicada foi gerada antes do ajuste e o `npm audit` dela reporta 12
alertas (11 moderados e 1 alto) que vêm de ferramentas de **build**, não do
aplicativo empacotado. A 1.0.2 corrige isso com `overrides` no `package.json`:

- `tar` 8.1.3 (corrige o alerta alto);
- `@electron/asar` 4.3.4 e `@electron/universal` 3.0.6;
- `glob` 14.0.7, `minimatch` 11.0.10 e `rimraf` 6.1.4.

Com esses overrides, `npm audit` e `npm audit --omit=dev` reportam
**0 vulnerabilidades**. A árvore corrigida foi validada com 206/206 testes e
com o build completo do instalador NSIS. O app instalado não é afetado pelas
ferramentas de build porque elas não são copiadas para o `app.asar`.

Ainda assim, o build deve ser feito em uma máquina confiável e a release deve
ser conferida pelo SHA-256. Não use `npm audit fix --force`: ele sugere um
downgrade major do `electron-builder` para 25.1.0, que não é uma correção real
e pode quebrar o empacotamento.

## Assinatura

A 1.0.0, a 1.0.1 e a 1.0.2 são distribuídas sem assinatura Authenticode. O
código do app está público em `orbe-studio/` e o workflow de assinatura está
descrito em `SIGNING.md`; a assinatura passa a valer quando o SignPath
Foundation aprovar a conta e a política. Confira o SHA-256 publicado na
release antes de executar o instalador.
