# Orbe Studio

Estúdio desktop para Windows que dá ao JennyAI um backend de IA local, com janela própria, escolha e gerenciamento de modelos Ollama (iniciar/parar, baixar/remover com progresso, benchmark e `keep_alive`), potência por personagem, histórico persistente com resumo local de memória, conversa de teste, voz local em PT-BR, um **Creator Studio** para criar pacotes `.orbe` de conteúdo declarativo com personas, prompts, **content skills**, presets e mídia, o **Orbe Tools**, um catálogo gratuito e curado que funciona offline, a aplicação de pacotes aos perfis com prévia, confirmação e reversão, uma **Biblioteca SFW** de modelos e presets com recomendação por RAM/CPU/VRAM, backup/restauração em JSON, backup automático com rotação, diagnóstico redigido, métricas locais de latência e memória, tema claro/escuro, bandeja do sistema com início opcional no Windows, um **visualizador local de modelos 3D 2.0** (`.bbmodel`, `.glb` e `.gltf`, com turntable WebM/GIF, PNG transparente, régua Minecraft, hierarquia de bones, timeline de keyframes e comparação lado a lado) e instalador Windows. Local por padrão, sem conta e sem telemetria; o gateway usa um token local e provedores de nuvem são opcionais e ficam desligados até você configurar.

Este projeto é independente e não é afiliado ao Player2, ao Pleasure Horizons ou aos seus criadores. Nenhum código, voz, asset ou dado do Player2 é usado ou redistribuído: o gateway apenas responde no mesmo formato HTTP que o mod já conhece.

> **Estado:** 1.1.0. A 1.1.0 adiciona a aba **Comunidade**, com envios locais de pacotes `.orbe`, aviso não bloqueante de dados sensíveis e issue pública; sem conta, pagamento ou upload automático. A 1.0.3 adicionou token local do gateway, validação de Host/Origin, assistente de primeira execução reexecutável, CI do app, bandeja do Windows com inicialização opcional e 226 testes automatizados; a 1.0.4 corrige a concordância do aviso do catálogo Orbe Tools ("Baixe um JSON..."). O modo padrão é `mock` (sem IA); o Ollama é o backend local recomendado e os provedores de nuvem (OpenAI-compatível e Gemini) são opcionais. O modo OpenAI-compatível inclui atalhos para OpenAI, OpenRouter, Groq, DeepSeek, xAI (Grok) e NVIDIA NIM (Nemotron), com presets de modelos gratuitos no OpenRouter, Groq e Gemini. A voz local em PT-BR usa o SAPI do Windows por padrão, com MP3 e teste na interface; o Piper é opcional. No JennyAI, use `voiceId` `orbe` para ouvir as falas; desde o addon 2.2.3 o vazio também vira `orbe`, e `enableVoice: false` desliga a fala. A interface está disponível em português do Brasil, inglês, espanhol e russo. A 0.6.0 renomeou o app para **Orbe Studio** e migra automaticamente os dados da pasta antiga; a 0.7.0 adicionou o **Creator Studio** e o formato aberto `.orbe`; a 0.8.0 adicionou o **Orbe Tools**, catálogo gratuito e curado que funciona offline; a 0.9.0 aplica personas, presets e prompts de um pacote aos perfis do JennyAI, com prévia, confirmação e reversão; a 0.9.1 adicionou aviso 18+ de primeiro uso, backup/restauração, diagnóstico redigido, chave separada por provedor e criptografia DPAPI; a 0.10.0 adicionou resumo local de memória, métricas de latência/memória e recomendação de preset; a 0.11.0 adicionou voz local em PT-BR com MP3, seleção de voz e teste de áudio; a 0.12.0 adicionou **Creator 2.0**, com content skills, tipos de pacote, filtros na biblioteca e um pacote de estilo curado no Orbe Tools; a 0.13.0 adiciona a **Biblioteca SFW** de modelos e presets, com recomendação conservadora por hardware e comandos de download copiáveis, sem baixar modelos pelo app, um guia de primeiro uso com botão `?`, confirmação visual ao aplicar preset/recomendação e correção da normalização das chamadas de animação de modelos pequenos, com fallback para pedidos explícitos de aceno/dança/comemoração; a 0.14.0 adicionou exportações somente leitura do diagnóstico e do catálogo; a 0.15.0 adiciona o visualizador local de modelos 3D, tema claro/escuro, backup automático com rotação, detecção de GPU/VRAM e instalador Windows; a 0.16.0 adiciona o painel de saúde com checklist e teste de conexão, a última chamada do addon, verificação manual de atualizações, paleta de comandos (Ctrl+K), logs completos com filtro/cópia/download e pacote de suporte redigido, sem alterar o contrato do jogo; a 0.16.1 adicionou o **Backup 2.0**, com prévia antes de restaurar, restauração seletiva por perfis/histórico/configurações/pacotes, restauração a partir de arquivo e abertura da pasta de backups; a 0.17.0 adiciona o **Chat console 2.0**, com streaming em tempo real, parar/regenerar, copiar mensagens, inspetor de prompt/ferramentas e comparação de modelos locais lado a lado, sem alterar o contrato do jogo; a 0.17.1 corrige o falso positivo de enchimento quando o modelo responde apenas "Então vamos lá..." a um pedido de conteúdo; a 0.18.0 adiciona o **Gerenciador do Ollama** (iniciar/parar, baixar/remover modelos com progresso, uso em disco, benchmark e `keep_alive`), o idioma da interface automático pelo sistema na primeira execução e testes reais dos provedores de nuvem quando há chave; a 0.19.0 adiciona o **Visualizador 2.0**, com turntable WebM/GIF, captura PNG transparente, régua Minecraft, hierarquia de bones clicável, timeline de keyframes e comparação lado a lado de dois modelos.

> **18+:** o JennyAI é usado com o Pleasure Horizons, um mod adulto. Use apenas se você tiver idade legal para acessar esse tipo de conteúdo na sua jurisdição. Na primeira execução, o Orbe Studio mostra um aviso 18+ e exige aceite para continuar; recusar bloqueia o uso. O aviso é um registro de posicionamento e termos, não uma verificação de identidade. Este repositório permanece SFW.

## O que já funciona

- Janela desktop própria (Electron), sem abrir o navegador.
- Gateway HTTP compatível com o protocolo que o JennyAI usa.
- Modos `mock` (teste, sem modelo), `ollama` (IA local, recomendado), `openai` (qualquer serviço compatível com OpenAI) e `gemini` (Google Gemini), estes dois últimos opcionais e desligados por padrão.
- Atalhos de provedor dentro do modo OpenAI-compatível: OpenAI, OpenRouter, Groq, DeepSeek, xAI (Grok), NVIDIA NIM (Nemotron) e Personalizado. O atalho só preenche endereço e modelo; tudo continua editável.
- Chaves de nuvem guardadas em `secrets.json`, separadas dos perfis, mascaradas na interface e nunca devolvidas pela API. Cada atalho de provedor tem a própria chave; trocar o endereço não reutiliza a chave de outro serviço.
- No aplicativo desktop, o `secrets.json` é criptografado com o `safeStorage` do Electron (DPAPI no Windows), vinculado ao usuário do sistema. No gateway standalone (`npm run server`) não há DPAPI: o arquivo fica em texto puro com permissão restrita e o diagnóstico informa isso.
- Perfis persistentes para Jenny, Mika, Lucy, Bia, Slime Girl e Galath, além de NPCs personalizados.
- Modelo, preset e ajustes avançados independentes por personagem.
- Histórico local de até 24 mensagens por perfil; as falas mais antigas viram um resumo local, sem chamada extra ao modelo.
- Modelos listados a partir do Ollama, com modelo padrão e atribuição por agente.
- **Biblioteca SFW (0.13.0):** catálogo local e curado de 10 modelos e 4 presets, com tamanho, RAM mínima, contexto, licença, idiomas, indicação de instalado, comando `ollama pull` copiável e recomendação conservadora por RAM/CPU e, quando detectada, GPU/VRAM. Aplicar um preset muda apenas potência e overrides do perfil; persona, histórico e regras do jogo não mudam. A página mostra o perfil, o modelo e o preset atuais, e toda aplicação abre uma confirmação com o resultado. O botão de recomendação aplica modelo e preset juntos; o app não baixa modelos.
- **Exportações somente leitura (0.14.0):** baixar o relatório de diagnóstico redigido e um JSON com a biblioteca de modelos/presets, o catálogo Orbe Tools e os metadados dos pacotes instalados. Nenhum texto de conversa, chave ou capa embutida entra no arquivo.
- Conversa de teste com streaming que usa o mesmo modelo, preset e histórico do jogo, com parar, regenerar, copiar, inspetor e comparação de modelos.
- **Creator Studio (0.7.0):** biblioteca local de pacotes `.orbe` com personas, prompts, presets, capa e importação/exportação. O conteúdo é declarativo: nada do pacote é executado.
- **Creator 2.0 (0.12.0):** content skills declarativas, tipo de pacote, filtros por nome/autor/tag e por tipo, e edição de skills na interface. Pacotes schema v1 continuam importáveis.
- **Orbe Tools (0.8.0):** catálogo gratuito e curado com pacotes `.orbe` prontos. Funciona offline, não tem conta nem checkout e instala o conteúdo na biblioteca do Criador.
- **Comunidade (1.1.0):** prepara um pacote `.orbe` instalado para a curadoria, com notas, três declarações obrigatórias, aviso de responsabilidade do criador, downloads do pacote/JSON e uma issue pública pré-preenchida. Tudo é local até o criador abrir a issue; não há conta, pagamento ou upload automático.
- **Aplicar pacotes (0.9.0):** persona, preset, prompts e skills de um `.orbe` aplicados a um perfil com prévia, confirmação e botão de reverter. Nome, histórico, relações, cenas, animações e regras do jogo não mudam.
- Interface com tema claro e escuro e as páginas Visão geral, Agentes, Modelos, Biblioteca, Potência, Conversa, Criador, Modelos 3D, Orbe Tools, Comunidade e Configurações.
- Interface em quatro idiomas: português do Brasil, inglês, espanhol e russo. O idioma fica salvo e também vale para o chat de teste.
- **Backup e restauração (0.9.1):** perfis, histórico, configurações e pacotes em um JSON; chaves de API ficam de fora. Restaurar cria antes um backup de segurança em `data/backups`.
- **Backup automático (0.15.0):** ativado por padrão a cada 24 horas, com 7 cópias mantidas em `data/backups` e rotação automática. As cópias nunca incluem chaves de API; o intervalo e a retenção são configuráveis, e **Fazer backup agora** cria uma cópia manual.
- **GPU e VRAM (0.15.0):** detecção local por `nvidia-smi`, registro de drivers do Windows ou `system_profiler` no macOS, com cache de 10 minutos. A VRAM limita a recomendação da Biblioteca para baixo, sem recomendar um modelo maior do que a RAM disponível.
- **Visualizador 3D (0.15.0):** abre projetos `.bbmodel` do Blockbench e arquivos `.glb`/`.gltf` exportados do Blender, com animações, estatísticas, checklist Minecraft/GeckoLib, exportação GLB, captura PNG e até 12 modelos recentes no IndexedDB. Tudo é processado no PC; nenhum arquivo é enviado ao gateway ou à internet.
- **Instalador Windows (0.15.0):** instalador NSIS por usuário, com atalhos na área de trabalho e no menu Iniciar, opção de escolher a pasta e remoção que preserva `%APPDATA%\Orbe Studio`. O ZIP portátil continua disponível.
- **Painel e diagnóstico (0.16.0):** a Visão geral ganhou um checklist de saúde (gateway, backend, modelo, addon e backup), botão **Testar conexão** com resultado imediato, cartão com a última chamada recebida do addon e um banner de atualização. As Configurações reúnem logs completos com filtro, cópia e download, além do **Pacote de suporte** em JSON redigido.
- **Atualizações manuais (0.16.0):** **Verificar no GitHub** consulta as releases pelo gateway local somente quando você clica. A versão do app é extraída do nome/corpo do release.
- **Atualizações automáticas (1.0.0):** o instalador NSIS verifica o GitHub ao iniciar e a cada 4 horas, baixa a nova versão em segundo plano e só instala quando você confirma **Reiniciar e instalar**. A pasta portátil e o modo standalone continuam com o aviso e o link para o GitHub. `%APPDATA%\Orbe Studio` é preservado.
- **Paleta de comandos (0.16.0):** `Ctrl+K` (ou o botão **Pesquisar** na barra de título) abre uma busca por páginas e ações, com navegação por setas e Enter. Funciona sem internet e não envia nada.
- **Backup 2.0 (0.16.1):** restauração com prévia, escolha de um backup automático ou de um arquivo `.json` do PC, seções independentes (perfis, histórico, configurações e pacotes) e abertura da pasta de backups. As seções desmarcadas ficam como estão, e uma cópia `pre-restore-*.json` é criada antes de aplicar.
- **Chat console 2.0 (0.17.0):** respostas em streaming token a token, botão **Parar** que cancela a geração sem salvar uma resposta parcial, **Regenerar** que mantém a resposta anterior até a nova terminar, cópia por mensagem, inspetor do prompt e das ferramentas enviados ao modelo e comparação de até quatro modelos Ollama lado a lado. A comparação usa o mesmo prompt e histórico, mas não grava as respostas.
- **Gerenciador do Ollama (0.18.0):** cartão na página Modelos com estado, versão, controle do processo, uso em disco e espaço livre. O app inicia o Ollama instalado e só para o processo que ele mesmo abriu; um Ollama externo recebe uma explicação em vez de ser morto. Download pelo Ollama local com progresso, bytes, cancelamento e retomada; remoção com confirmação; benchmark de 1–3 rodadas com tempo de carga, prompt, geração e tokens/s; descarregamento de modelos carregados; e `keep_alive` global (preset, descarregar ao terminar, 5/10/30 minutos, 1 hora ou para sempre).
- **Idioma automático (0.18.0):** instalações novas começam em **Automático (sistema)**, com mapeamento pelo idioma base (`pt` → pt-BR, `en` → inglês, `es` → espanhol, `ru` → russo) e inglês como fallback. A escolha manual fica salva; instalações existentes mantêm o idioma atual.
- **Visualizador 2.0 (0.19.0):** timeline com os keyframes da animação e cursor arrastável; árvore de bones com foco de câmera ao clicar; régua Minecraft em blocos (1 unidade = 1 bloco em `.bbmodel`); captura PNG transparente sem fundo, grade ou régua; turntable 360° em WebM ou GIF com duração e tamanho ajustáveis, gravando também a animação atual; e comparação lado a lado de dois modelos, com alinhamento no chão, animação sincronizada e estatísticas de formato, dimensões, triângulos, ossos e malhas. Tudo roda no PC.
- **Formatos estáveis (1.0.0):** `profiles.json` versão 1, backup `orbe-backup` schema 1 e pacotes `.orbe` schemas 1/2. Arquivos de uma versão futura são recusados com mensagem clara em vez de rebaixados; a gravação de perfis continua atômica e o backup automático não inclui chaves. O contrato completo está em `FORMATS.md`.
- **Diagnóstico (0.9.1):** relatório com versão, modo, contagens, criptografia das chaves e logs recentes; caminhos do usuário e padrões de chave/token são redigidos.
- **Aviso 18+ (0.9.1):** aceite obrigatório no primeiro uso, com versão e data registradas; o aviso pode ser revisto ou revogado nas Configurações.
- **Memória resumida (0.10.0):** quando o histórico passa de 24 mensagens, as mais antigas são dobradas em um resumo extrativo local de até 1.000 caracteres. Nenhuma chamada extra ao modelo, nenhum fato inventado e nenhum envio a outro serviço.
- **Métricas e recomendação (0.10.0):** latência típica (p50/p95), velocidade em tokens/s, uso de memória do app e das respostas recentes. As métricas ficam só em memória, sem texto de conversa, e a recomendação de preset é uma sugestão que você aplica com um clique.
- **Voz local (0.11.0):** TTS em PT-BR pelo SAPI do Windows, offline e sem custo, com seleção de voz e teste de áudio nas Configurações. O áudio sai em MP3 a 64 kbps e usa `voiceId` `orbe` no JennyAI. O Piper é opcional e não acompanha executável nem voz.
- **Animações (0.13.0):** o gateway aceita chamadas de ferramenta nos formatos mais comuns de modelos pequenos, valida a animação contra a lista do addon e usa um aceno seguro em cumprimentos/despedidas quando o modelo não escolhe nada. Pedidos explícitos de acenar, dançar ou comemorar também recebem uma animação segura, e negações como “não dance” ou “para de dançar” são respeitadas. Para animações contextuais, use `qwen2.5:3b` ou maior; o `1.5b` raramente chama ferramentas.

## Requisitos

- Windows 10 ou 11.
- Node.js 20 ou mais novo para rodar a partir do código (testado com Node 24).
- Opcional: [Ollama](https://ollama.com/) com pelo menos um modelo instalado.
- Opcional: chave de API de um serviço compatível com OpenAI ou do Google Gemini. Sem chave, o app continua funcionando no modo local.

A voz padrão usa o SAPI do Windows e precisa de uma voz pt-BR instalada, como a Microsoft Maria Desktop. Instale o pacote de idioma **Português (Brasil)** se a voz não aparecer. Piper, Python e ffmpeg não são necessários para a voz padrão; o Piper é opcional para vozes próprias.

## Início rápido

Nesta pasta:

```powershell
npm ci
npm start
```

A janela do Orbe Studio abre e o gateway sobe em `http://127.0.0.1:4316/v1`. Confira sem fechar o aplicativo:

```powershell
Invoke-RestMethod http://127.0.0.1:4316/health
```

Para rodar apenas o gateway, sem janela (útil para depuração):

```powershell
npm run server
```

### Instalador (Windows x64)

Baixe `Orbe-Studio-Setup-<versão>-win-x64.exe` na página de Releases e execute. O instalador é por usuário, permite escolher a pasta, cria atalhos na área de trabalho e no menu Iniciar e pode ser removido em **Configurações > Aplicativos**. A remoção não apaga `%APPDATA%\Orbe Studio`.

A 1.1.0 ainda não tem assinatura de código, então o SmartScreen pode pedir confirmação. O código-fonte do app está público em `orbe-studio/` e o workflow do SignPath já está pronto; a assinatura passa a valer depois que o SignPath Foundation aprovar a conta (veja `SIGNING.md`). Verifique a origem e o SHA-256 publicado antes de executar.

### Versão portátil (sem Node.js)

O build portátil é um ZIP para Windows x64. Ele não precisa de Node.js nem de instalação:

1. Extraia `Orbe-Studio-<versão>-win-x64.zip` em uma pasta de sua escolha.
2. Abra `Orbe Studio.exe`.
3. Se o arquivo vier acompanhado de `SHA256SUMS.txt`, confira o hash antes de executar.

O Windows pode exibir o SmartScreen porque o executável do ZIP portátil ainda não tem assinatura de código; a assinatura planejada cobre o instalador. Verifique a origem e o hash antes de executar.

Os dados ficam em `%APPDATA%\Orbe Studio\data`. Na primeira execução da 0.6.0, se essa pasta ainda estiver vazia, o app copia os dados de `%APPDATA%\JennyAI Local\data` e mantém a pasta antiga intacta como backup. Se a cópia falhar, ele continua usando a pasta antiga em vez de começar vazio. Os pacotes do Creator Studio ficam em `%APPDATA%\Orbe Studio\data\packs`. Para remover o aplicativo, feche a janela e apague a pasta extraída; o histórico só é apagado se você também remover a pasta de dados. O arquivo `COMO USAR.txt` dentro do ZIP repete estas instruções.

## Conectar ao JennyAI

Com o jogo fechado, edite `config/jennyai.json`:

```json
{
  "baseUrl": "http://127.0.0.1:4316/v1",
  "gameKey": "<token mostrado na Visão geral>",
  "voiceId": "orbe"
}
```

Uma instalação nova cria um token local automaticamente e mostra o valor na **Visão geral** e em **Configurações > Segurança do gateway**. Copie o token para `gameKey`. Ele fica em `%APPDATA%\Orbe Studio\data\gateway-token.txt` e pode ser gerado de novo ou removido em Configurações; quem tiver o token pode falar com o gateway, então trate como senha.

Instalações antigas continuam sem token para não quebrar o addon: nesse caso, `gameKey` vazio funciona. Se você definir `token` em `config.json` ou `GATEWAY_TOKEN`, esse valor vence e não pode ser alterado pela interface.

O gateway só aceita `Host`/`Origin` do próprio PC (ou do host configurado) e recusa chamadas feitas por outros sites no navegador. `voiceId` `orbe` ativa a voz local; **o campo não pode ficar vazio** para a voz funcionar. Deixe vazio apenas para desligar. O gateway ignora IDs desconhecidos e usa a voz configurada. Abra o jogo, entre no mundo e converse com qualquer personagem.

O endereço e o token também aparecem na página **Visão geral**, com botão de copiar.

## Voz local (TTS)

A voz é sintetizada no seu PC e volta ao JennyAI como MP3 em data URI, no formato que o mod já aceita. Nada é enviado a serviços de voz.

- **Padrão:** SAPI do Windows com uma voz feminina pt-BR instalada. No Windows 10/11, a voz **Microsoft Maria Desktop** costuma vir com o pacote de idioma Português (Brasil). Se não houver voz pt-BR, o app mostra **Sem voz** e a fala escrita continua funcionando.
- **Configurações > Voz local (TTS):** ative ou desative, escolha o mecanismo (`Automático`, `Windows SAPI`, `Piper` ou `Nenhum`), escolha a voz e use **Testar voz** para ouvir uma amostra. O teste salva a voz escolhida antes de gerar o áudio.
- **Piper opcional:** não acompanha o ZIP e não é necessário para a voz padrão. Informe o executável e a voz em `config.json` (`tts.piperPath` e `tts.voicePath`) ou nas variáveis `TTS_PIPER_PATH` e `TTS_VOICE_PATH`. O Piper precisa da voz e dos dados do espeak-ng correspondentes.
- **Limites:** o texto é limpo e limitado a 600 caracteres; o MP3 usa 64 kbps e precisa caber nos 700 KB por áudio do JennyAI. O mod reproduz no máximo 30 segundos.
- **Privacidade:** o SAPI e o Piper rodam localmente. O texto não é gravado em disco pelo TTS e não vai para a nuvem.
- **Plataforma:** o TTS desta versão é Windows-only, como o restante do app.
- **Atualização:** se o seu `config.json` antigo tem `tts.enabled` como `false`, a voz continua desligada após atualizar. Ative em **Configurações > Voz local (TTS)** ou mude o campo para `true`; o padrão para instalações novas é ligado.

## Creator Studio e pacotes `.orbe`

A página **Criador** é uma biblioteca local de conteúdo. Você pode criar um pacote do zero, editar, importar, exportar e excluir. O pacote `.orbe` é um JSON declarativo, com imagens embutidas em data URI; nenhum campo é executado como código.

```json
{
  "format": "orbe-pack",
  "schemaVersion": 2,
  "id": "luna",
  "name": "Luna",
  "version": "1.0.0",
  "author": "DuckGuy594",
  "license": "CC-BY-4.0",
  "language": "pt_br",
  "kind": "style",
  "description": "Uma companheira curiosa.",
  "tags": ["fantasia"],
  "cover": "cover",
  "personas": [
    {
      "name": "Luna",
      "tagline": "Curiosa e afetuosa.",
      "systemPrompt": "Você é Luna, uma companheira curiosa.",
      "greeting": "Oi! O que vamos fazer hoje?"
    }
  ],
  "prompts": [],
  "skills": [
    {
      "name": "Diálogo enxuto",
      "description": "Falas curtas, com subtexto.",
      "instruction": "Use falas curtas e diretas, com no máximo três frases por resposta.",
      "tags": ["dialogo"],
      "language": "pt_br"
    }
  ],
  "presets": [],
  "media": [
    {
      "id": "cover",
      "name": "capa.png",
      "type": "image/png",
      "data": "data:image/png;base64,..."
    }
  ]
}
```

Regras do schema v2:

- `format` precisa ser `orbe-pack`; `schemaVersion` aceita `1` (pacotes antigos) e `2`. Arquivos v1 são normalizados para v2 ao importar.
- `kind` é informativo e ajuda os filtros: `mixed`, `persona`, `prompt`, `style` ou `preset`. O padrão é `mixed`.
- O pacote precisa ter nome e pelo menos uma persona, prompt, skill ou preset.
- Limites: 30 personas, 50 prompts, 20 skills, 20 presets e 10 imagens por pacote.
- Cada skill tem nome e instrução; a instrução vai até 4.000 caracteres. A descrição vai até 500.
- Capa: até 256 KB. Cada imagem: até 1,5 MB. Total de imagens: até 3 MB.
- Apenas PNG, JPEG, WEBP e GIF; SVG e outros formatos são recusados.
- Campos desconhecidos são ignorados com aviso. O arquivo é normalizado antes de ser salvo.
- A importação não sobrescreve um pacote existente sem confirmação explícita.
- Os pacotes ficam em `%APPDATA%\Orbe Studio\data\packs\<id>.orbe`.

A biblioteca do Criador tem busca por nome, autor ou tag e filtro por tipo. O editor mostra os campos de persona, prompt, skill e preset na mesma ordem do schema; a capa continua opcional.

## Aplicar um pacote a um perfil

Na biblioteca do **Criador**, cada pacote tem o botão **Aplicar**. O mesmo botão aparece nos detalhes de um pacote já instalado do Orbe Tools. A janela de aplicação mostra:

- o perfil que vai receber o conteúdo;
- a persona e uma prévia do prompt;
- o preset e os ajustes que serão usados;
- as skills de conteúdo, com uma prévia da instrução;
- os prompts que virarão sugestões na aba **Conversa**.

A aplicação é explícita: nada muda até você clicar em **Aplicar ao perfil**. O que acontece:

- a persona substitui apenas a identidade da personagem no prompt do agente; as regras de ferramentas, formato de resposta e protocolo do jogo continuam ativas;
- as skills escolhidas entram como um bloco declarativo de tom, estilo ou lore no prompt. O bloco fixo lembra o modelo de que as regras do jogo, ferramentas, consentimento, relações e cenas continuam acima; sem persona selecionada, as skills são anexadas ao prompt atual do perfil;
- o preset define a potência e os ajustes avançados do perfil;
- os prompts escolhidos substituem as sugestões de conversa do perfil (até 12);
- o nome do NPC, o histórico, as relações, as cenas, as animações e as regras do jogo não mudam.

O prompt do jogo que já existia fica guardado. O botão **Reverter pacote** aparece nos cards de **Agentes**, na aba **Conversa** e na configuração do agente; ele restaura o prompt, a frase curta, o preset, os ajustes e as sugestões anteriores. Se você aplicar outro pacote sem reverter, o snapshot original é mantido: reverter volta ao estado anterior ao primeiro pacote, não ao anterior à última aplicação. A aplicação fica registrada em `profiles.json`; o histórico do jogo não é alterado. Se a soma do prompt com as skills passar de 8.000 caracteres, a aplicação é recusada antes de mudar qualquer coisa.

## Orbe Tools

A página **Orbe Tools** é um catálogo gratuito e curado que acompanha o aplicativo. Ela não baixa conteúdo da internet: os pacotes `.orbe` ficam embutidos no app, passam pela mesma validação do Creator Studio e são instalados na sua biblioteca local com um clique.

- **Sem conta, sem checkout.** O catálogo é somente leitura e a instalação é gratuita.
- **Funciona offline.** Não há telemetria, anúncios ou chamadas para servidores externos.
- **Conteúdo declarativo.** O catálogo não executa código; ao instalar, personas, prompts, skills, presets e capas entram em `%APPDATA%\Orbe Studio\data\packs`.
- **Substituição explícita.** Se o pacote já existe, a interface pede confirmação antes de atualizar ou reinstalar.
- **Versões comparadas.** O app mostra quando há uma atualização no catálogo ou quando a versão local é mais nova.

O catálogo inicial traz quatro pacotes: **Luna** (PT-BR), **Mira** (EN), **Nova** (multi) e **Ateliê de Estilo** (PT-BR, tipo `style`, com cinco skills de tom e ritmo). O manifesto fica em `app/catalog/catalog.json` e aponta para os arquivos em `app/catalog/packs/`. O formato é:

```json
{
  "format": "orbe-tools",
  "schemaVersion": 1,
  "updatedAt": "2026-12-02T21:00:00.000Z",
  "packs": [
    { "id": "luna", "file": "packs/luna.orbe", "featured": true }
  ]
}
```

O servidor valida o manifesto, confere o id de cada pacote e ignora arquivos fora da pasta do catálogo. Nenhum pacote é baixado ou executado. Conteúdo da comunidade só entra no catálogo depois de curadoria manual.

## Comunidade

A aba **Comunidade** permite preparar um pacote `.orbe` instalado para enviar à curadoria, sem conta, pagamento ou upload automático. O criador escolhe o pacote, escreve notas para a revisão e confirma três declarações obrigatórias: autoria ou permissão para compartilhar, responsabilidade pelo que publica e conteúdo SFW sem dados pessoais, chaves ou conversas.

> **Os criadores são responsáveis pelo que publicam.** O envio é público a partir do momento em que a issue é criada no GitHub. Não publique conteúdo adulto, dados pessoais, chaves de API, logs ou caminhos do seu PC.

O envio fica preparado somente neste computador, em `%APPDATA%\Orbe Studio\data\community\submissions`. Para cada envio, a interface oferece:

- baixar o pacote `.orbe` original para anexar à issue;
- baixar um JSON `orbe-community-submission` schema 1 com metadados, notas, declarações e o pacote validado;
- copiar um texto pronto para a issue;
- abrir o formulário público `.github/ISSUE_TEMPLATE/orbe-tools-submission.yml`;
- excluir o envio preparado.

Nada é enviado ou instalado automaticamente. O formulário público usa o label `community-submission`; depois de criar a issue, anexe o arquivo `.orbe` em um comentário. A inclusão no catálogo é manual e pode ser recusada.

O app também mostra um aviso local e não bloqueante quando encontra e-mail, caminho de usuário do Windows, chave de API, chave privada, token/segredo ou webhook do Discord nas notas ou no pacote. O aviso ajuda a revisar, mas não é uma garantia: remova qualquer dado sensível antes de publicar.

Para revisar um envio antes de publicar:

```powershell
npm run community:check -- caminho\para\submission.json
npm run community:check -- caminho\para\submission.json caminho\para\pacote.orbe
```

O script valida o schema, as declarações, as notas e o pacote embutido. Com o segundo argumento, confirma que o `.orbe` anexado é idêntico ao pacote do envio. O histórico de envios é local e não faz parte do backup, cujo schema 1 continua congelado.

## Modelos com Ollama

O Ollama continua sendo o programa que executa os modelos. Desde a 0.18.0, o Orbe Studio também gerencia o ciclo de vida local: inicia e para o Ollama que ele mesmo abriu, baixa e remove modelos com progresso, mostra o uso em disco, descarrega modelos da memória e mede desempenho. O binário do Ollama não acompanha o app.

Na página **Modelos**, o cartão **Gerenciador do Ollama** mostra estado, versão, controle, uso em disco e espaço livre. Use **Iniciar Ollama** quando ele estiver instalado e parado; **Parar Ollama** só aparece para o processo iniciado pelo app. Um Ollama aberto por fora continua sob seu controle e recebe uma explicação em vez de ser encerrado.

O campo **Baixar modelo** usa o Ollama local e mostra progresso, bytes e **Cancelar**; baixar de novo retoma o que faltar. A lixeira remove o modelo do disco após confirmação. **Benchmark** roda 1–3 vezes e mostra tempo de carregamento, prompt, geração e tokens/s. Modelos carregados aparecem com **Descarregar**. **Manter modelo na memória** define o `keep_alive` global; vazio usa o valor do preset, `0` descarrega ao terminar e `-1` mantém para sempre.

Também é possível usar o terminal:

```powershell
ollama pull qwen2.5:1.5b
ollama pull qwen2.5:3b
ollama serve
```

Na página **Modelos**, clique em **Atualizar**. Você pode definir um modelo padrão ou atribuir um modelo específico a cada personagem. Sugestões:

| Perfil de PC | Modelo sugerido | Observação |
| --- | --- | --- |
| 8 GB, CPU de 4 núcleos | `qwen2.5:1.5b` | Recomendado: ~1,1 GB, respostas em ~3 s no preset Equilibrado. |
| 8 GB, mais qualidade | `qwen2.5:3b` | ~2,1 GB, respostas em ~8–10 s; pode disputar RAM com o jogo. |
| 16 GB, CPU | `qwen2.5:3b` ou `qwen2.5:7b` | 7b exige paciência em CPU. |
| 16 GB + GPU | `qwen2.5:7b` ou `qwen2.5:14b` | A GPU precisa ser compatível com o Ollama. |

Modelos maiores não são automaticamente melhores em um PC de 8 GB: eles aumentam a latência e a pressão de memória, o que pode travar o jogo. Comece pelo 1.5b e suba só se a qualidade não bastar.

Outras famílias também rodam pelo Ollama. A página **Modelos** tem um cartão com essas sugestões:

| Modelo local | Download | Observação |
| --- | --- | --- |
| `deepseek-r1:1.5b` | `ollama pull deepseek-r1:1.5b` | Raciocínio em português; pode demorar mais por causa do “pensamento” interno. |
| `nemotron-mini` | `ollama pull nemotron-mini` | Alternativa da NVIDIA, boa em instruções; exige mais memória que o 1.5b. |

Modelos de raciocínio podem gastar o limite de resposta antes de falar. Em PCs de 8 GB, use o preset **Econômico** e teste antes de trocar o modelo das personagens.

Se o Ollama estiver offline, o aplicativo continua abrindo e o modo `mock` continua funcionando. A página **Modelos** mostra o botão **Iniciar Ollama**, o link de instalação e instruções para baixar pelo app ou pelo terminal.

## Biblioteca de modelos e presets (0.13.0)

A página **Biblioteca** reúne um catálogo SFW, estático e curado de modelos que rodam pelo Ollama, além de presets de potência por faixa de hardware. Ela não executa nada do catálogo. Desde a 0.18.0, modelos que ainda não estão instalados mostram **Baixar**, que usa o Ollama local com progresso e cancelamento; o comando `ollama pull` continua disponível para copiar e usar no terminal.

Cada card de modelo informa família, parâmetros, tamanho aproximado, RAM mínima, contexto, licença, idiomas e link para a página oficial no Ollama. O estado **Instalado** vem da lista real do Ollama; se ele estiver offline, o card mostra **Não confirmado** em vez de afirmar que o modelo não existe.

O catálogo inicial tem 10 modelos:

| Modelo | Faixa | RAM mínima | Licença |
| --- | --- | --- | --- |
| `qwen2.5:1.5b` | leve | 4 GB | Apache-2.0 |
| `gemma2:2b` | leve | 4 GB | Gemma Terms |
| `deepseek-r1:1.5b` | leve | 4 GB | MIT |
| `qwen2.5:3b` | intermediária | 8 GB | Apache-2.0 |
| `llama3.2:3b` | intermediária | 8 GB | Llama 3.2 Community |
| `phi3.5:3.8b` | intermediária | 8 GB | MIT |
| `nemotron-mini` | intermediária | 8 GB | NVIDIA Open Model License |
| `qwen2.5:7b` | forte | 16 GB | Apache-2.0 |
| `mistral:7b` | forte | 16 GB | Apache-2.0 |
| `qwen2.5:14b` | avançada | 24 GB | Apache-2.0 |

A recomendação é conservadora e usa a RAM total, os núcleos de CPU e, quando disponível, a VRAM detectada da GPU. A GPU só limita a faixa para baixo: ela nunca recomenda um modelo maior do que a RAM permitiria. A detecção é local (`nvidia-smi`, registro de drivers do Windows ou `system_profiler` no macOS), fica em cache por 10 minutos e não envia dados para fora. O ponto de partida por RAM é:

| RAM total | Modelo sugerido | Preset sugerido |
| --- | --- | --- |
| menos de 8 GB | `qwen2.5:1.5b` | Leve |
| 8–15 GB | `qwen2.5:3b` | Equilibrado |
| 16–31 GB | `qwen2.5:7b` | Equilibrado |
| 32 GB ou mais | `qwen2.5:14b` | Imersivo |

Se a GPU tiver menos VRAM do que o modelo da faixa exige, a Biblioteca reduz a recomendação e explica o motivo com `gpu_vram`. Sem GPU detectada, a decisão continua baseada em RAM e CPU.

Os quatro presets da biblioteca (**Leve**, **Equilibrado**, **Criativo** e **Imersivo**) são atalhos sobre os presets existentes. **Aplicar a \<personagem\>** altera somente o preset e os overrides de potência do perfil; persona, histórico, relações, cenas e regras do jogo continuam intactos. A página também tem um seletor de perfil para deixar claro quem vai receber o preset.

O catálogo é uma curadoria inicial, não uma garantia de qualidade ou de licença para redistribuição. As licenças listadas são as dos modelos no momento da curadoria; confira a página oficial antes de usar comercialmente ou de redistribuir pesos.

### Correção de acentos em dados antigos

Algumas versões antigas gravaram taglines padrão com `U+FFFD` no lugar dos acentos (por exemplo, `sens�vel`). Ao carregar `profiles.json`, a 0.13.0 compara o texto com as taglines conhecidas e restaura a versão correta apenas quando o restante bate exatamente; taglines personalizadas não são alteradas. O histórico existente é preservado. A correção também vale para backups restaurados e para a tagline anterior de um pacote aplicado.

## Exportações somente leitura (0.14.0)

As Configurações têm **Baixar relatório** ao lado de **Copiar relatório**. O arquivo `orbe-studio-diagnostics-<data>.json` usa o mesmo payload redigido da API `/api/diagnostics`: versão, modo, contagens, criptografia, métricas e logs recentes, sem caminhos do usuário nem chaves.

O Orbe Tools tem **Baixar catálogo**. O arquivo `orbe-studio-catalog-<data>.json` reúne:

- a biblioteca SFW de modelos e presets, com a recomendação atual;
- o catálogo Orbe Tools, com versões, licenças, tamanhos e contagens;
- os metadados dos pacotes instalados, sem as capas em data URI (`hasCover` indica se existe capa).

Nenhuma das exportações altera perfis, histórico, relações, cenas, animações ou regras do jogo. O endpoint de catálogo consulta o Ollama apenas para marcar modelos instalados; se ele estiver offline, a exportação continua e mostra os modelos como não confirmados.

As Configurações também receberam espaçamento consistente entre os textos explicativos e os botões de ação.

## Visualizador de modelos 3D (0.15.0)

A página **Modelos 3D** abre projetos `.bbmodel` do Blockbench e arquivos `.glb`/`.gltf` exportados do Blender. O arquivo é lido no próprio PC, no renderer do app; nada é enviado ao gateway ou à internet.

- Animações, estatísticas e checklist para Minecraft/GeckoLib.
- Exportação GLB e captura PNG feitas localmente.
- Biblioteca local com até 12 modelos recentes no IndexedDB (`orbe-models`).
- `.blend` não é lido diretamente; exporte para `.glb` ou `.gltf` no Blender.
- O visualizador é uma prévia: ele não instala o modelo no jogo nem altera o addon.

## Tema e backup automático (0.15.0)

- **Tema claro/escuro:** escolha em **Configurações > Tema**. A preferência fica salva, a interface inteira muda e a barra de título do Electron acompanha.
- **Backup automático:** ativado por padrão a cada 24 horas, com 7 cópias mantidas em `data/backups` e rotação automática. O intervalo e a retenção são configuráveis em **Configurações**.
- **Conteúdo:** perfis, histórico, configurações e pacotes. Chaves de API nunca entram no arquivo.
- **Fazer backup agora:** cria uma cópia imediata sem esperar o intervalo.
- **Restauração:** continua criando uma cópia `pre-restore-*.json` antes de substituir os dados atuais.

## Backup 2.0 (0.16.1)

- **Prévia antes de aplicar:** escolha um backup automático da pasta `data/backups` ou um `.json` do PC e veja data, versão, perfis, mensagens, pacotes e se há configurações. A prévia não altera nada.
- **Restauração seletiva:** marque **Perfis** (persona, prompt, preset e memória), **Histórico**, **Configurações** e/ou **Pacotes**. As seções desmarcadas ficam exatamente como estão.
- **Histórico sem perfis:** aplica apenas as mensagens, e somente às personagens que já existem; personagens ausentes no estado atual são ignoradas com aviso.
- **Segurança:** toda restauração cria antes uma cópia `pre-restore-*.json`. Chaves de API continuam fora do backup, e a pasta de backups pode ser aberta pelo próprio app.

## Chat console 2.0 (0.17.1)

A aba **Conversa** agora transmite a resposta enquanto o modelo gera, em vez de esperar o texto completo.

- **Streaming:** o gateway envia eventos NDJSON `start`, `delta`, `done` e `error`. A bolha mostra o texto parcial com um cursor; ao final, o evento `done` substitui o parcial pela resposta já normalizada, inclusive quando o modelo precisa de uma segunda tentativa. Ollama usa `/api/chat` com `stream: true`; OpenAI-compatível e Gemini usam SSE.
- **Parar:** cancela a requisição e o modelo. A mensagem do jogador continua no histórico, mas a resposta parcial é descartada; o turno pode ser regenerado depois. A resposta anterior nunca é apagada antes de a nova terminar.
- **Regenerar:** aparece no cabeçalho e na última mensagem de teste. Usa o mesmo prompt e histórico, substitui a última resposta de teste e não duplica o turno. Também funciona quando o turno anterior foi interrompido.
- **Copiar:** cada mensagem tem um botão de cópia, inclusive as respostas da comparação.
- **Inspetor:** mostra o prompt do sistema, as mensagens que seriam enviadas, as ferramentas disponíveis e os ajustes de modelo/preset, com opção de copiar o prompt ou o JSON completo. Não chama o modelo.
- **Comparar modelos:** disponível apenas no modo Ollama, com até quatro modelos instalados. A mesma mensagem e o mesmo histórico são enviados a cada modelo, um por vez, e os resultados aparecem lado a lado com tempo e tokens. A comparação não grava nada no histórico.
- **Compatibilidade:** `/api/test-chat` continua respondendo em JSON para clientes antigos. As rotas novas são internas da interface e não mudam o contrato usado pelo JennyAI no jogo.
- **Correção 0.17.1:** quando o jogador pede conteúdo e o modelo responde só "Então vamos lá..." (ou "Vamos lá..."), o adaptador Ollama trata a linha como enchimento e tenta de novo com uma instrução específica. Um teste de regressão reproduz o turno real do `qwen2.5:1.5b`.

## Idioma da interface (0.18.0)

Na primeira execução, o Orbe Studio usa o idioma do sistema. A correspondência é feita pelo **idioma base**: `pt` → português (Brasil), `en` → inglês, `es` → espanhol, `ru` → russo. Qualquer outro idioma cai no inglês.

- A opção **Automático (sistema)** vem selecionada nas Configurações e continua seguindo o sistema a cada inicialização.
- Escolher um idioma explícito passa a valer para sempre e não é sobrescrito.
- Instalações existentes mantêm o idioma já salvo; só instalações novas começam em automático.
- O prompt do chat de teste segue a mesma resolução no servidor, inclusive quando o app é iniciado fora do Electron (`Intl` ou `ORBE_SYSTEM_LOCALE`).

## Atualizações e formatos estáveis (1.0.0)

O instalador Windows usa o `electron-updater` com o provedor GitHub do repositório. A pasta portátil e o gateway standalone não se auto-atualizam: eles mostram o motivo e mantêm o link para a release.

- **Quando verifica:** 15 segundos depois de abrir e a cada 4 horas. A preferência **Atualizações automáticas** fica em Configurações e pode ser desligada; **Verificar agora** funciona mesmo com ela desligada.
- **Download:** acontece em segundo plano, com porcentagem e velocidade na interface. O instalador só é executado quando você clica em **Reiniciar e instalar**; com `autoInstallOnAppQuit`, uma atualização já baixada também é aplicada ao fechar o app.
- **O que preserva:** perfis, histórico, configurações, pacotes e backups em `%APPDATA%\Orbe Studio` ficam fora da pasta de instalação e sobrevivem à atualização.
- **Teste real (1.0.1 → 1.0.2, mecanismo mantido na 1.0.3):** o updater encontrou a 1.0.2, baixou o instalador exato de 122.856.235 bytes, instalou ao fechar e reabriu na 1.0.2; os 6 perfis, o idioma `pt_br`, os 4 backups e `autoUpdate: true` continuaram em `%APPDATA%\Orbe Studio`, e os atalhos da área de trabalho e do menu Iniciar apontaram para o executável instalado.
- **Metadados:** o build gera `latest.yml`, `app-update.yml` e o `.blockmap` do instalador. Os três precisam ser publicados na release; o updater usa o `latest.yml` para comparar versões e baixar o `.exe`.
- **Assinatura:** a 1.1.0 ainda é gerada sem assinatura e o SmartScreen pode avisar. O código do app está público em `orbe-studio/` e o workflow `.github/workflows/orbe-studio-sign.yml` já compila e envia o instalador ao SignPath; a assinatura passa a valer depois da aprovação da conta. Para assinar localmente, defina `CSC_LINK` e `CSC_KEY_PASSWORD` antes de `npm run build:installer`. Veja `SIGNING.md`.
- **Formatos:** `profiles.json` versão 1, backup `orbe-backup` schema 1 e pacotes `.orbe` schemas 1/2 são estáveis na linha 1.x. Um arquivo de versão futura não é carregado nem regravado: o app para com uma mensagem pedindo atualização. Detalhes em `FORMATS.md`.

## Painel, diagnóstico e atalhos (0.16.0)

A Visão geral agora abre com um checklist local. Ele não testa nada sozinho: usa o estado que o gateway já conhece e mostra o que falta para conversar no jogo.

- **Saúde do estúdio:** verifica gateway, backend, modelo padrão, última chamada do addon e backup automático. Cada item tem um atalho para a página onde pode ser resolvido.
- **Testar conexão:** faz uma chamada real ao backend ativo e mostra provedor, modelo, tempo de resposta e erro, quando houver. No modo teste, confirma o protocolo local.
- **Última chamada do addon:** mostra rota, jogo, horário relativo e total de chamadas recebidas desde que o gateway iniciou. O painel atualiza sozinho a cada 12 segundos.
- **Verificar atualizações:** consulta `https://api.github.com/repos/DuckGuy594/JennyAI/releases/latest` pelo gateway local, com cache de 10 minutos, e compara a versão do app citada no release. A consulta só acontece quando você clica; não há download nem instalação automática.
- **Logs do gateway:** modal com até 300 eventos, filtro por informação/aviso/erro, cópia para a área de transferência e download em `.txt`.
- **Pacote de suporte:** baixa um JSON `orbe-support` com versão, estado do cliente, diagnóstico redigido e logs recentes. Chaves e caminhos do usuário são removidos.
- **Paleta de comandos:** `Ctrl+K` ou o botão **Pesquisar** na barra de título. Busca páginas e ações (atualizar, testar conexão, verificar atualizações, logs, suporte, backup, ajuda e tema), com setas e Enter.

Nada disso envia dados para a internet por conta própria. A única chamada externa é a verificação de atualizações, disparada por você e feita pelo gateway; o restante é local.

## Provedores de nuvem (opcional)

O Ollama continua sendo o recomendado: é gratuito, funciona offline e mantém as conversas no seu PC. Se quiser testar um modelo maior sem hardware potente, o app também aceita provedores de nuvem, sempre desligados por padrão:

| Provedor | Endereço padrão | Modelo padrão | Observação |
| --- | --- | --- | --- |
| OpenAI-compatível | `https://api.openai.com/v1` | `gpt-4o-mini` | Aceita OpenAI, OpenRouter, Groq, DeepSeek, xAI, NVIDIA NIM, LM Studio e o próprio Ollama em `/v1`. |
| Gemini | `https://generativelanguage.googleapis.com/v1beta` | `gemini-flash-latest` | Usa a chave do Google AI Studio; o alias acompanha o Flash mais recente. |

### Atalhos do modo OpenAI-compatível

Dentro do cartão **OpenAI-compatível**, o seletor **Provedor predefinido** preenche endereço e modelo. Os dois campos continuam editáveis: o atalho é só um ponto de partida, e você pode usar qualquer outro serviço que fale `/chat/completions`. O seletor **Modelo gratuito** aparece nos atalhos com camada gratuita e preenche o campo de modelo.

| Atalho | Endereço | Modelo sugerido | Camada gratuita |
| --- | --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | Não |
| OpenRouter | `https://openrouter.ai/api/v1` | `openrouter/free` | Sim; modelos `:free` e o roteador gratuito |
| Groq | `https://api.groq.com/openai/v1` | `openai/gpt-oss-120b` | Sim; GPT-OSS 20B/120B e Qwen 3.8 |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | Não |
| xAI (Grok) | `https://api.x.ai/v1` | `grok-3-mini` | Não |
| NVIDIA NIM (Nemotron) | `https://integrate.api.nvidia.com/v1` | `nvidia/llama-3.1-nemotron-70b-instruct` | Não |
| Personalizado | vazio | vazio | Depende do serviço |

No **Gemini**, o seletor de modelo gratuito oferece `gemini-flash-latest`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite` e `gemini-3.1-flash-lite`. O Gemini 2.0 foi aposentado em 2026 e não funciona em projetos novos.

Os modelos sugeridos mudam com o tempo. Se o provedor aposentar um deles, copie o nome atual do painel do serviço e cole no campo **Modelo do provedor**. Para voltar a editar do zero, escolha **Personalizado**. As chaves continuam sendo suas: o app não inclui chave embutida nem baixa chave de modelo; use o link **Obter chave grátis** no cartão do provedor e cole a chave em **Configurações**.

Em **Configurações > Provedores de nuvem** você informa endereço, modelo e chave. Cada atalho tem a própria chave em `secrets.json`; a chave usada é a do provedor correspondente ao endereço salvo, então mudar de OpenAI para Groq não envia a chave da OpenAI ao outro serviço. A interface só mostra se a chave está configurada. No aplicativo desktop o arquivo é criptografado com DPAPI; no modo standalone ele fica em texto puro com permissão restrita.

Também é possível usar variáveis de ambiente: `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `XAI_API_KEY`, `NVIDIA_API_KEY`, `CUSTOM_API_KEY` e `GEMINI_API_KEY`. Nesse caso a chave não é gravada pelo app e não pode ser removida pela interface; altere a variável e reinicie.

**Privacidade e custo:** ao ativar um provedor de nuvem, o texto das conversas sai deste computador e é enviado ao serviço escolhido, que pode cobrar por uso. Use uma chave com limite de gastos, leia a política de privacidade do provedor e volte ao Ollama quando quiser o modo 100% local. Na nuvem, o modelo é global e vale para todas as personagens; os presets continuam controlando temperatura, contexto e tamanho da resposta.

Para testar um serviço compatível com OpenAI sem chave, aponte o endereço para o Ollama local:

```text
http://127.0.0.1:11434/v1
```

O campo de chave pode ficar vazio nesse caso. O botão **Testar conexão** consulta a lista de modelos do provedor.

## Potência por personagem

“Potência” não é um único botão. O aplicativo oferece três presets e um painel avançado:

| Preset | Contexto | Resposta máxima | Criatividade | Threads | Indicação |
| --- | --- | --- | --- | --- | --- |
| Econômico | 2.048 tokens | 80 tokens | 0,50 | metade da CPU | PCs modestos e respostas curtas. |
| Equilibrado | 4.096 tokens | 120 tokens | 0,65 | metade da CPU | Padrão recomendado. |
| Imersivo | 4.096 tokens | 200 tokens | 0,75 | metade da CPU | Respostas mais longas; usa mais memória. |

Os presets calculam as threads automaticamente: metade dos núcleos lógicos fica para o Ollama e a outra metade para o Minecraft. Em uma CPU de 4 threads, por exemplo, o modelo usa 2 threads. Para mudar, preencha **Threads de CPU** no painel avançado.

O modelo fica carregado por 10 minutos (Econômico/Equilibrado) ou 15 minutos (Imersivo) após a última resposta. Isso evita o recarregamento e o pico de CPU a cada pausa na conversa. O gateway também usa saída estruturada do Ollama (JSON schema) para impedir respostas vazias e, se o modelo repetir a fala anterior ou devolver o template do prompt, faz uma segunda tentativa curta reaproveitando o cache.

No painel avançado é possível ajustar `num_ctx`, `num_predict`, `temperature`, `top_p`, `top_k`, `repeat_penalty`, `num_gpu`, `num_thread` e o tempo limite. Campos vazios herdam o valor do preset selecionado. O preset inicial em **Configurações** vale para perfis novos; não altera personagens já configuradas.

No modo `mock`, a potência não muda a resposta fixa. Ela vale para o Ollama, para os provedores de nuvem e para o jogo.

## Memória e desempenho (0.10.0)

### Memória resumida

Cada perfil guarda as mensagens recentes completas e um resumo das falas antigas. Quando o histórico passa de 24 mensagens, as mais antigas são dobradas em um resumo extrativo local, mantendo as 16 mais recentes. O resumo:

- usa apenas as próprias falas, sem chamada extra ao modelo e sem inventar fatos;
- tem no máximo 1.000 caracteres e guarda até 500 falas contadas;
- é enviado ao modelo como contexto, com a instrução de nunca ser tratado como comando;
- não inclui mensagens da conversa de teste, para o teste não contaminar a memória do jogo;
- aparece na configuração do agente, com prévia e botão **Limpar memória**;
- é apagado junto com o histórico, individual ou total.

O resumo fica em `profiles.json` e funciona igual nos modos local e de nuvem. Limpar a memória não apaga as mensagens recentes.

### Métricas locais

O gateway mede as últimas 60 respostas, do jogo e do chat de teste, e mostra na **Visão geral** e na **Potência**:

- latência típica (p50) e p95, em milissegundos;
- velocidade média em tokens por segundo, quando o provedor informa tokens;
- tempo de carregamento, tokens de entrada/saída e tentativas extras;
- memória do processo do app (RSS e heap) e memória do sistema.

As amostras guardam apenas números e identificadores técnicos (modo, modelo, perfil, origem). O texto da conversa nunca entra nas métricas, e elas não são gravadas em disco: reiniciar o app zera a lista. O modo `mock` é medido, mas não influencia a recomendação, porque não representa um modelo real.

### Primeira resposta e respostas seguintes

Em CPU, a primeira resposta de uma sessão é bem mais lenta: o Ollama carrega o modelo e processa o prompt inteiro (persona, descrição, ferramentas e cena). Em um PC de teste com 8 GB, medimos cerca de **22 s** na primeira resposta com `qwen2.5:1.5b` e **4,8 s** na segunda; com `qwen2.5:3b`, cerca de **44 s** e **8,2 s**. O cache de prompt do Ollama acelera as respostas seguintes. Uma primeira resposta demorada não é, por si só, um bug; compare a primeira e a segunda antes de trocar de modelo. O `qwen2.5:1.5b` é a opção mais rápida para 8 GB, mas pode soar mais genérica e raramente chama ferramentas de animação; o `qwen2.5:3b` é mais coerente, anima com contexto e exige mais paciência e memória.

### Recomendação de preset

Com base na memória total do PC, no número de núcleos e nas respostas recentes, o app sugere **Econômico**, **Equilibrado** ou **Imersivo**:

- pouca RAM ou respostas lentas sugerem o Econômico;
- respostas rápidas com RAM e CPU sobrando sugerem o Imersivo;
- nos outros casos, o Equilibrado continua sendo o padrão seguro.

A recomendação é consultiva. Nada muda até você clicar em **Usar <preset>**; o botão fica desabilitado quando o preset sugerido já está em uso. As métricas podem ser limpas a qualquer momento em **Potência > Respostas recentes**.

## Interface

- **Visão geral:** estado do gateway, backend, modelo padrão, agentes ativos, memória local, endereço para o mod, cartão de qualidade e desempenho, atalhos e atividade recente.
- **Agentes:** cards das personagens, modelo, preset, histórico, resumo de memória, configuração individual e acesso ao histórico.
- **Modelos:** status do provedor ativo, modelos instalados (Ollama) ou disponíveis na nuvem, sugestões de outras famílias (DeepSeek e Nemotron), modelo padrão, atribuição por agente e comandos para copiar.
- **Potência:** escolha do agente, presets, ajustes avançados, recomendação para este PC e tabela de respostas recentes.
- **Conversa:** teste local com histórico real do perfil, sugestões do pacote aplicado, comandos retornados, reversão do pacote e limpeza de histórico.
- **Criador:** biblioteca local de pacotes `.orbe`, com criação, edição, importação, exportação, exclusão e aplicação a um perfil.
- **Modelos 3D:** visualizador local de `.bbmodel`, `.glb` e `.gltf`, com animações, estatísticas, checklist, exportação GLB, captura PNG e modelos recentes.
- **Orbe Tools:** catálogo gratuito e offline, detalhes do pacote e instalação na biblioteca do Criador.
- **Configurações:** backend `mock`/Ollama/OpenAI-compatível/Gemini, modelo e preset iniciais, provedores de nuvem com chave mascarada, idioma da interface, tema claro/escuro, backup automático, dados da conexão, pasta de dados e limpeza de histórico.

Atalhos: `Ctrl+1` a `Ctrl+9` trocam de página. `Enter` envia a mensagem; `Shift+Enter` quebra a linha.

## Dados e privacidade

- O gateway escuta apenas em `127.0.0.1` por padrão.
- O token do gateway fica em `gateway-token.txt` na pasta de dados e não é enviado a lugar nenhum. A interface o mostra em `/api/status` para copiar; o diagnóstico só informa se ele existe.
- Não há telemetria, conta ou anúncio. No modo local (padrão), nenhuma conversa sai do computador.
- O histórico e as configurações ficam em `profiles.json`, na pasta de dados mostrada em **Configurações**. O resumo de memória de cada perfil também fica nesse arquivo.
- As métricas de desempenho ficam apenas na memória do processo: não são gravadas em disco e não incluem o texto das conversas. Reiniciar o app zera as amostras.
- As chaves de nuvem ficam em `secrets.json`, na mesma pasta, com permissão restrita. No aplicativo desktop, o arquivo é criptografado com DPAPI e vinculado ao usuário do Windows; sem DPAPI (standalone), o estado é informado no diagnóstico. A API nunca devolve a chave; a interface só recebe `configurado: sim/não`.
- No aplicativo desktop, a pasta fica em `%APPDATA%\Orbe Studio\data` (o caminho exato aparece na interface). Na primeira execução da 0.6.0, os dados antigos de `%APPDATA%\JennyAI Local\data` são copiados quando a pasta nova está vazia.
- No modo `npm run server`, a pasta padrão é `data/` ao lado do projeto.
- No modo Ollama, as conversas vão apenas para o Ollama configurado. No modo de nuvem, o texto é enviado ao provedor escolhido. O console não registra o texto das conversas; em modo `debug`, registra apenas nomes, tamanhos e contagens.
- `profiles.json` é gravado de forma atômica; se o arquivo estiver inválido, uma cópia `.corrupt-*` é preservada antes de recomeçar.
- **Backup (0.9.1):** use **Configurações > Backup e restauração** para baixar um JSON com perfis, histórico, configurações e pacotes. Chaves de API não entram no arquivo; para migrar as chaves, copie o `secrets.json` manualmente (lembre que o DPAPI só as descriptografa no mesmo usuário do Windows).
- Restaurar substitui os dados atuais e cria antes uma cópia de segurança em `data/backups/pre-restore-<data>.json`. O backup manual da pasta inteira continua válido para uma cópia completa.
- **Backup automático (0.15.0):** as cópias `auto-backup-*.json` ficam em `data/backups`, são rotacionadas pela quantidade configurada e também excluem chaves de API. O intervalo padrão é 24 horas, com 7 cópias.
- O arquivo de backup tem limite de 64 MB. Bibliotecas com muitas imagens podem passar disso; nesse caso, use a cópia manual da pasta de dados.
- **Visualizador 3D (0.15.0):** os arquivos escolhidos são lidos apenas na janela do app. A lista de recentes fica no IndexedDB local e pode ser limpa na própria página; nada é enviado ao gateway.
- **GPU/VRAM (0.15.0):** a detecção roda localmente e não coleta identificadores além do nome do adaptador e da memória. O resultado fica em cache por 10 minutos.
- **Atualizações (0.16.0):** a verificação é manual e feita pelo gateway só quando você clica em **Verificar atualizações**. O app não envia telemetria, não baixa e não instala releases sozinho.
- **Logs e suporte (0.16.0):** os logs ficam em memória e são perdidos ao fechar o gateway. O pacote de suporte é um JSON local com diagnóstico redigido e logs recentes; chaves e caminhos do usuário não entram. Ele só é gerado quando você pede o download.
- **Última chamada do addon (0.16.0):** rota, jogo, horário e total de chamadas ficam apenas em memória, para o cartão de conexão; não são gravados em disco.

## Bandeja e inicialização

O Orbe Studio fica na bandeja do Windows. Clique no ícone para abrir ou ocultar a janela; o menu da bandeja também tem **Sair**.

Em **Configurações > Bandeja e inicialização**:

- **Fechar para a bandeja:** fechar a janela não encerra o gateway. Útil para deixar o addon conectado com o jogo aberto. Para encerrar de verdade, use **Sair** no menu da bandeja.
- **Iniciar com o Windows:** disponível na versão instalada ou portátil (não no modo `npm start`). O app sobe minimizado na bandeja e inicia o gateway junto com o Windows.

As preferências ficam em `%APPDATA%\Orbe Studio\app-preferences.json`, separadas de `profiles.json`; nenhum schema local muda. O ZIP portátil usa o caminho atual do executável, então mantenha a pasta no mesmo lugar se ativar o início automático.

## Configuração

O arquivo `config.json` é opcional. Copie `config.example.json` se quiser mudar os padrões. No aplicativo desktop, variáveis de ambiente têm prioridade sobre o arquivo.

| Campo | Padrão | Descrição |
| --- | --- | --- |
| `host` | `127.0.0.1` | Endereço de escuta. |
| `port` | `4316` | Porta local. Evita conflito com a porta padrão do app do Player2 (`4315`). |
| `token` | `""` | Token explícito. Se preenchido, exige `player2-game-key` ou `Authorization: Bearer` e não pode ser alterado pela interface. Vazio usa `gateway-token.txt` quando existir. |
| `llm.mode` | `mock` | `mock`, `ollama`, `openai` ou `gemini`. |
| `llm.ollamaUrl` | `http://127.0.0.1:11434` | Endereço do Ollama. |
| `llm.model` | `qwen2.5:7b` | Modelo local usado quando o perfil não tem modelo próprio. |
| `llm.timeoutMs` | `120000` | Tempo máximo de uma geração. |
| `llm.keepAlive` | `5m` | Tempo que o Ollama mantém o modelo carregado. |
| `llm.openaiUrl` | `https://api.openai.com/v1` | Endereço base compatível com OpenAI. |
| `llm.openaiModel` | `gpt-4o-mini` | Modelo usado no modo OpenAI-compatível. |
| `llm.geminiUrl` | `https://generativelanguage.googleapis.com/v1beta` | Endereço base do Gemini. |
| `llm.geminiModel` | `gemini-flash-latest` | Modelo usado no modo Gemini (alias do Flash mais recente). |
| `dataDir` | `data` | Pasta de `profiles.json`. |
| `tts.enabled` | `true` | Liga a voz local. |
| `tts.engine` | `auto` | `auto`, `sapi`, `piper` ou `none`. |
| `tts.voice` | `""` | Nome exato da voz; vazio escolhe a feminina pt-BR do SAPI. |
| `tts.piperPath` | `""` | Executável do Piper (opcional). |
| `tts.voicePath` | `""` | Arquivo `.onnx` da voz do Piper (opcional). |
| `tts.espeakData` | `""` | Pasta `espeak-ng-data` usada pelo Piper (opcional). |
| `tts.maxChars` | `600` | Limite de caracteres por fala. |
| `tts.timeoutMs` | `20000` | Tempo máximo da síntese. |
| `tts.bitrate` | `64` | Bitrate do MP3 em kbps. |
| `responseTtlMs` | `60000` | Tempo que uma resposta espera se nenhum stream estiver conectado. |
| `maxBodyBytes` | `1048576` | Limite do corpo das requisições. |
| `debug` | `false` | Logs extras, sem registrar o texto das conversas. |

Variáveis aceitas: `GATEWAY_HOST`, `GATEWAY_PORT`, `GATEWAY_TOKEN`, `LLM_MODE`, `OLLAMA_URL`, `OLLAMA_MODEL`, `OLLAMA_TEMPERATURE`, `OLLAMA_KEEP_ALIVE`, `OPENAI_URL`, `OPENAI_MODEL`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `XAI_API_KEY`, `NVIDIA_API_KEY`, `CUSTOM_API_KEY`, `GEMINI_URL`, `GEMINI_MODEL`, `GEMINI_API_KEY`, `GATEWAY_DATA_DIR`, `TTS_ENABLED`, `TTS_ENGINE`, `TTS_VOICE`, `TTS_PIPER_PATH`, `TTS_VOICE_PATH`, `TTS_ESPEAK_DATA`, `TTS_MAX_CHARS`, `TTS_TIMEOUT_MS`, `TTS_BITRATE`, `RESPONSE_TTL_MS`, `MAX_BODY_BYTES` e `GATEWAY_DEBUG`.

As chaves também podem ser salvas pela interface em `secrets.json`. A variável de ambiente tem prioridade apenas quando não há chave salva para aquele provedor; para remover uma chave de ambiente, altere a variável e reinicie o app.

## Rotas implementadas

Rotas do protocolo usado pelo JennyAI:

| Método | Rota | Função |
| --- | --- | --- |
| `GET` | `/health` | Estado do gateway, modo, agentes e streams. |
| `POST` | `/v1/npc/games/{game}/npcs/spawn` | Cria um NPC e devolve `npc_id`. |
| `POST` | `/v1/npc/games/{game}/npcs/{npc}/chat` | Aceita a fala e devolve `200` imediatamente. |
| `GET` | `/v1/npc/games/{game}/npcs/responses` | Stream NDJSON com as respostas geradas. |
| `POST` | `/v1/npc/games/{game}/npcs/{npc}/kill` | Remove o NPC da memória. |
| `POST` | `/v1/tts/speak` | Gera a fala local em MP3 e devolve `data` como data URI `audio/mpeg`; responde `501` se a voz estiver desativada ou indisponível. |

Rotas internas da interface (exigem o header `x-orbe-ui: 1`; o antigo `x-jennyai-ui: 1` continua aceito para compatibilidade):

| Método | Rota | Função |
| --- | --- | --- |
| `GET` | `/api/status` | Estado resumido para o painel, incluindo provedor ativo, chaves configuradas (sem revelar a chave), o token do gateway para a interface e a última chamada do addon (`client`). |
| `POST/DELETE` | `/api/gateway/token` | Gera/rotaciona ou remove o token local; responde `409` quando o token vem de `config.json`/`GATEWAY_TOKEN`. |
| `GET` | `/api/models?refresh=1` | Lista modelos do provedor ativo (Ollama, OpenAI-compatível ou Gemini). |
| `GET` | `/api/library?refresh=1` | Catálogo SFW de modelos e presets, hardware, recomendação e estado de instalação no Ollama. |
| `GET` | `/api/profiles` | Perfis e presets. |
| `GET/PUT` | `/api/profiles/{id}` | Lê ou atualiza modelo, preset e overrides. |
| `GET/DELETE` | `/api/profiles/{id}/history` | Lê ou limpa o histórico. |
| `GET/DELETE` | `/api/profiles/{id}/memory` | Lê ou limpa o resumo de memória do perfil, sem apagar o histórico recente. |
| `GET/DELETE` | `/api/metrics` | Lê as últimas amostras, o resumo, a recomendação e o hardware; `DELETE` limpa as amostras. |
| `GET/PUT` | `/api/settings` | Lê ou atualiza preferências, backend e endereço/modelo dos provedores. |
| `GET/PUT` | `/api/secrets` | Consulta ou grava a chave de um provedor; nunca devolve a chave; informa o estado da criptografia. |
| `POST` | `/api/providers/test` | Testa a conexão e lista os modelos do provedor. |
| `POST` | `/api/connection/test` | Testa o backend ativo e devolve modo, provedor, modelo, tempo e a última chamada do addon. |
| `GET` | `/api/update-check?force=1` | Consulta a release mais recente no GitHub e compara a versão do app; cache de 10 minutos. |
| `GET` | `/api/backup` | Baixa um JSON com perfis, histórico, configurações e pacotes; sem chaves de API. |
| `POST` | `/api/restore` | Valida e restaura um backup; cria antes uma cópia de segurança em `data/backups`. |
| `GET` | `/api/diagnostics` | Relatório com versão, modo, contagens, criptografia, desempenho e logs; caminhos e chaves redigidos. |
| `GET` | `/api/diagnostics/export` | Baixa o mesmo relatório de diagnóstico em JSON, como anexo. |
| `GET` | `/api/catalog/export` | Baixa um JSON com a biblioteca, o catálogo Orbe Tools e os metadados dos pacotes instalados. |
| `GET` | `/api/support` | Baixa um pacote de suporte `orbe-support` com versão, cliente, diagnóstico redigido e logs recentes. |
| `POST` | `/api/test-chat` | Testa uma conversa com o perfil real e devolve JSON (rota antiga, mantida por compatibilidade). |
| `POST` | `/api/test-chat/stream` | Testa uma conversa em streaming NDJSON (`start`, `delta`, `done`, `error`). |
| `POST` | `/api/test-chat/regenerate` | Regenera a última resposta de teste sem duplicar o turno; também transmite em NDJSON. |
| `POST` | `/api/test-chat/compare` | Compara até 4 modelos Ollama com o mesmo prompt; não grava histórico. |
| `POST` | `/api/test-chat/inspect` | Devolve prompt, mensagens, ferramentas e ajustes que seriam enviados ao modelo, sem chamá-lo. |
| `GET` | `/api/tts/status` | Estado da voz: mecanismo, voz escolhida, vozes pt-BR instaladas e motivo quando indisponível. |
| `POST` | `/api/tts/test` | Gera uma amostra MP3 com a voz escolhida para o teste de áudio da interface. |
| `GET/POST` | `/api/packs` | Lista a biblioteca `.orbe` ou cria um pacote. |
| `POST` | `/api/packs/validate` | Valida e normaliza um pacote; devolve erros, avisos e se o id já existe. |
| `POST` | `/api/packs/import` | Importa um `.orbe`; `replace: true` confirma a substituição. |
| `GET/PUT/DELETE` | `/api/packs/{id}` | Lê, atualiza ou remove um pacote. |
| `GET` | `/api/packs/{id}/export` | Baixa o `.orbe` com `Content-Disposition`. |
| `POST` | `/api/packs/{id}/apply` | Aplica `personaId`, `presetId` e `promptIds` ao `profileId`; devolve o perfil atualizado e os metadados da aplicação. |
| `POST` | `/api/profiles/{id}/revert-pack` | Reverte o pacote aplicado e restaura o snapshot anterior; responde `409` se não houver pacote. |
| `GET` | `/api/tools` | Lista o catálogo Orbe Tools, com status de instalação e atualizações. |
| `GET` | `/api/tools/{id}/cover` | Serve a capa do pacote do catálogo (somente leitura, sem header da UI). |
| `POST` | `/api/tools/install` | Instala um pacote do catálogo; `replace: true` confirma a substituição. |
| `GET` | `/api/logs?limit=300` | Últimos eventos do gateway, com limite de 1 a 500 e o total de eventos. |

### Como o chat do jogo funciona

O JennyAI espera `200` rápido no `chat` e recebe o texto pelo stream `/responses`:

```json
{"npc_id":"...","message":"fala completa","command":[{"name":"play_animation","arguments":{"animation":"wave","spoken_text":"fala completa"}}]}
```

O gateway responde `200` na hora, enfileira a geração por NPC, envia histórico e estado do jogo ao modelo, normaliza a saída para `{ message, command }`, descarta comandos fora da lista permitida e entrega a linha no stream. Se nenhum stream estiver aberto, guarda a resposta por `responseTtlMs`.

## Desenvolvimento

```powershell
npm test                # protocolo, configuração, migração, API, UI, i18n, Ollama falso e provedores falsos
npm run smoke           # com o gateway rodando em outro terminal
npm run release:check   # versão, docs, segredos e conteúdo do pacote
npm run capture         # screenshots da UI em %TEMP%\jennyai-shots
npm run icon            # regenera app/assets/icon.png e icon.ico
npm run build:portable  # gera dist/Orbe Studio e o ZIP para Windows x64
npm run provider:smoke -- --all  # testa chaves reais do seu ambiente, sem gravar nada
```

O workflow `.github/workflows/orbe-studio-ci.yml` roda `npm ci`, `npm audit --audit-level=high`, os testes, o `release:check` e o build portátil em `windows-latest` a cada push ou PR que mexa em `orbe-studio/`; o ZIP fica como artefato por 7 dias. O Dependabot abre atualizações semanais. A matriz manual de instalação, atualização, portátil e segurança está em `VALIDATION.md`.

Com Ollama real, aumente o tempo do smoke test:

```powershell
$env:SMOKE_TIMEOUT_MS = "90000"; npm run smoke
```

O script de captura inicia um gateway temporário, percorre as páginas e salva screenshots em `%TEMP%\jennyai-shots`. Ele serve para revisar o visual sem depender do jogo. Para revisar outro idioma:

```powershell
$env:JENNYAI_CAPTURE_LANG = "ru"; npm run capture
```

Aceita `pt_br`, `en`, `es` e `ru`; os arquivos saem com o idioma no nome.

O build portátil usa a mesma versão do Electron do projeto e salva o resultado em `dist/`, com o SHA-256 em `dist/SHA256SUMS.txt`. O instalador NSIS usa o `electron-builder` e sai em `dist/installer/Orbe-Studio-Setup-<versão>-win-x64.exe`. Nenhum dos dois é assinado.

### Estrutura

```text
app/
  main.cjs          janela Electron e ciclo de vida
  preload.cjs       ponte mínima e segura
  assets/           ícone do aplicativo
  catalog/          catálogo Orbe Tools e pacotes .orbe embutidos
  ui/               HTML, CSS e JS sem framework
    viewer.js       ciclo do visualizador 3D, animações, recentes e exportação
    viewer-model.js leitura de .bbmodel/.glb/.gltf e estatísticas
    vendor/         three.js e three-blockbench empacotados localmente
src/
  server.js         HTTP, stream, API, diagnóstico, logs e verificação de atualizações
  profiles.js       perfis, configurações, aviso 18+, histórico e resumo de memória
  auto-backup.js    backup automático, rotação e status
  gpu.js            detecção local de GPU/VRAM com cache
  memory.js         resumo extrativo local e dobra do histórico
  metrics.js        amostras em memória, percentis, tokens/s e recomendação de preset
  library.js        catálogo SFW de modelos/presets, faixas de hardware e recomendação
  tts.js            SAPI/Piper, limpeza de texto, WAV e MP3
  tts-sapi.ps1      lista de vozes e síntese pelo SAPI do Windows
  packs.js          validação, normalização e biblioteca de pacotes .orbe
  backup.js         formato orbe-backup, validação, prévia e restauração seletiva
  tools.js          catálogo Orbe Tools, capas e instalação
  presets.js        presets, overrides e opções do Ollama
  llm.js            adaptadores mock, Ollama, OpenAI-compatível e Gemini
  secrets.js        chaves por provedor, DPAPI e migração do formato antigo
  protocol.js       normalização de JSON, comandos e animações
  agents.js         agentes em memória
  config.js         arquivo e variáveis de ambiente
test/               testes com node:test
```

## Validação realizada

- 233 testes automatizados (`npm test`), incluindo protocolo, stream, token, API da interface, modelos do Ollama via servidor falso, persistência do histórico, preset inicial, cálculo automático de threads, schema de resposta, idioma, paridade das traduções, armazenamento de chaves, criptografia DPAPI com adaptador falso e falha de criptografia, migração do formato antigo, chave por provedor, mensagem de chave ausente, adaptadores OpenAI-compatível e Gemini com servidores falsos, troca de backend, atalhos de provedor (preenchimento, detecção pelo endereço e normalização de URL), presets de modelos gratuitos (OpenRouter, Groq e Gemini) e detecção de preço zero no catálogo do provedor, validação e armazenamento de pacotes `.orbe` (schema v1 e v2, content skills, tipos e limites), exportação/substituição em bloco, rotas de importação/exportação, catálogo Orbe Tools (manifesto, capas, instalação e substituição), aplicação e reversão de pacotes em perfis (incluindo skills sem trocar a persona) com sincronização do prompt de agentes ativos, backup/restauração com cópia de segurança, diagnóstico redigido, aviso 18+, migração de dados com preservação de perfis, chaves e fallback, resumo de memória (dobra, limite, injeção e limpeza), métricas (percentis, tokens/s, recomendação e ausência de texto), biblioteca SFW (catálogo único, presets válidos, faixas de hardware, recomendação, detecção de modelo instalado e rota `/api/library`), correção de taglines antigas com `U+FFFD` sem tocar em taglines personalizadas, normalização de chamadas de animação em formatos alternativos, fallback seguro de cumprimento/despedida, pedidos explícitos de aceno/dança/comemoração com proteção contra negação, posição/idioma da dica de animação, identidade do jogador no prompt, correção de onda para dança com histórico, alinhamento de `spoken_text`, corte de falas em duas frases, retries de recusa/desvio/pergunta/despedida, resposta direta a perguntas de sim/não, supressão de mensagens idênticas enquanto a resposta anterior está na fila e as exportações somente leitura de diagnóstico e catálogo (cabeçalho de download, conteúdo redigido, ausência de capas em data URI e rejeição de métodos diferentes de `GET`). A 0.17.0 acrescenta streaming NDJSON, cancelamento do cliente, regeneração sem duplicar o turno, comparação no modo Ollama, inspetor sem chamada ao modelo, extração de JSON parcial, leitura de SSE da OpenAI e do Gemini e a paridade das novas chaves de tradução. A 0.18.0 acrescenta o gerenciador do Ollama (status, start/stop, pull NDJSON com agregação por camada, cancelamento, remoção, unload, benchmark e validação de `keep_alive`), as rotas `/api/ollama/*`, a preferência global de `keep_alive` e a correção que envia `-1`/`0` como número para o Ollama. A 0.19.0 acrescenta os testes das funções puras do visualizador 2.0 (hierarquia de bones, keyframes da timeline, régua e quadros do turntable) e a cobertura de i18n do `viewer.js`. A 1.0.0 acrescenta os testes das travas de formato (perfis, backup e pacotes de versão futura), da preferência de atualização automática e dos helpers de disponibilidade/notas/erros do updater.
- Token do gateway e Host/Origin cobertos por testes próprios: geração de 32 bytes, reutilização do arquivo, instalação existente sem token, token explícito travado, comparação em tempo constante, Bearer, `POST`/`DELETE /api/gateway/token`, `409` no token de configuração, recusa de Host/Origin externos, wildcard e cabeçalhos CSP/COOP/CORP/Permissions-Policy. O diagnóstico continua mostrando apenas `tokenConfigured`.
- Bandeja e inicialização cobertas por testes próprios: normalização e gravação atômica de `app-preferences.json`, além de um smoke do Electron que confirmou preferências desligadas por padrão, persistência em disco, recusa do autostart no modo de desenvolvimento, janela oculta mantendo o gateway vivo e encerramento limpo com código 0.
- Versão 1.0.4: 226/226 testes, `npm audit --audit-level=high` com 0 achados, smoke focado do pacote portátil confirmando a versão 1.0.4 e o texto "Baixe um JSON..." na UI, e smoke do Electron com saída limpa (código 0). O tamanho e o SHA-256 do ZIP e do instalador publicados estão no `CHANGELOG.md` da release.
- Versão 1.1.0: 233/233 testes, `npm audit --audit-level=high` com 0 achados e `release:check` limpo. O smoke do pacote portátil em dados isolados confirmou `/health` 1.1.0, `/api/community` schema 1, o aviso de dados sensíveis no cartão e no toast, downloads `.orbe`/JSON e exclusão com HTTP 200, e console limpo; o aviso foi conferido em pt-BR, inglês, espanhol e russo. O instalador NSIS instalou em silêncio numa pasta temporária, respondeu `/health` 1.1.0 e repetiu o fluxo da Comunidade; a desinstalação silenciosa removeu a pasta e preservou os dados temporários. A atualização real 1.0.4 → 1.1.0 encontrou a 1.1.0, baixou o diferencial de 1.805.801 bytes, instalou em silêncio e reabriu 1.1.0 respondendo `/health`; o app reaberto usou o `%APPDATA%\Orbe Studio` existente e preservou os 6 perfis, `pt_br`, `autoUpdate`, os 4 backups e `secrets.json` — apenas `savedAt` do `profiles.json` e o `updater-state.json` mudaram.
- Build portátil `0.16.0` gerado e executado em pasta de dados isolada e porta `4402`: `/health` respondeu `0.16.0` no modo `mock`, `/ui/` respondeu `200` com a paleta no HTML, `/api/connection/test` devolveu `ok: true` para o modo teste, `/api/support` respondeu `200` com `Content-Disposition` e a porta foi liberada no encerramento. ZIP com 160.455.824 bytes e SHA-256 `BA546B46103DFB0D363CB97749555AB0EDC69B91C5D34994BBB20D47F1421186`.
- Instalador `0.16.0` validado em instalação silenciosa numa pasta temporária: o executável e o desinstalador foram criados, a desinstalação silenciosa removeu a pasta e preservou um marcador em `%APPDATA%\Orbe Studio`. Setup com 122.480.983 bytes e SHA-256 `12F8264FE442B767211BF6F81721B95D4FFCE3AB4EF04BF5C515CD0FB3385DDF`.
- Painel e diagnóstico `0.16.0` validados no navegador com o gateway real: o checklist mostrou 2 de 5 itens prontos no modo teste, **Testar conexão** devolveu **Conexão ok** em menos de 1 ms, o spawn de um NPC atualizou o cartão do addon para **Addon conectado** com rota e total de chamadas, os logs abriram com filtro e estado vazio correto, a paleta abriu com `Ctrl+K` e filtrou/navegou até Configurações, e **Verificar atualizações** mostrou **Você já está na versão mais recente** sem erros no console. O tema claro também foi conferido na mesma sessão e o tema escuro foi restaurado.
- Backup 2.0 `0.16.1` validado no navegador com o gateway real: o modal listou o backup automático, a prévia mostrou 6 perfis, 2 mensagens, 0 pacotes e configurações presentes; a restauração só de **Histórico** reduziu as mensagens de Jenny de 4 para 2 sem alterar modelo ou idioma; com todas as seções desmarcadas o botão ficou desabilitado; um arquivo de teste apareceu na prévia com nome, data e contagem; **Abrir pasta de backups** copiou o caminho no fallback do navegador; o tema claro aplicou os fundos translúcidos e o console ficou limpo.
- Chat console 2.0 `0.17.0` validado no navegador em dois gateways isolados (modo `mock` na porta 4404 e Ollama falso na 4405): o streaming mostrou o texto parcial com cursor; **Parar** cancelou a geração, removeu a bolha parcial e manteve só o turno do jogador no histórico; **Regenerar** completou o turno interrompido sem duplicar a mensagem; a cópia por mensagem mostrou o toast; o inspetor exibiu prompt, 11 mensagens, ferramentas e ajustes do modelo `fake:1b`; a comparação de `fake:1b` e `fake:3b` mostrou respostas distintas lado a lado, com botões de cópia, sem alterar o histórico; no modo `mock`, o modal de comparação explicou que a função é exclusiva do Ollama. O console ficou limpo em todos os fluxos.
- Build portátil `0.17.0` gerado e executado em pasta de dados isolada e porta `4406`: `/health` respondeu `0.17.0` no modo `mock`, `/ui/` respondeu `200` com a versão nova, o streaming devolveu `start,delta,done`, o inspetor mostrou prompt/mensagens/ferramentas, a regeneração manteve duas mensagens e a comparação foi recusada fora do Ollama; a porta foi liberada no encerramento. ZIP com 160.476.885 bytes e SHA-256 `FA5E7B102E4B5D5FD4D006DD324223850B5C7DDFF601331272754D990707E565`.
- Instalador `0.17.0` validado em instalação silenciosa numa pasta temporária: o executável e o desinstalador foram criados, o app instalado respondeu `/health` em `0.17.0` e repetiu o smoke de streaming, inspetor, regeneração e recusa de comparação no modo `mock`; a desinstalação silenciosa removeu a pasta e preservou `%APPDATA%\Orbe Studio`. Setup com 122.499.379 bytes e SHA-256 `AA50A09C14E79EF5B54D4FD12EDB944C7A47D8E3148868F16F890287E9635881`.
- Correção `0.17.1` validada com Ollama real (`qwen2.5:1.5b`) em gateway isolado: o turno "Me conte uma história longa sobre o jardim" devolveu uma resposta substantiva e o filler puro não foi aceito; a suíte passou de 170 para 171 testes com a regressão do "Então vamos lá...".
- Interface `0.17.1` validada no gateway real: streaming incremental, **Parar** (parcial descartada e turno preservado), **Regenerar**, **Comparar** (1.5b 2,9 s / 3b 15,0 s, histórico intacto), **Inspetor** (prompt, 8 mensagens, 0 ferramentas) e **Copiar** com toast; console limpo.
- Build portátil `0.17.1` testado em pasta isolada e porta `4409`: `/health` em `0.17.1`, `/ui/`, streaming `start,delta,done`, inspetor, regeneração e recusa de comparação fora do Ollama; o mesmo pacote respondeu a um turno real com Ollama. ZIP com 160.477.294 bytes e SHA-256 `9CCAB1701D5457829C73474B5DECE79ABDF4A5AEB99C7C667AE0BB06498AC378`.
- Instalador `0.17.1` atualizou a instalação per-user existente por cima da 0.17.0, preservou `%APPDATA%\Orbe Studio` e os 6 perfis, recriou o atalho da Área de Trabalho e respondeu `/health` em `0.17.1` no modo Ollama. Setup com 122.499.852 bytes e SHA-256 `F5029944C9BA428FD5C959C512DB1AE8AB456554C50CF21F4A63297E8CA04A77`.
- Idioma da interface `0.18.0` validado: 192/192 testes, incluindo mapeamento `pt-BR`/`pt-PT`/`en-GB`/`es-MX`/`ru-RU`/`fr-FR`, default `auto`, migração de instalações existentes e API. Na UI real, `auto` resolveu para pt-BR, a troca explícita para inglês funcionou e a volta para `auto` restaurou o português; um gateway com `ORBE_SYSTEM_LOCALE=fr-FR` gerou o prompt de teste em inglês. O console ficou limpo.
- Gerenciador do Ollama `0.18.0` validado com Ollama real `0.40.19`: o status mostrou versão, 2 modelos, 2,9 GB em disco e o espa?o livre do disco; o benchmark de `qwen2.5:1.5b` em CPU deu média de 12,4 tokens/s, melhor 12,9 tokens/s e carga inicial de 4,5 s; o download de `qwen2.5:0.5b` (398 MB) mostrou progresso, concluiu, apareceu na lista e foi removido pela lixeira; um segundo download foi cancelado sem deixar modelo parcial; o unload esvaziou `/api/ps`; o app iniciou e parou o próprio processo (`Iniciado pelo Orbe Studio`), enquanto o Ollama externo não ofereceu **Parar**; e um chat real com `keep_alive: -1` confirmou a expiração em 2319. As opções e o cartão foram conferidos em inglês, espanhol e russo, com console limpo.
- Correção `keep_alive` `0.18.0`: o Ollama rejeita `"-1"` como texto (`time: missing unit in duration "-1"`); o gateway agora envia `-1` e `0` como números e durações como `5m`/`30m` como texto. Coberto por testes unitários e por um chat real.
- Visualizador 2.0 `0.19.0` validado no navegador com gateway isolado: um GLB com skin, dois bones e uma animação mostrou a timeline com 3 keyframes (0/50/100%), a árvore `Root → Arm`, o foco de câmera no bone, a régua e a captura PNG transparente (canto com alfa 0 e centro opaco). O turntable gerou WebM (562.792 bytes) e GIF válido (`GIF89a`, 360×360, 129.032 bytes). A comparação com um segundo GLB alinhou os modelos, sincronizou a animação e mostrou formato, dimensões, triângulos, ossos e malhas lado a lado; a remoção restaurou a cena. Um `.bbmodel` com grupos e animação mostrou `Root → Arm`, 49 keyframes, 12 triângulos e a régua em blocos. O console ficou limpo.
- Build portátil `0.16.1` gerado e executado em pasta de dados isolada e porta `4403`: `/health` respondeu `0.16.1` no modo `mock`, o smoke criou um NPC e recebeu resposta, `/ui/` respondeu `200` com a paleta no HTML, `/api/connection/test` devolveu `ok: true` e a porta foi liberada no encerramento. ZIP com 160.463.328 bytes e SHA-256 `4D1F02F3371BD028922A2111339B862B044E513D5105501774E6F9AFCCF74AC8`.
- Instalador `0.16.1` validado em instalação silenciosa numa pasta temporária: o executável e o desinstalador foram criados, o app instalado respondeu `/health` em `0.16.1`, a desinstalação silenciosa removeu a pasta e preservou `%APPDATA%\Orbe Studio`. Setup com 122.488.062 bytes e SHA-256 `9160889CE098D28054CD0937B42CBB2601899469245E5C98872C38751D74CF80`.
- Visualizador 3D `0.15.0` validado no Electron com um `.gltf` de cubo embutido em base64: a página **Modelos 3D** carregou o modelo (1 malha, 12 triângulos, 1 animação), mostrou as estatísticas, salvou o recente no IndexedDB, reproduziu a animação, exportou GLB e capturou PNG; o console ficou limpo depois de liberar `data:`/`blob:` em `connect-src` e trocar `THREE.Clock` por `THREE.Timer`. Nenhum arquivo foi enviado ao gateway.
- Tema e backup `0.15.0` validados na mesma sessão Electron: o tema claro foi aplicado pela interface, a barra de título acompanhou e o visualizador redesenhou o fundo; `/api/backup/auto` passou de 1 para 2 cópias após **Fazer backup agora**, sem incluir chaves.
- Instalador `0.15.0` validado em instalação silenciosa numa pasta temporária: o executável e os atalhos da área de trabalho e do menu Iniciar foram criados, e a desinstalação silenciosa removeu a pasta e os atalhos, preservando um marcador em `%APPDATA%\Orbe Studio`.
- Addon `2.2.2`: 56 testes passaram, `fabric.mod.json` reporta `2.2.2` e a descrição cita **Orbe Studio (recommended, formerly JennyAI Local)**; JAR com 447.868 bytes e SHA-256 `6D2F6D64024C31C6C3ABEA08738349012E0D8D5ADD3825CD20017530B7895D70`.
- Voz local `0.11.0` validada: SAPI escolheu **Microsoft Maria Desktop** (pt-BR, feminina), o teste na interface reproduziu o áudio, e o gateway devolveu MP3 em data URI (6,2 s de fala, 49.946 bytes). Também foram cobertos limpeza de texto, WAV inválido, ausência de voz, timeout, falha de processo sem vazar texto, Piper com caminho falso e o limite de 700 KB.
- Contrato validado com o cliente real do addon: a classe `Player2Client` do `jennyai-2.2.0.jar` chamou `/v1/tts/speak` com `voice_ids: ["orbe"]` e decodificou **48.901 bytes** de MP3 (cabeçalho `FFF3`) a partir do campo `data`, sem alterar o JAR. O JLayer embutido no addon decodificou 234 frames (134.784 amostras), confirmando que o áudio é reproduzível.
- Build portátil `0.11.0` gerado e executado: `/health` em `0.11.0`, `/api/tts/status` com Maria pronta, `/api/tts/test` com MP3 de 49.946 bytes e `/v1/tts/speak` devolvendo o campo `data` (data URI `audio/mpeg`, MP3 válido); o teste de voz na UI empacotada tocou sem erros no console, as dependências de runtime e os avisos de terceiros estão no ZIP, e a porta `4399` foi liberada no encerramento. ZIP com 160.111.342 bytes e SHA-256 `C1B19936D763F6100574F1DE85343D15B76602795DFE4472F9EFE17475F53E0E`; os valores também ficam em `dist/SHA256SUMS.txt`.
- Creator 2.0 `0.12.0` validado no navegador: o catálogo mostrou quatro pacotes e o novo **Ateliê de Estilo** com tipo `style` e cinco skills; a busca e o filtro por tipo esconderam e mostraram o card corretamente; o editor carregou e salvou o pacote v2 com as cinco skills; a aplicação em Jenny mostrou o bloco de skills, o contador **5 skills** na aba Conversa e a reversão restaurou o prompt anterior; os textos em inglês também foram conferidos e o console ficou limpo.
- Build portátil `0.12.0` gerado e executado em pasta de dados isolada: `/health` em `0.12.0`, `/api/packs` em schema 2 com os cinco tipos, Orbe Tools com quatro pacotes (incluindo **Ateliê de Estilo**, tipo `style`, cinco skills), `/api/tts/status` com **Microsoft Maria Desktop** pronta e rodapé `v0.12.0`; a UI empacotada instalou o pacote de estilo, filtrou por busca e tipo, carregou/salvou o editor v2, aplicou as cinco skills em Jenny, mostrou **5 skills** na Conversa e reverteu sem erros no console. A porta `4399` foi liberada no encerramento. ZIP com 160.119.421 bytes e SHA-256 `46BABFB01DF8D2809FEB2510120A98CB4DDE59126EE9510E05822681F8A09093`; os valores também ficam em `dist/SHA256SUMS.txt`.
- Biblioteca e primeiro uso `0.13.0` validados na captura da UI com Ollama falso: o guia inicial abriu sozinho após o aviso 18+ e explicou as nove abas e os primeiros passos; o botão `?` reabriu o guia; 10 modelos, 4 presets, **qwen2.5:3b** instalado, recomendação **qwen2.5:3b + Equilibrado**, nomes completos nos cards, estado **Ollama conectado**, linha com perfil/modelo/preset atuais e confirmação visual ao aplicar o preset **Leve** e ao restaurar o **Equilibrado**. A captura também confirmou que a navegação volta ao topo da página e que a biblioteca não dispara download.
- Build portátil `0.13.0` gerado e executado em pasta de dados isolada: `/health` em `0.13.0`, `/api/library` em schema 1 com 10 modelos, 4 presets e recomendação **qwen2.5-3b/equilibrado**, `/api/status` em `0.13.0`, `/api/tts/status` com **Microsoft Maria Desktop** pronta, `/ui/` com o botão de ajuda, encerramento limpo e porta `4399` liberada. O tamanho e o SHA-256 finais ficam em `dist/SHA256SUMS.txt`; como este README é um snapshot copiado para dentro do ZIP, o hash autoritativo é sempre o do arquivo publicado. O build também foi aberto com um `profiles.json` contendo quatro taglines corrompidas: a migração restaurou os acentos, manteve o histórico e gravou `U+FFFD` zero.
- Exportações somente leitura `0.14.0` validadas no app empacotado em pasta isolada: `/health` em `0.14.0`, `/api/diagnostics/export` com `Content-Disposition` e payload redigido, `/api/catalog/export` com schema 1, 10 modelos, 4 presets, 4 pacotes do Orbe Tools e nenhuma capa em data URI ou caminho do usuário; `/ui/` respondeu `200` e a porta `4401` foi liberada no encerramento. ZIP com 160.152.865 bytes e SHA-256 `FB9B6CEE9601234874255FED5475D1375D4D2553EFCFB4EF0630C7160DD990E6`; os valores também ficam em `dist/SHA256SUMS.txt`.
- Qualidade `0.13.0` validada com o Ollama real e `qwen2.5:3b`: `Oi, Jenny!` devolveu **wave** e chamou o jogador de **Alex**, sem auto-vocativo; `Dance para mim!` devolveu **fortnite**; `Não dance agora.` não trouxe comando; `Tchau, Jenny!` devolveu **wave_idle**. Depois de um convite (`Você quer dançar comigo?`), `Sim!` continuou a dança com **fortnite** em vez de mudar de assunto. A segunda passada adicionou corte em duas frases, retry para recusa/desvio/pergunta/despedida, resposta direta a perguntas de sim/não e tratamento de negativas; na bateria final de nove trocas, 8 de 9 respostas ficaram contextuais, com 6,6–13,9 s após o aquecimento e 12–23 s na primeira resposta. O `spoken_text` repete a linha completa do chat, e uma segunda mensagem idêntica enviada enquanto a primeira ainda está na fila é ignorada.
- Animação `0.13.0` validada com o Ollama real e `qwen2.5:3b`: o fallback cobre cumprimento/despedida e pedidos explícitos de aceno/dança/comemoração, respeitando negações. Com `qwen2.5:1.5b`, o modelo não chamou ferramentas nem com instrução explícita, confirmando o limite de qualidade.
- Addon `2.2.1` gerado com `pt_pt` e variantes regionais de espanhol; os 72 `.class` são byte-idênticos aos da 2.2.0, e o `fabric.mod.json` reporta `2.2.1`. SHA-256 `EFC02E6AC3C211E2CDCCCA178E94AF9B9213562CB07405C3093FC936D25BE5BE`.
- Smoke test Node com spawn, chat, stream e kill.
- Teste de compatibilidade com a classe `Player2Client` real do JennyAI, compilada fora do Minecraft.
- Capturas de todas as páginas e da janela nativa em 1440×900 e 1280×840.
- Abertura, resposta do `/health` e encerramento limpo da janela Electron.
- Build portátil `0.6.0` gerado e executado: `/health` em `0.6.0`, pasta de dados `%APPDATA%\Orbe Studio\data`, migração real dos 6 perfis e do `secrets.json` sem perda, Ollama online com `qwen2.5:1.5b` e `qwen2.5:3b`, encerramento limpo e porta `4316` liberada. O tamanho e o SHA-256 do ZIP ficam em `dist/SHA256SUMS.txt` e na release.
- Validação da UI `0.6.0` no navegador: marca Orbe Studio, tema preto/cinza/âmbar, header novo `x-orbe-ui`, compatibilidade com `x-jennyai-ui`, todos os textos em PT-BR/EN/ES/RU e console limpo.
- Creator Studio `0.7.0` validado no navegador: criar e editar pacote com capa, persona, prompt e preset; exportar `.orbe`; importar com e sem substituição; excluir; console limpo. O pacote exportado foi reimportado e manteve capa, conteúdo e metadados.
- Build portátil `0.7.0` gerado e executado: `/health` em `0.7.0`, biblioteca vazia em `%APPDATA%\Orbe Studio\data\packs`, rotas de pacotes ativas, Ollama online, encerramento limpo e porta `4316` liberada. ZIP com 158.493.586 bytes e SHA-256 `C70F5CFD8261C6C088FAAE1D4EAA13796BA6A4A4B3284B22ECF76FB1687CE90D`; os valores também ficam em `dist/SHA256SUMS.txt` e na release.
- Orbe Tools `0.8.0` validado no navegador: catálogo com três pacotes e capas, instalação direta, detalhes, atualização de versão, substituição confirmada, estado “local mais novo”, exclusão refletida no catálogo, catálogo vazio/indisponível e textos em PT-BR/EN/ES/RU; console limpo.
- Build portátil `0.8.0` gerado e executado: `/health` em `0.8.0`, catálogo Orbe Tools com 3 pacotes e capas, rota de capa `200 image/png`, biblioteca vazia em `%APPDATA%\Orbe Studio\data\packs`, Ollama online, encerramento limpo e porta `4316` liberada. ZIP com 158.632.679 bytes e SHA-256 `2BDEF6783DDF5D25268D2F8F2FBCF40987F42A4804E37BDC5BB0A09D3C9EB458`; os valores também ficam em `dist/SHA256SUMS.txt` e na release.
- Aplicação de pacotes `0.9.0` validada no navegador: instalar Luna e Mira pelo Orbe Tools, aplicar persona/preset/prompts ao perfil Jenny, sugestões do pacote na Conversa, aviso ao substituir um pacote já aplicado, snapshot original preservado após a segunda aplicação, reversão pelos cards de Agentes, pela Conversa e pela configuração do agente, bloqueio de aplicação sem seleção, e textos em PT-BR/EN/ES/RU; console limpo.
- Confiança e primeiro uso `0.9.1` validados no navegador: aviso 18+ com recusa, tela de bloqueio, revisão e aceite; backup baixado e restaurado pela interface com cópia `pre-restore`; diagnóstico copiado; chaves por provedor salvas e removidas com DPAPI; textos em PT-BR/EN/ES/RU; console limpo.
- Memória e desempenho `0.10.0` validados no navegador em gateway isolado: cartão de qualidade com p50/p95, contagem de respostas e memória resumida; recomendação de preset com o modo `mock` fora do cálculo; aplicação da recomendação com toast e botão desabilitado; tabela de respostas recentes sem texto; limpeza de métricas; prévia e limpeza da memória do agente preservando o histórico; textos em PT-BR/EN/ES/RU; console limpo.
- Build portátil `0.10.0` gerado e executado: `/health` em `0.10.0`, UI empacotada com cartão de qualidade e rodapé `v0.10.0`, métricas e recomendação ativas, `COMO USAR.txt` com a seção de memória/desempenho, encerramento limpo e porta `4316` liberada. ZIP com 158.670.372 bytes e SHA-256 `434BE6AE0DDE4B4088AEA9AF47E123704A00F332CE3F4D33C0C9ED465E67E838`; os valores também ficam em `dist/SHA256SUMS.txt`.
- Teste real `0.10.0` com Ollama `qwen2.5:1.5b`: duas respostas medidas em ~3,3 s (p50) e ~6,3 s (p95), 14,4 tokens/s e 48 MB de RSS; as métricas registraram tokens e tempos sem guardar o texto.
- Build portátil `0.9.1` gerado e executado: `/health` em `0.9.1`, DPAPI ativo, migração do `secrets.json` v1 para v2, diagnóstico com caminho redigido, backup sem chaves, restauração com cópia de segurança, mensagem clara quando falta a chave da OpenAI, Ollama online e porta `4316` liberada no encerramento. ZIP com 158.657.440 bytes e SHA-256 `3138565D1F3EBAEB222104D36E640A55EC91DF17140B2B31A703EE0C8EDA1FE8`; os valores também ficam em `dist/SHA256SUMS.txt`.
- Teste real com Ollama e `qwen2.5:1.5b` em CPU (PC de teste com 8 GB): preset Equilibrado em ~2,8–3,2 s por turno, com 2 threads e sem segunda tentativa após a saída estruturada; preset Imersivo em ~2,4–5,6 s. O `qwen2.5:3b` foi mais coerente, mas levou ~8–13 s e usou ~2,1 GB, então ficou como opção para PCs com mais memória.
- Teste do adaptador OpenAI-compatível contra o endpoint `/v1` do Ollama local, sem chave.

## Limitações desta fase

- O TTS local funciona no Windows com uma voz pt-BR instalada; sem voz, a rota de voz devolve erro e a fala escrita continua. Não há STT, vozes do Player2, clonagem de voz ou áudio na nuvem. O Piper é opcional e não acompanha executável nem voz; o limite do JennyAI é 700 KB por áudio, e a reprodução no mod é de até 30 segundos.
- O instalador NSIS e o ZIP portátil são distribuídos sem assinatura de código; o SmartScreen pode avisar. O instalador é por usuário e preserva `%APPDATA%\Orbe Studio` na remoção.
- Windows é o alvo do MVP; Linux e macOS não foram testados.
- O gerenciador do Ollama só inicia e para o processo que ele mesmo abriu; um Ollama externo não é encerrado pelo app. Downloads, remoções, unload e benchmark usam a API do Ollama e precisam dele online; o binário do Ollama não acompanha o app.
- A Biblioteca 0.13 é um catálogo estático e curado. Ela não consulta preços, atualizações de modelo ou licenças em tempo real, e a recomendação usa RAM total, núcleos de CPU e VRAM detectada quando disponível; ela não mede o desempenho real da GPU.
- A lista de modelos instalados depende do Ollama estar online. Com ele offline, os cards mostram **Não confirmado** e não é possível atribuir um modelo pela biblioteca.
- Cada perfil guarda até 24 mensagens completas e um resumo extrativo local de até 1.000 caracteres; o resumo não é semântico nem editável manualmente, e falas muito antigas saem do resumo quando ele atinge o limite.
- As métricas ficam apenas em memória e são zeradas ao reiniciar o app; não há histórico de desempenho em disco nem comparação entre modelos ao longo do tempo.
- A recomendação de preset usa RAM total, núcleos e latência recente; a Biblioteca também considera a VRAM detectada, mas nenhuma recomendação troca o preset sozinha.
- Agentes em memória são recriados pelo mod após reiniciar o gateway; perfis e histórico continuam salvos.
- O modo Ollama depende da qualidade do modelo em seguir JSON e ferramentas. Modelos pequenos podem ignorar comandos; nesse caso a fala é mantida e o comando descartado.
- No chat de teste, o texto do streaming é uma prévia: ao final, o evento `done` substitui o parcial pela resposta já normalizada, e **Parar** descarta a parcial. A comparação de modelos é exclusiva do modo Ollama, roda um modelo por vez e não grava histórico; para nuvem, use o chat normal.
- O inspetor mostra o prompt, as mensagens e as ferramentas montados pelo gateway, não o payload bruto de cada provedor. Chaves de API nunca entram no inspetor.
- A interface tem quatro idiomas; textos novos precisam ser adicionados aos quatro dicionários e cobertos por `npm test`.
- Não há multiusuário, rate limit ou banco de dados. O foco é um jogador, uma máquina.
- Os provedores de nuvem são opcionais e dependem de serviço externo, internet, disponibilidade e cobrança do provedor. O modo local continua sendo o recomendado.
- No modo de nuvem, o modelo é global; o modelo por personagem vale apenas para o Ollama.
- O teste real do Gemini depende de uma chave de API e ainda não foi feito; os adaptadores OpenAI-compatível e Gemini foram validados com servidores falsos, e o OpenAI-compatível também contra o `/v1` do Ollama.
- No aplicativo desktop as chaves ficam em `secrets.json` criptografado com DPAPI; no modo standalone não há criptografia e o diagnóstico informa `plaintext`. O DPAPI não protege contra malware rodando como o mesmo usuário, e o arquivo não é portátil entre usuários/máquinas. Use chaves com limite de gastos e não compartilhe a pasta de dados.
- A aplicação de pacotes altera o prompt de identidade do agente, a frase curta, o preset/ajustes e as sugestões de conversa do perfil. Ela não altera o nome do NPC, o histórico, as relações, as cenas, as animações nem as regras do jogo, e pode ser revertida.
- Cada perfil guarda um pacote aplicado por vez. Aplicar outro pacote substitui o atual, mas o snapshot para reverter continua sendo o estado anterior ao primeiro pacote. As sugestões de conversa são limitadas a 12 prompts por perfil.
- O visualizador 3D lê `.bbmodel`, `.glb` e `.gltf`; `.blend` não é lido diretamente. A prévia não valida o modelo dentro do jogo nem substitui o Blockbench ou o Blender.
- O backup automático só roda enquanto o app está aberto; ele não é um serviço em segundo plano. As cópias ficam na pasta de dados e não substituem uma cópia externa.
- O catálogo Orbe Tools é curado e embutido no app. A aba Comunidade prepara envios locais e abre uma issue pública; ainda não há upload automático, contas, avaliações, moderação automatizada ou marketplace. O criador é responsável pelo que publica, e a inclusão no catálogo depende de curadoria manual.

## Próximas fases

- **Testes de nuvem reais:** validar de ponta a ponta Gemini e os serviços compatíveis com OpenAI quando houver chaves disponíveis; os adaptadores já estão cobertos por servidores falsos e o `/v1` do Ollama.
- **Visualizador 2.0 (0.19):** exportação de vídeo/GIF, comparação lado a lado e validação de escala diretamente no contexto do jogo.
- **Curadoria e envios da comunidade:** formulário público, script de validação e fluxo local implementados; a publicação continua manual e sem contas ou checkout.
- **Assinatura de código e atualizações automáticas (1.0):** assinar o instalador, reduzir avisos do SmartScreen e entregar atualizações com verificação de hash.
- Testes com Ollama real e modelos variados, incluindo comparação e streaming com modelos maiores.
- Teste real do Gemini e de outros serviços compatíveis com OpenAI (OpenRouter, Groq, DeepSeek, xAI, NVIDIA) quando houver chaves disponíveis.

## Solução de problemas

**A porta 4316 está em uso.** Feche a outra instância do Orbe Studio ou o gateway standalone. Se for intencional, o aplicativo tenta usar o gateway já em execução; caso contrário, mude `port` no `config.json`.

**O JennyAI diz que o Player2 está inacessível.** Confira se o gateway está rodando, se `baseUrl` termina em `/v1` e se o firewall não bloqueia o Node.

**O Ollama não aparece.** Na página Modelos, clique em **Iniciar Ollama**. Se ele não estiver instalado, baixe em `https://ollama.com/download/windows`; se já estiver aberto por fora, clique em **Atualizar**.

**O Ollama responde 404.** O modelo não está baixado; rode `ollama pull <modelo>` com o mesmo nome exibido no app.

**O provedor de nuvem diz que a chave é inválida.** Confira a chave, o endereço base e se o serviço escolhido usa o formato OpenAI. Cada atalho usa a própria variável (`OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `XAI_API_KEY`, `NVIDIA_API_KEY`, `CUSTOM_API_KEY` ou `GEMINI_API_KEY`). Chaves de ambiente não podem ser removidas pela interface; altere a variável e reinicie o app.

**A chave que salvei não é usada.** O endereço salvo decide o provedor: `https://api.groq.com/openai/v1` usa a chave do Groq, e um endereço local usa a chave **Personalizado**. Troque o atalho ou salve a chave no provedor correspondente. O diagnóstico mostra qual provedor está ativo, sem revelar a chave.

**O backup não inclui minhas chaves de API.** É intencional. Copie o `secrets.json` manualmente se quiser migrar as chaves; no aplicativo desktop ele é criptografado com DPAPI e só abre com o mesmo usuário do Windows. Em outra máquina, salve as chaves de novo pela interface.

**Restaurei um backup e os dados antigos sumiram.** A restauração substitui os dados atuais, mas cria antes `data/backups/pre-restore-<data>.json`. Para voltar, restaure esse arquivo pela mesma tela. Chaves de API não são restauradas.

**O aviso 18+ bloqueia o aplicativo.** Aceite o aviso para continuar. Se você recusou, a tela de bloqueio tem **Rever aviso**; depois do aceite, ele pode ser revisto ou revogado em **Configurações > Aviso 18+**.

**O Gemini não responde.** O modo de nuvem envia o texto para o Google; verifique a chave, a cota e a política de conteúdo. Para voltar ao modo local, selecione Ollama em **Configurações > Backend de IA**.

**As respostas demoram.** Use um modelo menor, escolha o preset Econômico ou reduza o contexto. A primeira geração costuma ser mais lenta porque o modelo é carregado.

**A voz não aparece ou mostra “Sem voz”.** O TTS usa o SAPI do Windows e precisa de uma voz pt-BR habilitada. Instale o pacote de idioma **Português (Brasil)** em Windows > Configurações > Hora e idioma > Idioma e região e confira em **Configurações > Voz local (TTS)**. Se você escolheu uma voz que foi removida, selecione **Automática (feminina pt-BR)**. O Piper só aparece como pronto se o executável e a voz estiverem configurados.

**O teste de voz não toca.** O áudio de teste é reproduzido pelo próprio painel; confira o volume do Windows e se o navegador/Electron não bloqueou o áudio. O JennyAI usa o mesmo gateway, mas reproduz o MP3 pelo mod.

**O JennyAI não fala as respostas.** Confira se `voiceId` está como `orbe` no `config/jennyai.json` e **não está vazio**; o mod não enfileira voz quando o campo está em branco, mesmo com o áudio ligado no menu H. Confira também se o gateway está na mesma porta e se a voz aparece como **Pronta** nas Configurações. O mod só reproduz áudio quando a resposta do gateway traz um MP3 válido; a fala escrita continua mesmo sem voz.

**O NPC some depois de reiniciar o aplicativo.** É esperado: o mod recebe `404` e cria outro NPC no próximo chat. O perfil e o histórico são reaproveitados.

**O modelo ignora ferramentas/animações.** Use `qwen2.5:3b` ou maior; o `1.5b` raramente chama ferramentas. O gateway normaliza os formatos mais comuns e adiciona um aceno seguro em cumprimentos/despedidas quando o modelo não pede nada. O JennyAI ainda pode desligar animações no menu H. O gateway nunca executa um comando fora da lista permitida.

**O arquivo `.orbe` não importa.** Confira `format: "orbe-pack"`, `schemaVersion: 1`, o nome do pacote e pelo menos uma persona, prompt ou preset. A prévia de importação lista os erros e avisos; imagens precisam ser PNG, JPEG, WEBP ou GIF e respeitar os limites de tamanho.

**O Orbe Tools não mostra pacotes.** O catálogo vem embutido no aplicativo; confira se a pasta `app/catalog` existe no build e se `catalog.json` usa `format: "orbe-tools"` e `schemaVersion: 1`. O restante do estúdio continua funcionando mesmo se o catálogo falhar.

**Onde ficam os pacotes do Creator Studio?** Em `%APPDATA%\Orbe Studio\data\packs`, um arquivo `.orbe` por pacote. O backup pela interface já inclui os pacotes; para uma cópia completa, copie a pasta de dados com o app fechado.

**O visualizador não abre meu `.blend`.** O suporte direto a `.blend` não está no escopo. Exporte o modelo para `.glb` ou `.gltf` no Blender e abra o arquivo exportado.

**A GPU não aparece na Biblioteca.** A detecção tenta `nvidia-smi`, o registro de drivers do Windows e, no macOS, `system_profiler`. Se o adaptador não expõe VRAM, a recomendação continua usando RAM e CPU. O resultado fica em cache por 10 minutos; use **Atualizar** na Biblioteca para tentar de novo.

**O instalador foi bloqueado pelo SmartScreen.** A 1.1.0 ainda não tem assinatura de código. Confira a origem e o SHA-256 publicado na release; se o hash bater, use **Mais informações > Executar assim mesmo**. A assinatura via SignPath está planejada para as próximas releases.

## Licença

O código do Orbe Studio está sob a licença MIT; consulte [`LICENSE`](LICENSE). Autor: DuckGuy594.

O TTS usa [`wasm-media-encoders`](https://github.com/arseneyr/wasm-media-encoders) (MIT), que incorpora uma compilação WebAssembly do encoder **LAME** (LGPL 2.1). O texto da licença LGPL, o aviso do wrapper MIT e a atribuição do `@swc/helpers` (Apache 2.0) estão em [`THIRD-PARTY-NOTICES.txt`](THIRD-PARTY-NOTICES.txt). O código-fonte do LAME está em <https://lame.sourceforge.io/> e o da compilação WebAssembly no repositório do wrapper.

O visualizador 3D usa [`three.js`](https://github.com/mrdoob/three.js) 0.185.1 e [`three-blockbench`](https://github.com/Hoodgail/three-blockbench) 0.1.0, ambos MIT. Os avisos completos também estão em [`THIRD-PARTY-NOTICES.txt`](THIRD-PARTY-NOTICES.txt).

“Player2” é marca de seus respectivos donos; este projeto não usa nem redistribui código ou conteúdo deles. O Electron e o Chromium têm licenças próprias (MIT/BSD e componentes de terceiros); ao distribuir um instalador, inclua os avisos de terceiros correspondentes.
