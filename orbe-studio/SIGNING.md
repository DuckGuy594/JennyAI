# Assinatura de código

## Estado atual

A 1.0.0, a 1.0.1, a 1.0.2, a 1.0.3, a 1.0.4 e a 1.1.0 são distribuídas **sem assinatura Authenticode**.
O Windows SmartScreen pode mostrar "Windows protegeu o seu PC". O SHA-256
publicado na release continua sendo a forma de conferir o arquivo.

O código do aplicativo agora está público em `orbe-studio/`, neste mesmo
repositório. O workflow `.github/workflows/orbe-studio-sign.yml` já compila,
testa, envia o instalador ao SignPath e regenera `latest.yml` e `.blockmap`
depois da assinatura. O que falta é a aprovação da conta/organização no
**SignPath Foundation** e a configuração dos secrets no GitHub. Nenhuma
release é assinada automaticamente antes disso.

## O que é assinado

- Instalador NSIS: `Orbe-Studio-Setup-<versão>-win-x64.exe`.
- O ZIP portátil continua sem assinatura por enquanto. O foco é o instalador,
  que é o arquivo baixado e executado pelo usuário e o mesmo usado pelo
  atualizador automático.
- A assinatura **altera os bytes** do instalador. Por isso o workflow roda
  `scripts/finalize-signed-release.mjs` depois do SignPath para recalcular o
  SHA-512, o tamanho, o `.blockmap` e o `latest.yml`. Sem isso o
  `electron-updater` rejeitaria a atualização.

## SignPath Foundation

O SignPath Foundation oferece assinatura OV gratuita para projetos de código
aberto. Ele assina **no CI**, não no computador local, e exige:

- repositório público com o código-fonte do aplicativo;
- build reproduzível em CI (GitHub Actions ou outro runner suportado);
- licença de código aberto aprovada e maintainer verificável;
- conta e organização aprovadas pelo SignPath;
- aprovação manual de cada pedido de assinatura.

### Passos depois da aprovação

1. Criar o projeto no painel do SignPath apontando para
   `https://github.com/DuckGuy594/JennyAI`.
2. Em **Artifact Configurations**, colar o conteúdo de
   `orbe-studio/.signpath/artifact-configuration.xml` e usar o slug
   `nsis-installer`.
3. Criar a signing policy `release-signing` com aprovação manual.
4. Instalar o GitHub App do SignPath no repositório.
5. Configurar no GitHub:
   - secret `SIGNPATH_API_TOKEN`;
   - variable `SIGNPATH_ORGANIZATION_ID`;
   - opcionalmente `SIGNPATH_PROJECT_SLUG` (padrão `orbe-studio`),
     `SIGNPATH_SIGNING_POLICY_SLUG` (padrão `release-signing`) e
     `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG` (padrão `nsis-installer`).
6. Em **Actions > orbe-studio-sign > Run workflow**, informar a tag da release
   (por exemplo `orbe-studio-v1.1.0`) e executar.
7. Aprovar o pedido no painel do SignPath quando ele aparecer. O job fica
   aguardando (`wait-for-completion: true`).
8. Baixar o artifact `orbe-studio-signed-<versão>`, conferir a assinatura e os
   hashes e publicar o instalador, o `.blockmap` e o `latest.yml` na release.

O workflow não publica a release sozinho: ele só produz os arquivos assinados.
A publicação continua manual para permitir conferir o resultado e anexar o ZIP
portátil e o JAR do addon.

## Verificação

```powershell
Get-AuthenticodeSignature "dist\installer\Orbe-Studio-Setup-1.1.0-win-x64.exe" |
  Format-List Status, StatusMessage, SignerCertificate
```

O status esperado é `Valid`. Em releases assinadas pelo SignPath Foundation, o
nome do publisher no certificado é **SignPath Foundation**.

## Certificado próprio (OV/EV)

Se houver um `.pfx`:

```powershell
$env:CSC_LINK = "C:\caminho\certificado.pfx"
$env:CSC_KEY_PASSWORD = "senha"
npm run signing:check
npm run build:installer
Get-AuthenticodeSignature "dist\installer\Orbe-Studio-Setup-1.1.0-win-x64.exe"
```

O `electron-builder` assina o executável do app e o instalador NSIS. Um
certificado autoassinado só testa o pipeline: não remove o aviso do SmartScreen.

## Nunca grave no repositório

Nunca grave a senha do certificado, o `.pfx` ou a chave da API no repositório.
Use variáveis de ambiente locais ou secrets do CI. O `.gitignore` cobre
`*.pfx`, `.env`, `secrets.json`, `config.json`, `data/` e `dist/`.
