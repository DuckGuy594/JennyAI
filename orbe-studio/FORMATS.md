# Formatos estáveis do Orbe Studio 1.x

Esta página é o contrato de compatibilidade dos arquivos locais. Na linha 1.x,
os formatos abaixo não são renomeados nem têm campos removidos. Uma mudança
incompatível exigiria uma versão maior (2.0) e uma migração explícita.

## `profiles.json` — formato 1

Fica em `%APPDATA%\Orbe Studio\data\profiles.json`.

```json
{
  "version": 1,
  "savedAt": 1760000000000,
  "settings": {},
  "profiles": {}
}
```

- A gravação é atômica: primeiro `profiles.json.tmp`, depois rename.
- Campos desconhecidos são preservados na leitura e regravados; a interface só
  altera os campos que conhece.
- Se o arquivo tiver `version` maior que 1, o aplicativo **não carrega, não
  renomeia e não regrava**. Ele para com uma mensagem pedindo para atualizar o
  Orbe Studio ou restaurar um backup. Isso evita rebaixar dados de uma versão
  futura.
- JSON inválido é copiado para `profiles.json.corrupt-<timestamp>` antes de o
  app começar com um estado vazio. O arquivo original não é apagado.
- O backup automático e o backup manual usam o mesmo formato.

## Backup — `orbe-backup` schema 1

```json
{
  "format": "orbe-backup",
  "schemaVersion": 1,
  "createdAt": "2026-12-05T00:00:00.000Z",
  "appVersion": "1.0.0",
  "profiles": { "version": 1, "settings": {}, "profiles": {} },
  "packs": []
}
```

- Chaves de API e `secrets.json` nunca entram no arquivo.
- A restauração valida o formato antes de tocar nos dados atuais e cria um
  backup de segurança.
- Um `schemaVersion` maior que 1, ou `profiles.version` maior que 1, é
  recusado com mensagem para atualizar o aplicativo.
- A restauração pode ser total ou por seção: perfis, histórico, configurações e
  pacotes.

## Pacotes `.orbe` — `orbe-pack` schemas 1 e 2

- O schema 1 continua aceito e é normalizado para o schema 2 na importação.
- O schema 2 é o formato atual: personas, prompts, content skills, presets,
  mídia e metadados.
- Um `schemaVersion` maior que 2 é recusado com mensagem para atualizar o
  aplicativo, em vez de importar um pacote pela metade.

## Envios da comunidade — `orbe-community-submission` schema 1

Ficam em `%APPDATA%\Orbe Studio\data\community\submissions\sub_<id>.json`.

```json
{
  "format": "orbe-community-submission",
  "schemaVersion": 1,
  "noticeVersion": 1,
  "id": "sub_<id>",
  "createdAt": 1760000000000,
  "notes": "Notas para a curadoria.",
  "declarations": {
    "ownership": true,
    "responsibility": true,
    "sfw": true
  },
  "pack": { "format": "orbe-pack", "schemaVersion": 2 }
}
```

- O pacote embutido passa pelo mesmo `validatePack` da biblioteca; campos
  desconhecidos são descartados.
- As três declarações precisam ser `true`. O envio também registra a versão do
  aviso de responsabilidade aceita.
- O arquivo é local e não é enviado automaticamente. Ele **não** faz parte do
  backup `orbe-backup` schema 1.
- Um `schemaVersion` maior que 1 é recusado com mensagem para atualizar o app.
- O `.orbe` oferecido para download é o pacote original, sem wrapper; o JSON de
  envio é o arquivo descrito acima.
- O aviso local de dados sensíveis não é gravado no arquivo nem altera o
  schema: ele é calculado em memória para a interface e para o
  `npm run community:check`. O envio continua válido mesmo com avisos.

## Outros JSON versionados

| Arquivo | Formato | Versão atual |
| --- | --- | --- |
| Pacote de suporte | `orbe-support` | 1 |
| Catálogo da biblioteca | `orbe-library` | 1 |
| Catálogo Orbe Tools | `orbe-tools` | 1 |
| Envio da comunidade | `orbe-community-submission` | 1 |

## Atualizações

- O instalador NSIS é a única instalação que recebe atualização automática.
- O electron-builder gera `latest.yml`, `app-update.yml` e o `.blockmap` do
  instalador. Esses arquivos precisam ser publicados junto do `.exe` na release.
- A pasta portátil e o modo standalone não se auto-atualizam; eles mostram o
  aviso e mantêm o link para o GitHub.
- A atualização baixa em segundo plano e só instala quando o usuário confirma
  "Reiniciar e instalar" (ou ao fechar o app, com `autoInstallOnAppQuit`).
- `%APPDATA%\Orbe Studio` fica fora da pasta de instalação e é preservado em
  atualizações e desinstalações.

## Como recuperar

1. Se o app recusar um arquivo de formato futuro, atualize o Orbe Studio para a
   versão mais recente.
2. Se precisar voltar atrás, restaure um backup em Configurações > Backup e
   restauração. Um backup de segurança é criado antes.
3. Se o `profiles.json` estiver inválido, procure o arquivo
   `profiles.json.corrupt-<timestamp>` na pasta de dados.
