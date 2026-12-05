# Orbe Studio — produto e roadmap

Documento interno de planejamento. O README descreve o uso; este arquivo registra decisões e o que falta.

## Visão

Um estúdio desktop local, gratuito e sem conta que substitui o backend do Player2 para o JennyAI:

- escolhe o modelo de IA por personagem;
- ajusta contexto, tamanho da resposta, criatividade e uso de CPU/GPU;
- guarda perfis, configurações e histórico;
- fala o mesmo protocolo HTTP que o mod já usa, sem alterar o jogo;
- mostra recursos locais (tempo, tokens, memória) em vez de créditos.

O jogo continua dono das regras: consentimento, animações, relacionamento, rotina e validação server-side. O app só gera diálogo.

## Decisões fechadas

1. **Janela própria desde o começo**, com Electron 45.5.0. Windows primeiro; Linux/macOS depois.
2. **UI local servida pelo gateway em processo**, sem build e sem framework no MVP.
3. **O Ollama executa; o app gerencia.** Desde a 0.18.0, o Orbe Studio lista, seleciona e atribui modelos, inicia/para o processo que ele mesmo abriu, baixa e remove modelos com progresso, mostra disco, descarrega da memória, mede desempenho e controla o `keep_alive`. O binário do Ollama continua separado e um processo externo não é morto pelo app.
4. **Potência por presets + avançado**, não um único slider.
5. **Um jogador, uma máquina.** Sem contas, telemetria, multiusuário ou economia de tokens. Provedores de nuvem com chave do usuário existem desde a 0.4.0 como opção avançada, desligada por padrão; o Ollama continua sendo o recomendado.
6. **Sem código, asset ou voz do Player2.** Implementação independente do protocolo.
7. **Repo SFW.** Conteúdo adulto é responsabilidade do usuário local.
8. **TTS local desde a 0.11.0.** O padrão é o SAPI do Windows com voz feminina pt-BR, offline e sem custo; o Piper é opcional e não acompanha binário nem voz. No JennyAI, `voiceId` `orbe` liga a voz e o campo vazio desliga; para a voz funcionar, o campo não pode ficar em branco.
9. **Instalador Windows desde a 0.15.0.** O NSIS por usuário cria atalhos e preserva os dados na remoção; o ZIP portátil continua disponível. A assinatura de código fica para a 1.0.
10. **Marca neutra Orbe.** O guarda-chuva é **Orbe**; o app desktop é **Orbe Studio**; o hub comunitário será **Orbe Tools**. O addon e o mod id continuam **JennyAI** por compatibilidade. O nome do app não usa “Player2”.
11. **Dados migram sozinhos.** A 0.6.0 copia `%APPDATA%\JennyAI Local\data` para `%APPDATA%\Orbe Studio\data` somente quando a pasta nova está vazia; em caso de falha, continua na pasta antiga.
12. **Conteúdo é declarativo.** Pacotes `.orbe` (schema v2, com v1 aceito e normalizado) contêm apenas personas, prompts, **content skills**, presets e imagens; nenhum campo vira código, script ou chamada arbitrária. Skills são texto de orientação de tom, estilo ou lore e entram no prompt em um bloco fixo que mantém as regras do jogo, ferramentas, consentimento, relações e cenas acima. A biblioteca fica em `data/packs`, com validação no servidor, limites de tamanho e importação com substituição explícita.
13. **Publicação gratuita primeiro.** O Orbe Tools começa como catálogo gratuito e curado. Contas, avaliações, checkout e marketplace pago ficam para depois de base legal, moderação e verificação de idade.
14. **Catálogo embutido e curado.** O Orbe Tools não baixa conteúdo remoto: os pacotes acompanham o app, passam pela validação `.orbe` e são instalados na biblioteca local. A aba Comunidade prepara o envio localmente e abre uma issue pública; o conteúdo só entra depois de curadoria manual.
15. **Creator 2.0 na 0.12.0.** O schema v2 adiciona `kind` informativo e skills declarativas, com busca e filtro por tipo na biblioteca. A curadoria offline ganha o **Ateliê de Estilo** (PT-BR, cinco skills). O limite combinado de persona + skills é 8.000 caracteres, verificado antes de qualquer alteração no perfil.
16. **Biblioteca SFW na 0.13.0.** O catálogo é estático e curado. A recomendação usa RAM total, núcleos de CPU e, desde a 0.15.0, VRAM detectada quando disponível, com quatro presets. O Ollama continua sendo o único responsável por executar modelos; desde a 0.18.0, o app pode pedir download e remoção pela API local do Ollama, com progresso e confirmação.
17. **Próximas fases.** A 0.14 adicionou exportações somente leitura do diagnóstico e do catálogo; a 0.15 adicionou visualizador 3D, tema claro/escuro, backup automático, GPU/VRAM e instalador; a 0.16 adiciona painel de saúde, teste de conexão, última chamada do addon, verificação manual de atualizações, paleta de comandos, logs completos e pacote de suporte; a 0.16.1 adicionou o Backup 2.0 com prévia e restauração seletiva; a 0.17 adicionou o console de chat 2.0 com streaming, parar/regenerar, cópia, inspetor e comparação de modelos, e a 0.17.1 corrigiu o falso positivo de enchimento do "Então vamos lá..."; a 0.18 adicionou o gerenciador do Ollama, o idioma da interface automático pelo sistema e os testes de nuvem possíveis sem chave real; a 0.19 adicionou o visualizador 2.0; a 1.0 estabiliza formato, assinatura, atualização automática e distribuição. Contas, conteúdo adulto, verificação de idade e marketplace continuam fora até haver base legal, moderação e financiamento.

## O que existe em 0.6.0

- Marca **Orbe Studio** no app, janela, ícone, favicon, traduções e build; o addon continua JennyAI.
- Migração automática dos dados da pasta antiga, com backup implícito e fallback sem perda de perfis ou chaves.
- Janela Electron com título customizado, ícone, tamanho restaurado e encerramento limpo.
- Gateway HTTP com `spawn`, `chat`, `responses`, `kill` e `health`; o TTS respondia `501` até a 0.11.0.
- Stream NDJSON, `200` imediato no chat, fila por NPC e token opcional.
- Modos `mock`, `ollama`, `openai` (compatível) e `gemini`; o modo local é o padrão recomendado.
- Provedores de nuvem opcionais, com aviso de privacidade/custo, chave mascarada e teste de conexão.
- Atalhos de provedor dentro do modo OpenAI-compatível: OpenAI, OpenRouter, Groq, DeepSeek, xAI (Grok), NVIDIA NIM (Nemotron) e Personalizado. O atalho preenche URL/modelo e não cria adaptador novo.
- Sugestões de modelos locais de outras famílias na página Modelos: `deepseek-r1:1.5b` e `nemotron-mini`.
- Chaves em `secrets.json`, separadas dos perfis, ou em variáveis de ambiente.
- Perfis persistentes para Jenny, Mika, Lucy, Bia, Slime Girl e Galath + NPCs personalizados.
- Modelo, preset e overrides por personagem; preset inicial para perfis novos. Na nuvem, o modelo é global.
- Histórico de até 24 mensagens por perfil, com limpeza individual ou total.
- Páginas Visão geral, Agentes, Modelos, Potência, Conversa e Configurações.
- Interface em português do Brasil, inglês, espanhol e russo, com idioma persistido.
- Conversa de teste usando o histórico e o system prompt reais do perfil; o prompt inicial acompanha o idioma.
- API da interface com header `x-orbe-ui`; o antigo `x-jennyai-ui` continua aceito.
- 49 testes automatizados, smoke test e script de captura visual em quatro idiomas.
- Build portátil em ZIP para Windows x64, com ícone, metadados, `COMO USAR.txt` e SHA-256.
- Validação real com Ollama `qwen2.5:1.5b` e `qwen2.5:3b` em CPU; adaptador OpenAI-compatível validado contra o `/v1` do Ollama.
- Documentação de uso, configuração, rotas e solução de problemas.

## O que existe em 0.7.0

- Página **Criador** com biblioteca local de pacotes `.orbe`.
- Formato aberto `orbe-pack`, schema v1, com metadados, capa, personas, prompts, presets e mídia embutida.
- Validação e normalização no servidor: campos desconhecidos são ignorados com aviso; nada é executado.
- Limites: 30 personas, 50 prompts, 20 presets, 10 imagens; capa de 256 KB, imagem de 1,5 MB e total de 3 MB.
- Apenas PNG, JPEG, WEBP e GIF; assinatura do arquivo é conferida, não só o MIME declarado.
- Criar, editar, importar, exportar e excluir pacotes pela interface, com prévia de importação, erros e avisos.
- Exportação real `.orbe` com `Content-Disposition`; importação não sobrescreve sem confirmação.
- Capa opcional com prévia e limites próprios.
- Rotas `/api/packs`, `/api/packs/validate`, `/api/packs/import`, `/api/packs/{id}` e `/api/packs/{id}/export`.
- 63 testes automatizados, incluindo 11 testes unitários de pacotes e 3 testes de API de pacotes.
- Traduções EN/ES/RU para todas as novas telas e mensagens.
- Build portátil `0.7.0` e validação da UI no navegador com console limpo.

O Creator Studio ainda é uma biblioteca: não aplica pacotes aos perfis do jogo nem altera o system prompt de agentes.

## O que existe em 0.8.0

- Página **Orbe Tools** com catálogo gratuito e curado de pacotes `.orbe`.
- Catálogo embutido no aplicativo e offline: `app/catalog/catalog.json` aponta para arquivos em `app/catalog/packs/`.
- Três pacotes iniciais: **Luna** (PT-BR), **Mira** (EN) e **Nova** (multi), com capas próprias.
- Instalação direta na biblioteca do Criador, com detalhes do pacote, licença, idioma, tamanho e conteúdo.
- Comparação de versões: instalado, atualização disponível e versão local mais nova.
- Substituição explícita antes de atualizar ou reinstalar; exclusão no Criador reflete no catálogo.
- Manifesto validado no servidor, caminhos confinados à pasta do catálogo e capas servidas por rota somente leitura.
- Rotas `/api/tools`, `/api/tools/install` e `/api/tools/{id}/cover`.
- 67 testes automatizados, incluindo 3 testes unitários do catálogo e 1 teste de API do Orbe Tools.
- Traduções EN/ES/RU para todas as novas telas e mensagens.
- Validação da UI no navegador com console limpo.

O Orbe Tools ainda não recebe envio da comunidade. A aplicação de pacotes aos perfis chegou na 0.9.0; a curadoria de envios fica para a próxima fase.

## O que existe em 0.9.0

- Aplicação de pacotes `.orbe` aos perfis do JennyAI: persona, preset e prompts escolhidos individualmente.
- Prévia na interface: prompt da persona, ajustes do preset e prompts que virarão sugestões de conversa.
- Confirmação explícita; nada muda até clicar em **Aplicar ao perfil**.
- A persona substitui apenas a identidade do agente; protocolo, ferramentas e regras do jogo continuam ativos.
- O preset define potência e overrides; os prompts viram sugestões na aba Conversa, até 12 por perfil.
- Nome, histórico, relações, cenas, animações e regras do jogo não mudam.
- Snapshot anterior guardado no perfil; **Reverter pacote** disponível em Agentes, Conversa e configuração do agente.
- A segunda aplicação mantém o snapshot original; reverter volta ao estado anterior ao primeiro pacote.
- Rotas `POST /api/packs/{id}/apply` e `POST /api/profiles/{id}/revert-pack`, com sincronização dos agentes ativos.
- 71 testes automatizados, incluindo 3 testes unitários de aplicação/reversão e cobertura de API e prompt de agentes.
- Textos em PT-BR/EN/ES/RU e validação no navegador com console limpo.

## O que existe em 0.9.1

- **Aviso 18+ de primeiro uso:** aceite obrigatório, versão e data registradas em `profiles.json`; recusar bloqueia a interface. É posicionamento e termo de uso, não verificação de identidade.
- **Backup/restauração:** JSON `orbe-backup` schema 1 com perfis, histórico, configurações e pacotes. Chaves de API não entram. Restaurar valida tudo antes, cria `data/backups/pre-restore-<data>.json` e substitui os dados.
- **Diagnóstico:** relatório `orbe-diagnostics` com versão, modo, sistema, memória, contagens, estado da criptografia e logs recentes; caminhos do usuário e padrões de chave/token são redigidos.
- **Chaves por provedor:** OpenAI, OpenRouter, Groq, DeepSeek, xAI, NVIDIA, Personalizado e Gemini têm chaves separadas. O endereço salvo decide qual chave é enviada; migrar de um serviço não reutiliza a chave de outro.
- **DPAPI:** no app Electron, `safeStorage` criptografa o `secrets.json` e vincula o arquivo ao usuário do Windows. Sem DPAPI (standalone), o arquivo fica em texto puro com permissão restrita e o estado é informado no diagnóstico; um arquivo criptografado nunca é rebaixado sem a chave.
- **Formato v2 do `secrets.json`:** `{ format, version, encryption, secrets }`; o formato v1 é migrado automaticamente e a chave antiga é copiada para o provedor do endereço salvo.
- Rotas `GET /api/backup`, `POST /api/restore` e `GET /api/diagnostics`.
- 81 testes automatizados, incluindo DPAPI falso, falha de criptografia, migração v1→v2, chave por provedor, backup/restauração, cópia de segurança, diagnóstico redigido e aviso 18+.
- Textos em PT-BR/EN/ES/RU.
- Build portátil validado: `/health` em `0.9.1`, DPAPI ativo, backup sem chaves, restauração com `pre-restore`, diagnóstico redigido e console limpo. ZIP com 158.657.440 bytes e SHA-256 `3138565D1F3EBAEB222104D36E640A55EC91DF17140B2B31A703EE0C8EDA1FE8`.

## O que existe em 0.10.0

- **Memória resumida:** quando o histórico passa de 24 mensagens, as mais antigas são dobradas em um resumo extrativo local de até 1.000 caracteres; as 16 mais recentes continuam completas.
- O resumo usa apenas as falas, sem chamada extra ao modelo e sem inventar fatos; mensagens do chat de teste não entram na memória do jogo.
- O resumo é injetado no prompt como contexto (nunca como instrução) e pode ser limpo separadamente, sem apagar o histórico recente.
- **Métricas locais:** anel de 60 amostras com latência p50/p95, tokens/s, tempo de carga, tentativas, RSS e heap; nenhum texto de conversa é guardado.
- As métricas ficam apenas em memória e são zeradas ao reiniciar; o modo `mock` é medido, mas fica fora da recomendação.
- **Recomendação de preset:** conservadora e consultiva, baseada em RAM total, núcleos e latência recente. O usuário aplica com um clique; nada muda sozinho.
- Rotas `GET/DELETE /api/metrics` e `GET/DELETE /api/profiles/{id}/memory`; diagnóstico ganhou `performance` e `storage.memoryTurns`.
- Cartão de qualidade na Visão geral, recomendação e tabela de respostas recentes na Potência, memória na configuração do agente.
- 85 testes automatizados, incluindo dobra do histórico, limite do resumo, injeção no agente, limpeza, percentis, tokens/s, recomendação e ausência de texto nas métricas.
- Textos em PT-BR/EN/ES/RU; validação da UI em gateway isolado com console limpo.
- Build portátil validado: `/health` em `0.10.0`, UI empacotada com cartão de qualidade e rodapé `v0.10.0`, encerramento limpo e porta `4316` liberada. ZIP com 158.670.372 bytes e SHA-256 `434BE6AE0DDE4B4088AEA9AF47E123704A00F332CE3F4D33C0C9ED465E67E838`.

## O que existe em 0.11.0

- **Voz local em PT-BR:** `/v1/tts/speak` sintetiza no próprio PC e devolve `data` como data URI `audio/mpeg`, no mesmo contrato do Player2; o JennyAI reproduz o MP3.
- **Padrão Windows SAPI:** escolhe automaticamente uma voz feminina pt-BR instalada. Na máquina de teste, **Microsoft Maria Desktop** foi selecionada e validada (6,2 s de fala, 49.946 bytes de MP3).
- **Piper opcional:** não acompanha executável, voz nem espeak-ng; só entra quando o usuário informa `tts.piperPath`, `tts.voicePath` e, se preciso, `tts.espeakData`.
- **Configurações > Voz local (TTS):** ativar/desativar, escolher mecanismo (`auto`, `sapi`, `piper`, `none`), escolher entre as vozes pt-BR instaladas e testar o áudio. O teste salva a voz antes de gerar a amostra.
- **Estados claros:** `Pronta`, `Desativada`, `Sem voz`, `Piper não configurado` e `A voz escolhida não está instalada no Windows` (`voice_not_found`). Vozes não pt-BR não aparecem na lista.
- **MP3 sem binário externo:** o WAV do SAPI/Piper é convertido com `wasm-media-encoders` (MIT) e o encoder LAME em WebAssembly (LGPL 2.1), a 64 kbps mono. Não há ffmpeg nem LAME externo.
- **Limites e privacidade:** texto limpo e limitado a 600 caracteres; o áudio precisa caber nos 700 KB por fala do JennyAI (o mod reproduz até 30 s). A síntese é local, o texto não é gravado e não vaza em mensagens de erro.
- **CSP ajustada:** `media-src 'self' data:` permite o teste de áudio na interface sem liberar mídia externa.
- **Persistência:** preferências de voz em `profiles.json`; padrões em `config.json`/`config.example.json` e variáveis `TTS_*`. O app empacotado inclui as dependências de runtime e os avisos de terceiros.
- **Testes:** 98 testes automatizados, incluindo limpeza de texto, WAV inválido, seleção de voz, filtro pt-BR, voz configurada ausente, TTS desativado, ausência de voz, timeout, falha sem vazar texto, Piper com caminho falso, rotas e CSP.
- **Contrato real do addon:** a classe `Player2Client` do `jennyai-2.2.0.jar` chamou `/v1/tts/speak` com `voice_ids: ["orbe"]` e decodificou 48.901 bytes de MP3 (cabeçalho `FFF3`) do campo `data`; o JLayer embutido decodificou 234 frames (134.784 amostras).
- Textos em PT-BR/EN/ES/RU; UI validada no navegador com Maria selecionada, teste de áudio reproduzido e console limpo.
- Build portátil validado: `/health` em `0.11.0`, voz pronta no app empacotado, MP3 de 49.946 bytes em `/api/tts/test`, `/v1/tts/speak` com o campo `data` e MP3 válido, teste de áudio na UI sem erros no console e porta liberada no encerramento. ZIP com 160.111.342 bytes e SHA-256 `C1B19936D763F6100574F1DE85343D15B76602795DFE4472F9EFE17475F53E0E`.

## O que existe em 0.12.0

- **Creator 2.0:** schema v2 do `.orbe` com **content skills** declarativas, além de personas, prompts, presets e mídia. Pacotes v1 continuam importáveis e são normalizados para v2.
- **Tipo de pacote:** `kind` informativo (`mixed`, `persona`, `prompt`, `style`, `preset`) usado nos cards, no editor e nos filtros do Criador.
- **Skills:** até 20 por pacote, com nome, descrição, instrução de até 4.000 caracteres, tags e idioma. Nada é executado; a skill é texto de orientação.
- **Aplicação segura:** as skills escolhidas entram em um bloco fixo no prompt, com aviso de que regras do jogo, ferramentas, consentimento, relações e cenas continuam acima. Sem persona, o bloco é anexado ao prompt atual; o snapshot e a reversão continuam funcionando.
- **Limite combinado:** persona + skills precisa caber nos 8.000 caracteres do prompt do perfil; se passar, a aplicação é recusada antes de alterar qualquer coisa.
- **Biblioteca:** busca por nome, autor ou tag, filtro por tipo, contador de resultados e editor com seção de skills.
- **Curadoria offline:** o Orbe Tools ganhou **Ateliê de Estilo** (PT-BR, tipo `style`, cinco skills de tom e ritmo), sem mídia e sem dependência de rede.
- **Compatibilidade:** exportação, backup/restauração e catálogo preservam `kind`, `skills` e `skillCount`; o contrato HTTP do JennyAI não mudou.
- **Testes:** 103 testes automatizados, incluindo validação v1/v2, tipo inválido, skill sem instrução, pacote só com skills, aplicação de skills com e sem persona, reversão, catálogo com skills e paridade das traduções.
- **UI validada:** catálogo com quatro pacotes, filtros, editor v2, aplicação em Jenny, contador **5 skills**, reversão, edição/salvamento e textos em inglês; console limpo.
- Textos em PT-BR/EN/ES/RU.
- Build portátil validado em pasta de dados isolada: `/health` em `0.12.0`, schema 2 com cinco tipos, catálogo com quatro pacotes e o **Ateliê de Estilo** (cinco skills), UI empacotada instalando/filtrando/editando/aplicando/revertendo as skills, rodapé `v0.12.0`, console limpo e porta `4399` liberada no encerramento. ZIP com 160.119.421 bytes e SHA-256 `46BABFB01DF8D2809FEB2510120A98CB4DDE59126EE9510E05822681F8A09093`.

## O que existe em 0.13.0

- **Biblioteca SFW:** catálogo estático e curado com 10 modelos que rodam no Ollama, com família, parâmetros, tamanho, RAM mínima, contexto, licença, idiomas, link oficial e comando `ollama pull` copiável.
- **Quatro presets por hardware:** Leve, Equilibrado, Criativo e Imersivo, construídos sobre os presets existentes. Aplicar um preset altera apenas potência e overrides do perfil; persona, histórico, relações, cenas e regras do jogo não mudam.
- **Recomendação conservadora:** faixas por RAM total (menos de 8 GB, 8–15 GB, 16–31 GB e 32 GB ou mais), com núcleos de CPU no cartão de hardware. VRAM e desempenho real de GPU ainda não entram no cálculo.
- **Estado real do Ollama:** a página consulta `/api/tags`, marca **Instalado** quando o modelo existe, mostra **Não confirmado** quando o Ollama está offline e mantém um aviso claro em vez de afirmar que o modelo não existe.
- **Sem downloads pelo app:** o Orbe Studio não baixa nem remove modelos. O usuário copia o comando e usa o terminal; o Ollama continua sendo o único responsável por download e execução.
- **Integração com o resto do app:** modelo padrão, atribuição por agente, cópia de comando e aplicação de preset usam as mesmas rotas e perfis já existentes. Nenhum contrato do JennyAI mudou.
- **Interface e i18n:** nova página **Biblioteca** com cards de modelo, recomendação para este PC, seletor de perfil e presets; textos em PT-BR/EN/ES/RU e captura de tela atualizada.
- **Correção de acentos:** taglines padrão gravadas por versões antigas com `U+FFFD` são restauradas no carregamento, inclusive em backups e na tagline anterior de pacotes aplicados. A comparação é conservadora e não altera taglines personalizadas; o histórico é preservado.
- **Animações e ferramentas:** o gateway normaliza chamadas `{name, arguments}`, argumentos soltos, wrappers `function` e a ferramenta como chave; a dica de animação fica no fim do prompt e no idioma da personagem; cumprimentos/despedidas sem comando recebem um aceno seguro (`wave`/`wave_idle`) quando a personagem tem a animação. Pedidos explícitos de acenar, dançar ou comemorar também recebem animação (`wave`, `fortnite` ou `fhappy`), e negações como “não dance” ou “para de dançar” são respeitadas. O `qwen2.5:3b` anima com contexto; o `1.5b` raramente chama ferramentas.
- **Desempenho medido em CPU:** em um PC de teste com 8 GB, `qwen2.5:1.5b` levou cerca de 22 s na primeira resposta e 4,8 s na segunda; `qwen2.5:3b` levou cerca de 44 s e 8,2 s. A diferença vem do carregamento do modelo e do processamento inicial do prompt; o cache do Ollama acelera as respostas seguintes.
- **Testes:** 138 testes automatizados na 0.13.0, incluindo catálogo único e SFW, presets válidos, faixas de hardware, recomendação determinística, detecção de modelo instalado, rota `GET /api/library`, reparo de taglines antigas, persistência de acentos no histórico, normalização de chamadas de animação, fallback de cumprimento/despedida, pedidos explícitos de aceno/dança/comemoração com proteção contra negação, posição/idioma da dica de animação, identidade do jogador no prompt, correção de onda para dança com histórico, alinhamento de `spoken_text`, corte em duas frases, retries de recusa/desvio/pergunta/despedida, resposta direta a perguntas de sim/não e supressão de mensagens idênticas pendentes. A 0.14.0 chegou a 140 testes com as exportações somente leitura.
- **Qualidade de resposta:** o prompt ganhou regras de especificidade e o nudge final repete a última mensagem; o pós-processamento corta falas em duas frases, remove auto-vocativo, alinha `spoken_text` e faz uma segunda tentativa quando a resposta é vazia, template, exemplo copiado, repetição, recusa, desvio de curiosidade, pergunta respondida com outra pergunta ou despedida fora de contexto. Perguntas de sim/não aceitam “Sim!”/“Não” sem retry; pedidos explícitos de gesto não pagam retry genérico.
- **Animação validada com Ollama real:** o gateway devolveu `play_animation` para cumprimento, despedida, pedido explícito e momento alegre com `qwen2.5:3b`; o fallback cobriu cumprimento/despedida quando o modelo não pediu comando. Com `qwen2.5:1.5b`, o modelo não chamou ferramentas nem com instrução explícita.
- **UI validada:** captura com Ollama falso mostrou o guia inicial após o aviso 18+, o botão `?`, 10 modelos, 4 presets, instalado, recomendação, nomes completos, linha de estado atual, confirmação ao aplicar o **Leve** e ao restaurar o **Equilibrado**, com a navegação voltando ao topo.
- **Build portátil validado:** `/health` em `0.13.0`, `/api/library` com 10 modelos/4 presets e recomendação `qwen2.5-3b/equilibrado`, `/api/status` em `0.13.0`, `/ui/` com o botão de ajuda, encerramento limpo e porta `4399` liberada. O build também foi aberto com um `profiles.json` contendo quatro taglines corrompidas e reparou os acentos sem perder o histórico. O tamanho e o SHA-256 finais ficam em `dist/SHA256SUMS.txt`; como o roadmap é copiado para dentro do ZIP, o hash autoritativo é sempre o do arquivo publicado.
- **Addon 2.2.1:** `pt_pt` e variantes regionais de espanhol adicionadas; os 72 `.class` são byte-idênticos aos da 2.2.0. SHA-256 `EFC02E6AC3C211E2CDCCCA178E94AF9B9213562CB07405C3093FC936D25BE5BE`.
- **Documentação:** README, este roadmap e o `COMO USAR.txt` do pacote portátil descrevem a biblioteca, os limites da recomendação, o fluxo sem download automático e a diferença entre a primeira resposta e as seguintes.

## O que existe em 0.14.0

- **Exportação de diagnóstico:** `GET /api/diagnostics/export` baixa o mesmo payload redigido de `/api/diagnostics` em JSON, com `Content-Disposition` e carimbo de data. Caminhos do usuário, chaves e tokens continuam fora do arquivo.
- **Exportação de catálogo:** `GET /api/catalog/export` baixa um JSON `orbe-catalog` schema 1 com a biblioteca SFW (modelos, presets e recomendação), o catálogo Orbe Tools (versões, licenças, tamanhos, contagens e SHA-256) e os metadados dos pacotes instalados. Capas entram apenas como `hasCover`, nunca como data URI.
- **Somente leitura:** as duas rotas são `GET`, exigem o cabeçalho da interface e não alteram perfis, histórico, relações, cenas, animações, pacotes ou configurações. Não há novo contrato de gameplay.
- **UI:** as Configurações ganharam **Baixar relatório** ao lado de **Copiar relatório**, e o Orbe Tools ganhou **Baixar catálogo**. As mensagens de sucesso e erro estão nos quatro idiomas. Os textos explicativos e os botões de ação das Configurações também receberam espaçamento consistente.
- **Testes:** 140 testes automatizados, incluindo download do diagnóstico redigido, conteúdo do catálogo, ausência de capas em data URI, ausência de caminhos/chaves e rejeição de métodos diferentes de `GET`.
- **Compatibilidade:** o contrato `/v1/*` do JennyAI não mudou; o addon 2.2.1 continua usando o mesmo gateway.
- **Build portátil validado:** ZIP com 160.152.865 bytes e SHA-256 `FB9B6CEE9601234874255FED5475D1375D4D2553EFCFB4EF0630C7160DD990E6`. Em pasta de dados isolada e porta `4401`, `/health` respondeu `0.14.0`, `/api/diagnostics/export` e `/api/catalog/export` responderam `200` com `Content-Disposition`, o catálogo trouxe 10 modelos, 4 presets e 4 pacotes do Orbe Tools sem capas em data URI, `/ui/` respondeu `200` e a porta foi liberada no encerramento.

## O que existe em 0.15.0

- **Visualizador 3D local:** página **Modelos 3D** para projetos `.bbmodel` do Blockbench e arquivos `.glb`/`.gltf` exportados do Blender, com animações, estatísticas, checklist Minecraft/GeckoLib, exportação GLB, captura PNG e até 12 recentes no IndexedDB. Os arquivos não saem do PC.
- **Tema claro/escuro:** preferência persistida em `profiles.json`, aplicada no boot e sincronizada com a barra de título do Electron; o tema escuro continua sendo o padrão.
- **Backup automático:** cópias locais a cada 24 horas por padrão, com retenção de 7, rotação e botão **Fazer backup agora**. O arquivo continua sem chaves de API.
- **GPU/VRAM:** detecção local por `nvidia-smi`, registro do Windows ou `system_profiler`, com cache de 10 minutos. A VRAM limita a recomendação da Biblioteca para baixo e o motivo `gpu_vram` aparece na interface.
- **Instalador Windows:** NSIS x64 por usuário, com atalhos, escolha de pasta e remoção que preserva `%APPDATA%\Orbe Studio`. O ZIP portátil continua sendo gerado.
- **Testes:** 145 testes automatizados no app, incluindo tema, backup automático, recomendação com VRAM e as exportações da 0.14.0.

## O que existe em 0.16.0

- **Painel de saúde:** checklist local na Visão geral com gateway, backend, modelo, última chamada do addon e backup automático. Cada item aponta para a página onde pode ser resolvido; o cartão mostra quantos itens estão prontos.
- **Teste de conexão:** `POST /api/connection/test` testa o backend ativo e devolve modo, provedor, modelo, tempo de resposta, erro e a última chamada do addon. A interface mostra o resultado no próprio cartão.
- **Última chamada do addon:** o servidor mantém `client` em memória (`lastSeenAt`, `lastRoute`, `lastGame`, `lastUserAgent`, `requests`) e o atualiza em `responses`, `spawn`, `chat`, `kill` e `tts`. A Visão geral mostra o cartão de conexão e atualiza sozinha a cada 12 segundos.
- **Atualizações manuais:** `GET /api/update-check` consulta a release mais recente no GitHub pelo gateway, com cache de 10 minutos, e extrai a versão do app do nome/corpo do release. A interface mostra banner quando há versão nova e um cartão em Configurações; nada é baixado ou instalado.
- **Logs completos:** modal com até 300 eventos, filtro por informação/aviso/erro, cópia e download em `.txt`; `/api/logs` aceita `limit` de 1 a 500 e devolve `total`.
- **Pacote de suporte:** `GET /api/support` baixa um JSON `orbe-support` com versão, cliente, diagnóstico redigido e logs recentes; chaves e caminhos do usuário não entram.
- **Paleta de comandos:** `Ctrl+K` ou o botão **Pesquisar** abre uma busca por páginas e ações, com setas, Enter e Esc. Funciona offline e usa os mesmos handlers da interface.
- **Testes:** 151 testes automatizados no app, incluindo rastreamento do cliente, teste de conexão em modo teste, comparação de versões do release, pacote de suporte, limite/total de logs e paridade das novas traduções.
- **Build portátil:** ZIP com 160.455.824 bytes e SHA-256 `BA546B46103DFB0D363CB97749555AB0EDC69B91C5D34994BBB20D47F1421186`; smoke em pasta isolada e porta `4402` confirmou `/health` em `0.16.0`, `/ui/` com a paleta, teste de conexão `ok` e pacote de suporte com `Content-Disposition`.
- **Instalador:** setup com 122.480.983 bytes e SHA-256 `12F8264FE442B767211BF6F81721B95D4FFCE3AB4EF04BF5C515CD0FB3385DDF`; instalação e desinstalação silenciosas preservaram um marcador em `%APPDATA%\Orbe Studio`.

## O que existe em 0.16.1

- **Prévia de restauração:** `POST /api/backup/preview` aceita o objeto do backup ou o nome validado de um arquivo `auto-backup-*.json` e devolve data, versão, contagens e listas de perfis/pacotes sem alterar os dados.
- **Restauração seletiva:** `POST /api/restore` aceita `sections` (`profiles`, `history`, `settings`, `packs`). As seções desmarcadas permanecem intactas; `profiles` cobre persona, prompt, preset e memória, enquanto `history` cobre apenas as mensagens e só se aplica a perfis existentes.
- **Restauração por arquivo:** a interface lê um `.json` local, valida no servidor e mostra a mesma prévia antes de aplicar. O caminho por nome rejeita travessia de diretório e só lê a pasta de backups automáticos.
- **Pasta de backups:** botão **Abrir pasta de backups** no modal e nas Configurações; no Electron usa IPC, no navegador copia o caminho.
- **Segurança:** toda restauração cria uma cópia `pre-restore-*.json`; chaves de API continuam fora do backup e as seções ausentes não apagam dados atuais.
- **Testes:** 155 testes automatizados, incluindo prévia sem mutação, restauração por nome, rejeição de travessia, restauração seletiva e merge unitário.
- **Interface:** modal com fontes de backup, estatísticas, lista de personagens/pacotes, quatro alternadores, estado de ocupado, avisos e suporte a tema claro e telas pequenas.
- **Build portátil:** ZIP com 160.463.328 bytes e SHA-256 `4D1F02F3371BD028922A2111339B862B044E513D5105501774E6F9AFCCF74AC8`; smoke em pasta isolada e porta `4403` confirmou `/health` em `0.16.1`, smoke de NPC, `/ui/` com a paleta e teste de conexão `ok`.
- **Instalador:** setup com 122.488.062 bytes e SHA-256 `9160889CE098D28054CD0937B42CBB2601899469245E5C98872C38751D74CF80`; instalação silenciosa respondeu `/health` em `0.16.1` e a desinstalação removeu a pasta preservando `%APPDATA%\Orbe Studio`.

## O que existe em 0.17.1

- **Streaming no chat de teste:** `POST /api/test-chat/stream` responde NDJSON com eventos `start`, `delta`, `done` e `error`. O texto parcial é extraído do JSON do modelo sem mostrar chaves, escapes ou o campo `command`; o evento `done` substitui a prévia pela resposta normalizada. Ollama usa `stream: true`; OpenAI-compatível e Gemini usam SSE.
- **Parar e cancelar:** o botão **Parar** aborta a requisição no navegador e no gateway, cancela a chamada ao provedor e descarta a bolha parcial. A mensagem do jogador continua salva com `source: "test"` para poder ser regenerada.
- **Regenerar:** `POST /api/test-chat/regenerate` monta o contexto sem a última resposta de teste e substitui a resposta só quando a nova geração termina. Turnos interrompidos (última entrada é do jogador) também podem ser completados.
- **Copiar mensagens:** botão em cada mensagem e nos resultados da comparação, com toast de confirmação.
- **Inspetor:** `POST /api/test-chat/inspect` devolve prompt do sistema, mensagens, ferramentas e ajustes de modelo/preset sem chamar o modelo. A interface mostra tudo em um modal com cópia do prompt ou do JSON.
- **Comparação de modelos:** `POST /api/test-chat/compare` aceita até quatro modelos e roda um por vez, com o mesmo prompt e histórico. Disponível apenas no modo Ollama; não grava histórico nem métricas de conversa. A interface mostra cartões lado a lado com tempo, tokens e cópia.
- **Compatibilidade:** `/api/test-chat` continua respondendo em JSON e o contrato do addon no jogo não mudou. As rotas novas são internas da interface.
- **Correção 0.17.1:** uma resposta que seja só "Então vamos lá..." (ou "Vamos lá...") deixa de ser aceita quando o jogador pede conteúdo; o adaptador Ollama tenta de novo com uma instrução específica. A regressão reproduz o turno real do `qwen2.5:1.5b`.
- **Testes:** 171 testes automatizados, incluindo NDJSON, cancelamento do cliente, regeneração, comparação, inspetor, extração de JSON parcial, SSE da OpenAI e do Gemini, paridade das traduções e a regressão do enchimento.
- **Build portátil 0.17.0:** ZIP com 160.476.885 bytes e SHA-256 `FA5E7B102E4B5D5FD4D006DD324223850B5C7DDFF601331272754D990707E565`; smoke em pasta isolada e porta `4406` confirmou `/health` em `0.17.0`, `/ui/`, streaming `start,delta,done`, inspetor, regeneração e recusa de comparação fora do Ollama.
- **Instalador 0.17.0:** setup com 122.499.379 bytes e SHA-256 `AA50A09C14E79EF5B54D4FD12EDB944C7A47D8E3148868F16F890287E9635881`; instalação silenciosa respondeu `/health` em `0.17.0`, repetiu o smoke de streaming/inspetor/regeneração e a desinstalação removeu a pasta preservando `%APPDATA%\Orbe Studio`.
- **Build portátil 0.17.1:** ZIP com 160.477.294 bytes e SHA-256 `9CCAB1701D5457829C73474B5DECE79ABDF4A5AEB99C7C667AE0BB06498AC378`; smoke em pasta isolada e porta `4409` confirmou `/health` em `0.17.1`, `/ui/`, streaming, inspetor, regeneração, recusa de comparação fora do Ollama e um turno real com Ollama.
- **Instalador 0.17.1:** setup com 122.499.852 bytes e SHA-256 `F5029944C9BA428FD5C959C512DB1AE8AB456554C50CF21F4A63297E8CA04A77`; atualizou a instalação per-user existente, preservou `%APPDATA%\Orbe Studio` e os 6 perfis, recriou o atalho e respondeu `/health` em `0.17.1` no modo Ollama.

## O que existe em 0.18.0

- **Gerenciador do Ollama:** cartão na página Modelos com estado, versão, controle, uso em disco e espaço livre. O app descobre `ollama.exe` por `OLLAMA_EXE`, pastas comuns do Windows e `PATH`, inicia `ollama serve` com `OLLAMA_HOST` e só para o processo que ele mesmo abriu. Um Ollama externo recebe uma explicação em vez de ser morto.
- **Download com progresso:** `POST /api/ollama/pull` responde NDJSON e agrega o progresso por camada (bytes e porcentagem). A interface mostra barra, bytes, estado e **Cancelar**; baixar de novo retoma o que faltar. Um segundo download simultâneo recebe HTTP 409.
- **Remoção e unload:** `POST /api/ollama/remove` apaga o modelo do disco após confirmação e avisa quantos perfis o usam; `POST /api/ollama/unload` pede `keep_alive: 0` e remove o modelo da memória. A lista de modelos carregados vem de `/api/ps`.
- **Benchmark:** `POST /api/ollama/benchmark` usa `/api/generate` com `num_predict: 48`, 1–3 rodadas e devolve carga, prompt, geração, total e tokens/s por rodada, além de média e melhor resultado. Um benchmark por vez (HTTP 409).
- **`keep_alive` global:** `ollamaKeepAlive` em `profiles.json` aceita vazio (preset), `0`, `-1` e durações `Ns`/`Nm`/`Nh`. A interface oferece preset, descarregar ao terminar, 5/10/30 minutos, 1 hora e para sempre. O valor explícito substitui o `keep_alive` do preset.
- **Correção numérica:** o Ollama rejeita `"-1"` como texto (`time: missing unit in duration "-1"`); o gateway envia `-1` e `0` como números e mantém durações como texto.
- **Rotas novas:** `GET /api/ollama/status`, `POST /api/ollama/start`, `POST /api/ollama/stop`, `POST /api/ollama/pull`, `POST /api/ollama/remove`, `POST /api/ollama/unload` e `POST /api/ollama/benchmark`.
- **Idioma automático:** instalações novas começam em `auto`; o idioma base do sistema escolhe pt-BR, inglês, espanhol ou russo, com inglês como fallback. A escolha manual e o idioma de instalações existentes são preservados.
- **Traduções:** 73 chaves novas do gerenciador e 7 opções de `keep_alive` em inglês, espanhol e russo; o checker também valida os singulares usados por `countText`/`plural`.
- **Testes:** 192 testes automatizados, incluindo 11 testes unitários do gerenciador, rotas da API, validação de `keep_alive`, pull NDJSON, cancelamento, benchmark e a correção numérica.
- **Validação real:** Ollama `0.40.19` com `qwen2.5:1.5b` e `qwen2.5:3b`; benchmark de 12,4 tokens/s em CPU; download e remoção de `qwen2.5:0.5b` (398 MB); cancelamento sem modelo parcial; unload; start/stop gerenciado; chat com `keep_alive: -1` (expiração em 2319); UI em inglês, espanhol e russo com console limpo.
- **Pendente:** testes reais de Gemini/OpenAI-compatível continuam dependentes de chaves do usuário; os adaptadores permanecem cobertos por servidores falsos e pelo `/v1` do Ollama.

## O que existe em 0.19.0

- **Timeline:** a animação selecionada mostra os keyframes em uma trilha, o tempo atual e a duração; o cursor pode ser arrastado para qualquer ponto e a reprodução continua a partir dele. O scrub antigo foi movido para dentro da timeline.
- **Hierarquia de bones:** árvore com raízes, filhos e órfãos; clicar em um bone centraliza a câmera nele, inclusive em bones sem geometria (usa a posição mundial). Bones de `.bbmodel` vêm do mapa do loader e de `.glb/.gltf` da travessia da cena.
- **Régua Minecraft:** linhas e marcações no chão em unidades do modelo, com passo adaptativo e rótulos; em `.bbmodel`, 1 unidade = 1 bloco. A régua acompanha o tamanho do modelo e pode ser ligada/desligada.
- **PNG transparente:** um botão alterna a captura sem fundo; a captura esconde grade e régua, usa alfa 0 e salva `*-transparente.png`.
- **Turntable:** grava 360° em WebM (MediaRecorder, VP9/VP8 quando disponível) ou GIF (`gifenc` 1.0.3, 10 fps, paleta por quadro), com duração de 3/5/8 s e tamanho de 360/540/720 px (GIF limitado a 540 px). A animação atual é gravada e a câmera é restaurada ao final.
- **Comparação:** abre um segundo `.bbmodel`/`.glb/.gltf` ao lado do primeiro, alinha os dois no chão, sincroniza a animação selecionada e mostra formato, dimensões, triângulos, ossos e malhas lado a lado; remover restaura a cena e o enquadramento.
- **CSP:** `media-src` agora aceita `blob:` para pré-visualização local dos vídeos gerados, sem afrouxar script ou conexões.
- **Testes:** 197 testes automatizados, incluindo 5 testes das funções puras do visualizador 2.0 e a cobertura de i18n do `viewer.js`; o checker agora varre `app.js` e `viewer.js`.
- **Validação real:** GLB com skin, dois bones e animação (timeline 0/50/100%, árvore `Root → Arm`, foco de câmera, PNG transparente com alfa 0); turntable WebM de 562.792 bytes e GIF `GIF89a` 360×360 de 129.032 bytes; comparação com segundo GLB e remoção; `.bbmodel` com grupos e animação (49 keyframes, 12 triângulos, régua em blocos); console limpo.

## O que existe em 1.0.0

- **Atualização automática:** `electron-updater` 6.8.11 no processo principal, provedor GitHub (`DuckGuy594/JennyAI`), verificação 15 s após abrir e a cada 4 horas, download em segundo plano com progresso e instalação somente após confirmação do usuário. `autoInstallOnAppQuit` aplica uma atualização já baixada ao fechar. A pasta portátil e o modo standalone mostram o motivo e o link para o GitHub.
- **Ponte e interface:** IPC `orbe:updater-*` no preload, estado serializável em `updater-state.json` para diagnóstico, banner de download/instalação na Visão geral, cartão de status e progresso nas Configurações e preferência **Atualizações automáticas** em `profiles.json`.
- **Formatos estáveis:** `profiles.json` versão 1, backup `orbe-backup` schema 1 e pacotes `.orbe` schemas 1/2 centralizados em `src/formats.js`. Arquivos de versão futura são recusados sem renomear nem regravar; a gravação de perfis continua atômica. Contrato em `FORMATS.md`.
- **Assinatura preparada:** `CSC_LINK`/`CSC_KEY_PASSWORD` documentados, `npm run signing:check` mostra o estado e `forceCodeSigning` fica explícito em `false`. Sem certificado, o instalador é gerado sem assinatura e o SmartScreen pode avisar.
- **Build:** `latest.yml`, `app-update.yml` e `.blockmap` são gerados pelo electron-builder; o release precisa publicar os três junto do `.exe` e do ZIP.
- **Testes:** 205 testes automatizados, incluindo travas de formato, preferência de atualização e helpers de disponibilidade/notas/erros do updater.

## O que existe na 1.0.4 (publicada)

- **Assistente de primeira execução:** aviso 18+, boas-vindas, escolha de backend, teste de voz local, conferência do addon, resumo e ajuda; abre na primeira execução e pode ser refeito pelas Configurações sem mudar schema.
- **Token local do gateway:** instalações novas geram 32 bytes em `gateway-token.txt`; instalações antigas continuam sem token para não quebrar o addon. Configurações podem gerar, rotacionar ou remover o token; `token` em `config.json` ou `GATEWAY_TOKEN` vence e fica travado na interface. A comparação é em tempo constante e `Authorization: Bearer` é aceito além de `player2-game-key`.
- **Host/Origin e cabeçalhos:** requisições de outros sites são recusadas com `403`; `host` `0.0.0.0`/`::` desliga a checagem estrita de forma explícita. Respostas da UI ganham CSP com `object-src`/`frame-src`, COOP, CORP e Permissions-Policy; `401` inclui `WWW-Authenticate`.
- **CI e validação:** `.github/workflows/orbe-studio-ci.yml` roda auditoria, testes, `release:check` e build portátil em `windows-latest`; Dependabot semanal para npm e mensal para actions; `VALIDATION.md` traz a matriz manual; `scripts/provider-smoke.mjs` testa chaves reais fornecidas pelo usuário sem gravá-las.
- **Bandeja e inicialização:** ícone na bandeja com abrir/ocultar/sair; **Fechar para a bandeja** desligado por padrão; **Iniciar com o Windows** só no app empacotado, com `--hidden`. Preferências em `app-preferences.json` no userData do Electron, sem tocar em `profiles.json`.
- **Validação:** 226/226 testes, `npm audit --audit-level=high` com 0 achados, smoke do pacote portátil confirmando a versão 1.0.4 e o texto "Baixe um JSON..." na UI, e smoke do Electron com saída limpa (código 0). A atualização real 1.0.3 → 1.0.4 passou 17/17 checagens e preservou 6 perfis, `pt_br`, `autoUpdate`, 4 backups, `secrets.json`, atalho e estado sem token; somente `savedAt` mudou. A 1.0.3 já havia passado pelo smoke 15/15 e pela atualização real 1.0.2 → 1.0.3. O tamanho e o SHA-256 dos arquivos publicados estão no `CHANGELOG.md` da release.

## O que existe na 1.1.0 (publicada)

- **Comunidade:** aba para escolher um pacote `.orbe` instalado, escrever notas de 20 a 1200 caracteres e confirmar três declarações obrigatórias (autoria/permissão, responsabilidade e SFW sem dados pessoais, chaves ou conversas), com o aviso **“Os criadores são responsáveis pelo que publicam.”**
- **Aviso local de dados sensíveis:** o cartão do envio e um toast listam e-mail, caminho de usuário do Windows, chave de API, chave privada, token/segredo e webhook do Discord encontrados nas notas ou no pacote. O aviso não bloqueia o envio; o criador decide o que publicar.
- **Fluxo local:** envios em `%APPDATA%\Orbe Studio\data\community\submissions` (limite de 40), downloads do `.orbe` e do JSON `orbe-community-submission` schema 1, texto copiável, issue pública pré-preenchida e exclusão. Nada é enviado ou instalado automaticamente; não há conta, checkout ou pagamento.
- **Curadoria:** formulário público `.github/ISSUE_TEMPLATE/orbe-tools-submission.yml` com o label `community-submission`; `npm run community:check` valida o envio, as declarações e um `.orbe` anexado opcional, e imprime os avisos de dados sensíveis.
- **Formatos:** `orbe-community-submission` schema 1 e aviso versão 1. `profiles.json` v1, `orbe-backup` schema 1 e `.orbe` schemas 1/2 continuam congelados; os envios da comunidade ficam fora do backup.
- **Validação:** 233/233 testes, `npm audit --audit-level=high` com 0 achados e `release:check` limpo. O pacote portátil em dados isolados respondeu `/health` 1.1.0 e `/api/community` schema 1; o aviso apareceu no cartão e no toast, os downloads `.orbe`/JSON e a exclusão responderam HTTP 200, sem erros de console; o aviso foi conferido em pt-BR, inglês, espanhol e russo. O instalador NSIS instalou em silêncio numa pasta temporária, respondeu `/health` 1.1.0 e repetiu o fluxo; a desinstalação removeu a pasta e preservou os dados temporários. `Orbe-Studio-1.1.0-win-x64.zip` tem 161.508.972 bytes e SHA-256 `71F98433D83EEAAFF0477B177DD02FC256542B43BFB4331B422E388FB0108261`; o instalador tem 122.883.520 bytes e SHA-256 `9493665680494D3EE78AA423DFBE045678D75D583AAC2CE380D731464F913B6E`. O `latest.yml` (SHA-256 `DD9FDAB208717C686FF794FAA7656C8F4BD29E734A0A806A2054768A5742FB1B`) e o `.blockmap` (SHA-256 `4486CCA21F9B70BEE2207F30C6DA5E0BB2C02774192DF14DE0063A6B2A10DCF0`) acompanham a release. A atualização real 1.0.4 → 1.1.0 baixou o diferencial de 1.805.801 bytes, instalou em silêncio e reabriu 1.1.0 respondendo `/health`; os 6 perfis, `pt_br`, `autoUpdate`, os 4 backups e `secrets.json` foram preservados, com apenas `savedAt` e o `updater-state.json` alterados.

## Arquitetura atual

```text
JennyAI (mod) --HTTP--> gateway local (Electron main) --HTTP--> Ollama
                              |                              \--> OpenAI-compatível (opcional)
                              |                              \--> Gemini (opcional)
                              +-- UI em app/ui (mesma origem)
                              +-- profiles.json em %APPDATA%\Orbe Studio\data
                              +-- secrets.json (chaves por provedor; DPAPI no app)
                              +-- packs\<id>.orbe (Creator Studio e Orbe Tools)
                              +-- backups\pre-restore-*.json (cópias de segurança)
                              +-- app/catalog (catálogo curado embutido)
```

- `app/main.cjs` sobe o gateway no processo principal, abre a janela, mantém a bandeja e aplica as preferências nativas.
- `app/preferences.cjs` lê e grava `app-preferences.json` no userData do Electron (bandeja e inicialização), separado dos perfis.
- `src/server.js` serve `/v1/*`, `/api/*` e `/ui/*`.
- `src/token.js` gera, lê e remove o token local; `src/security.js` valida Host/Origin e monta os cabeçalhos de segurança.
- `src/profiles.js` persiste perfis, configurações, histórico e resumo de memória em JSON atômico.
- `src/memory.js` dobra falas antigas em um resumo extrativo local, sem chamada ao modelo.
- `src/metrics.js` mantém amostras em memória, calcula percentis/tokens por segundo e sugere preset.
- `src/library.js` define o catálogo SFW de modelos/presets, faixas de hardware e a recomendação conservadora.
- `src/tts.js` escolhe a voz, chama o SAPI/Piper, limpa o texto e converte o WAV em MP3.
- `src/tts-sapi.ps1` lista as vozes instaladas e sintetiza pelo SAPI do Windows.
- `src/packs.js` valida, normaliza e persiste pacotes `.orbe` em `data/packs`.
- `src/tools.js` lê o catálogo Orbe Tools, valida os pacotes embutidos e instala na biblioteca.
- `src/ollama.js` descobre/inicia/para o Ollama, lê status e modelos carregados, baixa/remove modelos com progresso, descarrega da memória, mede benchmark e normaliza `keep_alive`.
- `src/presets.js` traduz presets/overrides para opções do provedor ativo.
- `src/llm.js` isola os adaptadores `mock`, `ollama`, `openai` e `gemini`.
- `src/secrets.js` guarda chaves por provedor, criptografa com DPAPI quando disponível e nunca as devolve à interface.
- `src/backup.js` define o formato `orbe-backup`, valida limites e monta o arquivo sem chaves.
- `src/migrate.js` copia os dados da pasta antiga do JennyAI Local para a pasta do Orbe Studio, com fallback.
- A UI é HTML/CSS/JS sem bundler; CSP restringe script e conexões à própria origem.
- O preload expõe apenas o necessário (pasta de dados, tema, atualizações e preferências da bandeja) em `window.orbe`.

## Segurança e privacidade

- Escuta em `127.0.0.1` por padrão.
- Sem telemetria, anúncio, conta ou chave embutida.
- Instalações novas usam um token local de 32 bytes em `gateway-token.txt`; instalações antigas continuam sem token para compatibilidade. `config.json`/`GATEWAY_TOKEN` vencem e a interface não os altera. A comparação é em tempo constante e `Authorization: Bearer` também é aceito.
- Requisições com `Host`/`Origin` de outro site recebem `403`, mesmo com o header da UI; `host` `0.0.0.0`/`::` desliga a checagem estrita e deixa o token como proteção principal.
- A UI entrega CSP com `object-src`/`frame-src`, COOP, CORP e Permissions-Policy; `/api/diagnostics` mostra apenas `tokenConfigured`, nunca o token.
- Histórico local; console não registra texto de conversa.
- Chaves de nuvem em arquivo separado, mascaradas na UI e nunca devolvidas pela API. No app, `secrets.json` é criptografado com DPAPI; cada provedor tem a própria chave.
- Backup pela interface não inclui chaves; restaurar cria uma cópia de segurança antes de substituir os dados.
- Diagnóstico redige caminhos do usuário e padrões de chave/token.
- A verificação de atualizações é manual e feita pelo gateway só quando o usuário clica; não há telemetria, download ou instalação automática.
- O pacote de suporte é um JSON local com diagnóstico redigido e logs recentes; chaves e caminhos do usuário não entram e o arquivo só é gerado sob demanda.
- A última chamada do addon fica em memória e é perdida ao fechar o gateway; não é gravada em disco.
- Métricas de desempenho guardam apenas números e identificadores técnicos; não incluem texto de conversa e não são gravadas em disco.
- A voz é sintetizada localmente pelo SAPI/Piper; o texto não é gravado pelo TTS, não vai à nuvem e não aparece em mensagens de erro. A interface só lista vozes pt-BR e o áudio de teste usa data URI sob `media-src 'self' data:`.
- O resumo de memória é extrativo e local; ele não recebe instruções novas nem executa conteúdo das falas.
- Aviso 18+ no primeiro uso, com versão/data; não é verificação de idade.
- No modo de nuvem, o texto da conversa sai do PC e vai ao provedor escolhido; a UI avisa sobre custo e privacidade.
- API da UI exige header próprio; rotas `/v1` mantêm o contrato do mod.
- A Biblioteca é um catálogo estático e não executa nada. Desde a 0.18.0, o botão **Baixar** pede o download à API local do Ollama, com progresso e cancelamento; o comando `ollama pull` continua copiável. O gerenciador só encerra o processo que ele mesmo iniciou e nunca mata um Ollama externo.
- Pacotes `.orbe` são conteúdo declarativo: o servidor copia apenas campos conhecidos, valida imagens e nunca executa o arquivo. Importar não sobrescreve sem confirmação.
- Content skills são apenas texto: entram no prompt dentro de um bloco delimitado, depois das regras do jogo e das ferramentas, e não podem substituir consentimento, relações, cenas ou segurança. A soma persona + skills é limitada a 8.000 caracteres e falha antes de mutar o perfil.
- Nenhum asset/código do Pleasure Horizons ou do Player2.
- Permissão do PH continua necessária para o mixin/reflexão do addon; o app local não resolve isso.

## Próximos marcos

### M1 — Acabamento do MVP (em andamento)
- [x] UI completa e responsiva.
- [x] Janela Electron, ícone e pasta de dados.
- [x] Perfis, modelos, potência, conversa e configurações.
- [x] Persistência e testes de API/UI.
- [x] Testar outros modelos além do `qwen2.5:3b` (1.5b validado em CPU).
- [x] Revisar textos e estados vazios com o app em uso.
- [x] Decidir nome público e licença do repositório separado: **Orbe Studio**, MIT.

### M2 — Distribuição

- [x] Build portátil em ZIP para Windows x64 (sem Node.js), com ícone e metadados.
- [x] Instalador Windows (NSIS ou Inno Setup), atalho e desinstalação sem apagar dados sem perguntar.
- [ ] Assinatura de código para reduzir avisos do SmartScreen. SignPath Foundation escolhido; depende de repositório público/CI (ver `SIGNING.md`).
- [x] Incluir avisos de licença do Electron/Chromium no pacote.
- [x] Primeiro uso: detectar Ollama, sugerir modelo/preset na Biblioteca e explicar o `baseUrl` na Visão geral.
- [x] Backup/restauração de perfis, histórico, configurações e pacotes pela interface, com cópia de segurança antes de restaurar.
- [x] Bandeja do Windows com **Fechar para a bandeja** opcional e **Iniciar com o Windows** na versão empacotada, sem alterar os perfis.
- [x] CI do app com auditoria, testes, `release:check` e build portátil; Dependabot e matriz de validação em `VALIDATION.md`.
- [x] Publicar a 1.0.3 com token/Host-Origin, CI, bandeja e assistente reexecutável; a 1.0.2 permanece preservada no histórico de releases.
- [x] Publicar a 1.0.4 com a correção de concordância do aviso do catálogo Orbe Tools, sem mudanças de schema, backend ou addon.
- [x] Publicar a 1.1.0 com a aba Comunidade e o aviso local de dados sensíveis, mantendo os formatos congelados.

### M3 — TTS local (PT-BR) (0.11.0) — concluído

- [x] SAPI do Windows como padrão, com voz feminina pt-BR e fallback claro quando não houver voz.
- [x] Piper opcional, sem binário nem voz no ZIP; caminhos configuráveis.
- [x] `/v1/tts/speak` devolvendo `{ "data": "data:audio/mpeg;base64,..." }` a 64 kbps.
- [x] Encoder MP3 em WebAssembly, sem ffmpeg/LAME externo; avisos MIT/LGPL/Apache no pacote.
- [x] Seleção de voz e teste de áudio na interface, com textos em quatro idiomas.
- [x] Testes de limpeza, limites, voz ausente, timeout, falha sem vazar texto e CSP.
- [ ] Voz feminina pt-BR claramente livre para redistribuição no Piper; a voz `Dii` é CC BY-NC-ND e não pode ser distribuída. A 1.0.1 mantém a Maria (SAPI) como padrão e o addon passa a pedir `orbe` quando `voiceId` está vazio.
- [x] Não distribuir vozes sem checar a licença de cada uma.

### M4 — Inteligência e memória (0.10.0)
- [x] Resumo automático para conversas longas, local e extrativo.
- [x] Medição de latência, tokens e memória por resposta.
- [x] Recomendação de preset conforme RAM, CPU e latência recente, aplicada pelo usuário.
- [ ] Testes com modelos menores e fallback quando o JSON falhar.

### M5 — Extras

- Temas claros/escuros.
- [x] Provedores de nuvem opcionais: OpenAI-compatível (OpenAI, OpenRouter, Groq, DeepSeek, xAI, NVIDIA, LM Studio, Ollama `/v1`) e Google Gemini, com chave do usuário, custo e privacidade explícitos.
- [x] Atalhos de provedor no modo OpenAI-compatível, sem adaptador novo, mantendo URL e modelo editáveis.
- [x] Sugestões locais de DeepSeek e Nemotron na página Modelos.
- [ ] Teste real do Gemini quando houver chave; ampliar testes com OpenRouter/Groq/DeepSeek/xAI/NVIDIA.
- [ ] Anthropic Claude, se fizer sentido.
- STT e auto-update, se fizerem sentido.

### M6 — Marca e comunidade

- [x] Rebrand neutro para **Orbe Studio** na 0.6.0, sem renomear o addon JennyAI.
- [x] **0.7.0:** Creator Studio com manifesto `.orbe`, validação e exportação de conteúdo declarativo (prompts, personas, presets e mídia), sem código arbitrário.
- [x] **0.8.0:** **Orbe Tools**, catálogo gratuito e curado de conteúdo da comunidade, começando como catálogo estático e sem checkout.
- [x] **0.9.0:** aplicar personas, prompts e presets de pacotes aos perfis do JennyAI, com prévia, confirmação e reversão, sem alterar as regras do jogo.
- [x] **0.9.1:** confiança e primeiro uso — aviso 18+, backup/restauração, diagnóstico redigido, DPAPI e chave por provedor.
- [x] **0.10.0:** memória resumida, métricas de latência/memória e recomendação de preset, tudo local e sem texto nas métricas.
- [x] **0.11.0:** voz local em PT-BR com SAPI do Windows, MP3, seleção de voz e teste de áudio; Piper opcional sem binário ou voz no pacote.
- [x] **0.12.0:** Creator 2.0 com schema v2, content skills declarativas, tipo de pacote, busca/filtro na biblioteca e o pacote de estilo **Ateliê de Estilo** no Orbe Tools; aplicação com bloco de segurança e limite de 8.000 caracteres.
- [x] **0.13.0:** biblioteca SFW de modelos e presets, com recomendações conservadoras por hardware, estado do Ollama e comandos copiáveis, sem baixar modelos pelo app.
- [x] **0.14:** ações somente leitura (exportar diagnóstico e catálogo) sem ampliar o contrato de gameplay.
- [x] **0.15.0:** visualizador 3D local, tema claro/escuro, backup automático com rotação, GPU/VRAM e instalador Windows.
- [x] **0.16.0:** painel de saúde com checklist e teste de conexão, última chamada do addon, verificação manual de atualizações, paleta de comandos `Ctrl+K`, logs completos e pacote de suporte redigido.
- [x] **0.16.1:** Backup 2.0 com prévia de restauração, restauração seletiva por perfis/histórico/configurações/pacotes, restauração a partir de arquivo e abertura da pasta de backups.
- [x] **0.17.0:** console de chat 2.0 com streaming, parar/regenerar, cópia, inspetor de prompt/ferramentas e comparação de modelos.
- [x] **0.17.1:** correção do falso positivo de enchimento ("Então vamos lá...") com retry específico e teste de regressão.
- [x] **0.18.0:** gerenciador do Ollama (iniciar/parar, baixar/remover modelos com progresso, uso em disco, `keep_alive`, unload e benchmark), idioma da interface automático pelo sistema (fallback inglês) e testes reais do gerenciador com Ollama `0.40.19`.
- [ ] **Testes de nuvem reais:** validar Gemini e os serviços compatíveis com OpenAI quando houver chaves; os adaptadores seguem cobertos por servidores falsos e pelo `/v1` do Ollama.
- [x] **0.19.0:** visualizador 2.0 com WebM/GIF turntable, PNG transparente, régua Minecraft, hierarquia de bones, timeline e comparação lado a lado.
- [x] **1.0.0:** formato/backup estáveis, atualização automática no instalador, empacotamento e preparação de assinatura; o certificado de assinatura ainda não está disponível.
- [x] **1.0.1:** presets de modelos gratuitos (OpenRouter `openrouter/free`, Groq GPT-OSS/Qwen e Gemini Flash 3.x), correção do Gemini 2.0 aposentado, voz do addon com `voiceId` vazio tratado como `orbe`, diagnóstico de assinatura/SignPath, documentação de auditoria e README atualizado.
- [x] **1.0.2:** código do app publicado em `orbe-studio/`, auditoria de dependências zerada com `overrides` (`tar`, `@electron/asar`, `@electron/universal`, `glob`, `minimatch` e `rimraf`), workflow de build/assinatura do SignPath e documentação de segurança atualizada.
- [x] **1.0.3:** assistente de primeira execução reexecutável, token local do gateway com comparação em tempo constante e `Authorization: Bearer`, validação de Host/Origin, CSP/COOP/CORP, CI do app com Dependabot, bandeja do Windows com inicialização opcional e 226 testes automatizados.
- [x] **1.0.4:** correção do aviso do catálogo Orbe Tools ("Baixe um JSON...") em português, inglês, espanhol e russo; sem mudanças de formato, backend, addon ou gameplay.
- [ ] **Assinatura real:** o código do app já está público em `orbe-studio/` e o workflow `.github/workflows/orbe-studio-sign.yml` está pronto. Falta a aprovação da conta/organização no SignPath Foundation e a configuração dos secrets; até lá o instalador continua sem assinatura.
- [x] **Envios da comunidade (1.1.0):** aba Comunidade com pacote instalado, notas, três declarações obrigatórias, aviso de responsabilidade do criador, aviso local não bloqueante de dados sensíveis, histórico local em `data/community/submissions`, downloads `.orbe`/JSON, issue pública pré-preenchida, formulário de curadoria e `npm run community:check`. Sem contas, pagamentos ou upload automático.
- [ ] Contas, avaliações, conteúdo adulto separado e marketplace pago somente depois de base legal, moderação e idade verificada.

## Perguntas em aberto

1. ~~Nome público~~ Resolvido: **Orbe Studio** (guarda-chuva **Orbe**; addon continua **JennyAI**).
2. Instalador desde já ou portátil primeiro?
3. ~~O app deve iniciar o Ollama automaticamente ou só avisar quando estiver offline?~~ Resolvido na 0.18.0: o app mostra o estado e oferece **Iniciar Ollama** sob demanda; não inicia sozinho.
4. ~~Backup automático ou manual?~~ Resolvido na 0.9.1: backup/restauração manual pela interface; backup automático periódico fica para depois.
5. Distribuição do app junto do addon ou em repositório separado?
6. ~~Quais modelos e configurações de PC entram na recomendação oficial?~~ Resolvido parcialmente na 0.13.0: catálogo inicial de 10 modelos e quatro faixas de RAM/CPU. Ainda falta medir VRAM, GPU e latência real de cada modelo para refinar a curadoria.

## Critérios para publicar

- [ ] Permissão do PH obtida e registrada.
- [x] JennyAI 2.2.0 testado em jogo com o gateway local.
- [x] Nenhum asset/código do PH ou Player2 no repositório.
- [x] README e licença revisados; avisos de terceiros incluídos no instalador.
- [ ] Capturas SFW.
- [ ] Ticket na Library of Alexandria só depois da permissão e dos testes.
