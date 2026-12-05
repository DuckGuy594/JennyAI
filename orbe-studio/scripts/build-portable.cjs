/* Gera o pacote portátil do Orbe Studio para Windows x64.
 * Uso: npm run build:portable
 *
 * O resultado fica em dist/:
 *   Orbe Studio/                  pasta pronta para executar
 *   Orbe-Studio-<versao>-win-x64.zip
 *   SHA256SUMS.txt
 */
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { packager } = require("@electron/packager");

const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const NAME = "Orbe Studio";
const FOLDER = NAME;
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const VERSION = pkg.version;
const ZIP_NAME = `Orbe-Studio-${VERSION}-win-x64.zip`;

const USAGE = `Orbe Studio ${VERSION} — portátil (Windows x64)
====================================================

1. Extraia esta pasta inteira para onde quiser.
2. Abra "Orbe Studio.exe".
3. No JennyAI, use:
   baseUrl: http://127.0.0.1:4316/v1
   gameKey: (token mostrado na Visão geral)
   voiceId: orbe   (não deixe vazio: sem voiceId o mod não toca voz)
4. Entre no mundo e converse com qualquer personagem.

Copie o token da Visão geral para o gameKey. Instalações antigas sem token
continuam aceitando gameKey vazio; nesse caso, você pode gerar um token em
Configurações > Segurança do gateway e atualizar o gameKey depois.

O aplicativo abre uma janela própria e mantém o gateway em segundo plano.
Por padrão, fechar a janela encerra o gateway.

Bandeja e inicialização
-----------------------
O app fica na bandeja do Windows. Clique no ícone para abrir ou ocultar a
janela; o menu da bandeja também tem "Sair". Em Configurações > Bandeja e
inicialização você pode ativar:
- "Fechar para a bandeja": a janela fecha, mas o gateway continua rodando
  para o jogo. Use "Sair" na bandeja para encerrar de verdade.
- "Iniciar com o Windows": abre minimizado na bandeja junto com o Windows.
  No ZIP portátil, mantenha esta pasta no mesmo lugar depois de ativar.

As preferências ficam em %APPDATA%\\Orbe Studio\\app-preferences.json,
separadas de profiles.json.

Aviso 18+
---------
O Orbe Studio é uma ferramenta para adultos (18+). Na primeira execução, leia
e aceite o aviso para continuar. Recusar bloqueia o uso; a tela de bloqueio
permite rever o aviso depois. O aviso é um termo de posicionamento, não uma
verificação de identidade. O aplicativo não inclui conteúdo adulto.

Idioma da interface (0.18.0)
----------------------------
Em uma instalação nova, o idioma segue o sistema: português, inglês, espanhol
ou russo; outros idiomas usam inglês. A escolha manual em Configurações fica
salva e não é trocada pelo sistema. Instalações existentes mantêm o idioma
que já estava salvo.

Creator Studio
--------------
Na página "Criador" você cria, edita, importa e exporta pacotes .orbe com
personas, prompts, skills de conteúdo, presets e capa. O pacote é conteúdo
declarativo: nada é executado. Os arquivos ficam em:
%APPDATA%\\Orbe Studio\\data\\packs

Limites por pacote: 30 personas, 50 prompts, 20 skills, 20 presets, 10 imagens,
capa de até 256 KB e 3 MB no total de imagens. Cada skill tem nome e instrução
de até 4.000 caracteres. Use PNG, JPEG, WEBP ou GIF. Pacotes antigos (schema 1)
continuam importáveis e são normalizados para o schema 2.

Aplicar pacotes
---------------
Na biblioteca do Criador, use "Aplicar" para escolher um perfil e aplicar a
persona, o preset, os prompts e as skills do pacote. A janela mostra a prévia;
nada muda até você confirmar. Nome, histórico, relações, cenas, animações e
regras do jogo não mudam. Skills entram como texto de tom, estilo ou lore em um
bloco fixo, abaixo das regras do jogo; persona + skills precisa caber em 8.000
caracteres. Use "Reverter pacote" em Agentes, Conversa ou na configuração do
agente para voltar ao estado anterior ao pacote.

Orbe Tools
----------
Na página "Orbe Tools" você instala pacotes gratuitos e curados que vêm com
o aplicativo. O catálogo funciona offline e não baixa nada da internet. Ao
instalar, o pacote entra na biblioteca do Criador. O catálogo inclui personas
(Luna, Mira, Nova) e o pacote de estilo "Ateliê de Estilo", com cinco skills
de tom e ritmo.

Comunidade (1.1.0)
------------------
Na aba "Comunidade" você escolhe um pacote .orbe instalado, escreve notas para
a curadoria e confirma três declarações obrigatórias: autoria ou permissão,
responsabilidade pelo que publica e conteúdo SFW sem dados pessoais, chaves ou
conversas. O aviso "Os criadores são responsáveis pelo que publicam." fica
sempre visível.

O envio fica somente neste PC, em:
%APPDATA%\\Orbe Studio\\data\\community\\submissions
Você baixa o .orbe e o JSON, copia o texto e abre uma issue pública no GitHub.
Nada é enviado, instalado ou publicado automaticamente; não há conta, checkout
ou pagamento. O app avisa, sem bloquear, quando encontra possíveis e-mails,
caminhos do Windows, chaves de API, chaves privadas, tokens/segredos ou
webhooks. O aviso é uma ajuda de revisão: remova dados sensíveis antes de
publicar. A inclusão no catálogo depende de curadoria manual.

Biblioteca de modelos
---------------------
A página "Biblioteca" reúne 10 modelos SFW que rodam pelo Ollama e quatro
presets por hardware: Leve, Equilibrado, Criativo e Imersivo. Cada modelo
mostra tamanho, RAM mínima, contexto, licença, idiomas e um botão para baixar
pelo Ollama local. Na página Modelos você também baixa, remove e testa
modelos sem sair do aplicativo; o progresso e o espaço em disco aparecem ali.

A recomendação usa a RAM total, os núcleos de CPU e, quando disponível, a VRAM
detectada da GPU. Em menos de 8 GB, comece com qwen2.5:1.5b e o preset Leve;
com 8–15 GB, qwen2.5:3b e Equilibrado; com 16–31 GB, qwen2.5:7b e Equilibrado;
com 32 GB ou mais, qwen2.5:14b e Imersivo. A GPU só reduz a faixa para baixo;
sem GPU detectada, a decisão continua baseada em RAM e CPU. Para animações
contextuais, use qwen2.5:3b ou maior; o 1.5b raramente chama ferramentas.

"Instalado" vem da lista real do Ollama. Se ele estiver offline, o card mostra
"Não confirmado" em vez de afirmar que o modelo não existe. Aplicar um preset
muda apenas potência e overrides do perfil; persona, histórico, relações,
cenas e regras do jogo não mudam.

Visualizador 3D
---------------
Na página "Modelos 3D" abra projetos .bbmodel do Blockbench e arquivos
.glb/.gltf exportados do Blender. O visualizador mostra animações, estatísticas
e uma checklist para Minecraft/GeckoLib, exporta GLB, salva PNG e guarda até
12 modelos recentes no próprio PC. Arquivos .blend não são lidos diretamente:
exporte para .glb ou .gltf. Nada é enviado ao gateway ou à internet.

Visualizador 2.0 (0.19.0)
-------------------------
A timeline mostra os keyframes da animação e permite arrastar o cursor para
qualquer ponto. A árvore de bones lista a hierarquia; clique em um bone para
centralizar a câmera nele. A régua Minecraft desenha marcações em blocos no
chão (1 unidade = 1 bloco em .bbmodel) e o botão PNG transparente salva a
captura sem fundo, grade ou régua.

O botão Turntable grava o modelo girando 360° em WebM (menor, melhor
qualidade) ou GIF, com duração e tamanho ajustáveis. A animação atual também é
gravada. O botão Comparar abre um segundo modelo ao lado do primeiro, alinha
os dois no chão, sincroniza a animação e mostra formato, dimensões, triângulos,
ossos e malhas lado a lado. Tudo é processado no PC.

Atualizações e formatos (1.0.0)
-------------------------------
A pasta portátil não se atualiza sozinha: baixe o novo ZIP na página de
releases do GitHub. Seus dados ficam em %APPDATA%\Orbe Studio e continuam
valendo entre versões. O instalador Windows verifica atualizações ao abrir e a
cada 4 horas, baixa em segundo plano e só instala quando você confirma.

Os formatos locais são estáveis na linha 1.x: profiles.json versão 1, backup
orbe-backup schema 1 e pacotes .orbe schemas 1 e 2. Um arquivo criado por uma
versão mais nova é recusado com uma mensagem pedindo atualização, em vez de ser
rebaixado. O contrato completo está em FORMATS.md.

Tema e backup automático
------------------------
Em Configurações > Tema, escolha Escuro ou Claro. A preferência fica salva e a
barra de título acompanha. O backup automático vem ligado a cada 24 horas,
mantém 7 cópias em %APPDATA%\\Orbe Studio\\data\\backups e pode ser criado na
hora com "Fazer backup agora". As cópias não incluem chaves de API.

Memória e desempenho
--------------------
Quando o histórico passa de 24 mensagens, as falas mais antigas viram um
resumo local de até 1.000 caracteres, sem chamada extra ao modelo. O resumo
aparece na configuração do agente e pode ser limpo sem apagar as mensagens
recentes.

A Visão geral e a página Potência mostram latência (p50/p95), tokens por
segundo e uso de memória das últimas 60 respostas. As métricas ficam só na
memória do app, sem texto de conversa, e são zeradas ao reiniciar. A
recomendação de preset é uma sugestão: nada muda até você aplicar.

Em CPU, a primeira resposta de uma sessão é mais lenta porque o Ollama carrega
o modelo e processa o prompt inteiro. Em um PC de teste com 8 GB, a primeira
resposta com qwen2.5:1.5b levou cerca de 22 s e a segunda, 4,8 s; com
qwen2.5:3b, cerca de 44 s e 8,2 s. O cache do Ollama acelera as respostas
seguintes. Compare a primeira com a segunda antes de trocar de modelo.

Voz local (TTS)
---------------
A voz é gerada no seu PC, offline e sem custo, e volta em MP3. Por padrão o
Orbe Studio usa o SAPI do Windows com uma voz feminina pt-BR instalada (por
exemplo, Microsoft Maria Desktop). No JennyAI, use voiceId "orbe"; deixe o
campo vazio para desligar a voz. Em Configurações > Voz local você ativa,
escolhe a voz e testa o áudio. Se não houver voz pt-BR, instale o pacote de
idioma Português (Brasil) no Windows.

O Piper é opcional: ele não acompanha o ZIP e só entra se você informar o
executável e a voz em config.json ou nas variáveis TTS_PIPER_PATH e
TTS_VOICE_PATH. O áudio é limitado a 600 caracteres e 700 KB por fala; o
JennyAI reproduz no máximo 30 segundos.

Dados e histórico
-----------------
Perfis, configurações, conversas e pacotes ficam em:
%APPDATA%\\Orbe Studio\\data

Se você usava o JennyAI Local 0.5.0, os perfis, o histórico e as chaves são
copiados automaticamente de %APPDATA%\\JennyAI Local\\data na primeira execução,
quando a pasta nova ainda está vazia. A pasta antiga é mantida como backup.

Se você configurar um provedor de nuvem, a chave fica em secrets.json nessa
mesma pasta, criptografada com DPAPI (vinculada ao seu usuário do Windows).
Cada provedor tem a própria chave; a interface nunca mostra a chave de volta.
Em Configurações também é possível usar variáveis de ambiente, como
OPENAI_API_KEY, GROQ_API_KEY e GEMINI_API_KEY, sem gravar a chave.

Backup e restauração (0.16.1)
-----------------------------
Em Configurações > Backup e restauração, baixe um JSON com perfis, histórico,
configurações e pacotes. Chaves de API não entram no arquivo.

Para restaurar, escolha um backup automático da pasta ou um arquivo .json do
PC. A prévia mostra data, versão, perfis, mensagens e pacotes antes de aplicar.
Você pode restaurar tudo ou marcar apenas Perfis, Histórico, Configurações e
Pacotes; as seções desmarcadas ficam como estão. Histórico sem Perfis vale só
para personagens que já existem. Toda restauração cria antes uma cópia de
segurança em %APPDATA%\\Orbe Studio\\data\\backups, e o botão "Abrir pasta de
backups" leva até ela.

O backup automático usa a mesma pasta, roda enquanto o app está aberto e
rotaciona as cópias mais antigas conforme a retenção escolhida.

Para uma cópia completa (incluindo as chaves), copie a pasta de dados com o
aplicativo fechado. O DPAPI só abre as chaves no mesmo usuário do Windows.
Para remover o aplicativo, apague esta pasta; os dados em %APPDATA% continuam
lá até você apagá-los manualmente.

Chat console 2.0 (0.17.1)
-------------------------
Na aba Conversa, a resposta aparece enquanto o modelo gera. Use Parar para
cancelar: a fala parcial é descartada, mas o seu turno fica salvo e pode ser
regenerado. Regenerar tenta de novo sem duplicar a conversa. Cada mensagem tem
um botão de cópia.

O botão Inspetor mostra o prompt, as mensagens e as ferramentas que seriam
enviados ao modelo, sem chamá-lo. O botão Comparar só funciona no modo Ollama:
escolha até quatro modelos instalados e veja as respostas lado a lado; a
comparação não entra no histórico.

A 0.17.1 corrige o falso positivo de enchimento quando o modelo responde apenas
"Então vamos lá..." a um pedido de conteúdo. A segunda tentativa recebe uma
instrução específica e o texto puro de transição deixa de ser aceito.

Diagnóstico
-----------
Em Configurações > Diagnóstico, copie um relatório com versão, modo, contagens,
desempenho e logs recentes. Caminhos do usuário e padrões de chave/token são
redigidos.

Exportações somente leitura
---------------------------
Em Configurações > Diagnóstico, "Baixar relatório" salva o mesmo relatório em
JSON. Em Orbe Tools, "Baixar catálogo" salva um JSON com a biblioteca de
modelos/presets, o catálogo Orbe Tools e os metadados dos pacotes instalados.
Nenhum dos arquivos inclui conversas, chaves ou capas embutidas. As duas
exportações não alteram perfis, histórico, relações, cenas ou regras do jogo.

Painel, logs e atalhos (0.16.0)
-------------------------------
A Visão geral mostra um checklist de saúde do gateway, do backend, do modelo,
da última chamada do addon e do backup automático. "Testar conexão" faz uma
chamada real ao backend e mostra provedor, modelo, tempo e erro, se houver.
O cartão "Conectar ao JennyAI" mostra a última chamada recebida do jogo.

Em Configurações > Logs e suporte, veja os logs completos com filtro, copie ou
baixe em .txt e gere um pacote de suporte JSON com diagnóstico redigido e logs
recentes. "Verificar atualizações" consulta as releases do GitHub somente
quando você clica; nada é baixado ou instalado automaticamente.

Aperte Ctrl+K (ou use o botão Pesquisar na barra de título) para abrir a paleta
de comandos e navegar por páginas e ações com as setas e Enter.

Gerenciador do Ollama (0.18.0)
-----------------------------
Na página Modelos, o cartão "Gerenciador do Ollama" mostra a versão, o estado,
o espaço usado e o espaço livre. Se o Ollama estiver instalado e parado, o
botão "Iniciar Ollama" abre o servidor; se foi o próprio Orbe Studio que o
iniciou, "Parar Ollama" encerra o processo. Um Ollama aberto por fora não é
morto pelo app: feche-o pelo aplicativo ou pela bandeja do Windows.

O campo "Baixar modelo" usa o Ollama local e mostra progresso, bytes e opção
de cancelar. Baixar de novo retoma o que faltar. A lixeira remove o modelo do
disco depois de confirmar. "Benchmark" mede o tempo de carregamento, o prompt
e a geração em tokens/s, com 1 a 3 rodadas. Modelos carregados na memória
aparecem com o botão "Descarregar".

"Manter modelo na memória" define o keep_alive global: usar o preset,
descarregar ao terminar, 5/10/30 minutos, 1 hora ou para sempre. O valor vale
para as próximas respostas; vazio usa o keep_alive do preset escolhido.

Ollama (opcional)
-----------------
O Ollama continua sendo um programa separado; o Orbe Studio não redistribui o
binário. Instale pelo site oficial:
https://ollama.com/download/windows

Na página Biblioteca, veja a recomendação para este PC e aplique um preset ao
perfil. Na página Modelos, baixe um modelo, clique em Atualizar e escolha o
modelo padrão ou por personagem. Sem Ollama, o modo de teste continua
funcionando.

Privacidade
-----------
O gateway escuta apenas em 127.0.0.1. Não há conta nem telemetria; o token
local fica só no seu PC. No modo local (recomendado), as conversas vão somente
para o Ollama configurado. A detecção de GPU/VRAM e os modelos 3D também rodam
localmente. Provedores de nuvem são opcionais, ficam desligados por padrão e,
quando ativados, enviam o texto da conversa ao serviço escolhido, que pode
cobrar por uso. Leia o aviso de privacidade e custo nas Configurações.

Segurança do gateway
--------------------
Instalações novas criam um token local em gateway-token.txt, na pasta de dados.
Copie o token para gameKey. Em Configurações > Segurança do gateway você pode
gerar outro ou remover o token. config.json e GATEWAY_TOKEN vencem e não podem
ser alterados pela interface. O gateway recusa Host/Origin de outros sites;
com host 0.0.0.0 ou :: o token é a proteção principal.

Licença e créditos
------------------
Código sob licença MIT. Autor: DuckGuy594.
Este projeto é independente e não é afiliado ao Player2, ao Pleasure Horizons
ou aos seus criadores. Nenhum código, voz, asset ou dado desses projetos é
redistribuído.

O Electron e o Chromium têm licenças próprias; os avisos completos estão em
"LICENSES.chromium.html" e "LICENSE" nesta pasta.
`;

function fail(message) {
  console.error(`[build] ${message}`);
  process.exit(1);
}

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

async function main() {
  if (process.platform !== "win32") {
    fail("este build portátil é gerado no Windows (x64).");
  }
  if (!fs.existsSync(path.join(ROOT, "app/assets/icon.ico"))) {
    fail("ícone ausente. Rode: npm run icon");
  }

  console.log(`[build] Orbe Studio ${VERSION}`);
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  const [packagedDir] = await packager({
    dir: ROOT,
    name: NAME,
    platform: "win32",
    arch: "x64",
    out: DIST,
    icon: path.join(ROOT, "app/assets/icon.ico"),
    overwrite: true,
    prune: true,
    asar: false,
    appVersion: VERSION,
    buildVersion: VERSION,
    appCopyright: "Copyright © 2026 DuckGuy594",
    win32metadata: {
      CompanyName: "DuckGuy594",
      FileDescription: "Orbe Studio",
      ProductName: "Orbe Studio",
      OriginalFilename: "Orbe Studio.exe",
      InternalName: "Orbe Studio"
    },
    ignore: [
      /^\/dist($|\/)/,
      /^\/test($|\/)/,
      /^\/scripts($|\/)/,
      /^\/data($|\/)/,
      /^\/config\.json$/,
      /^\/package-lock\.json$/,
      /^\/ROADMAP\.md$/,
      /^\/\.gitignore$/
    ]
  });

  const target = path.join(DIST, FOLDER);
  if (path.resolve(packagedDir) !== path.resolve(target)) {
    fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(packagedDir, target);
  }

  const resources = path.join(target, "resources", "app");
  copyFile(path.join(ROOT, "LICENSE"), path.join(resources, "LICENSE"));
  copyFile(path.join(ROOT, "README.md"), path.join(resources, "README.md"));
  copyFile(path.join(ROOT, "FORMATS.md"), path.join(resources, "FORMATS.md"));
  copyFile(path.join(ROOT, "FORMATS.md"), path.join(target, "FORMATS.md"));
  copyFile(path.join(ROOT, "THIRD-PARTY-NOTICES.txt"), path.join(resources, "THIRD-PARTY-NOTICES.txt"));
  copyFile(path.join(ROOT, "THIRD-PARTY-NOTICES.txt"), path.join(target, "THIRD-PARTY-NOTICES.txt"));

  // O pacote não precisa de scripts, devDependencies nem metadados de build.
  const runtimePackage = {
    name: pkg.name,
    productName: pkg.productName,
    version: VERSION,
    private: true,
    description: pkg.description,
    author: pkg.author,
    license: pkg.license,
    type: pkg.type,
    main: pkg.main,
    dependencies: pkg.dependencies
  };
  fs.writeFileSync(
    path.join(resources, "package.json"),
    `${JSON.stringify(runtimePackage, null, 2)}\n`,
    "utf8"
  );

  fs.writeFileSync(path.join(target, "COMO USAR.txt"), USAGE, "utf8");

  const exe = path.join(target, `${NAME}.exe`);
  if (!fs.existsSync(exe)) fail("executável não foi gerado.");
  console.log(`[build] pasta: ${target}`);

  const zip = path.join(DIST, ZIP_NAME);
  console.log("[build] compactando...");
  try {
    execFileSync("tar", ["-a", "-c", "-f", zip, "-C", DIST, FOLDER], { stdio: "inherit" });
  } catch {
    console.log("[build] tar indisponível; usando Compress-Archive.");
    const escapedZip = zip.replace(/'/g, "''");
    const escapedFolder = target.replace(/'/g, "''");
    execFileSync("powershell", [
      "-NoProfile",
      "-Command",
      `Compress-Archive -Path '${escapedFolder}' -DestinationPath '${escapedZip}' -Force`
    ], { stdio: "inherit" });
  }

  if (!fs.existsSync(zip)) fail("o ZIP não foi criado.");
  const hash = crypto.createHash("sha256").update(fs.readFileSync(zip)).digest("hex").toUpperCase();
  const size = fs.statSync(zip).size;
  fs.writeFileSync(
    path.join(DIST, "SHA256SUMS.txt"),
    `${hash}  ${ZIP_NAME}\n`,
    "utf8"
  );

  console.log(`[build] ZIP: ${zip}`);
  console.log(`[build] tamanho: ${(size / 1024 / 1024).toFixed(1)} MB`);
  console.log(`[build] SHA-256: ${hash}`);
}

main().catch((error) => {
  console.error(`[build] falhou: ${error.stack || error.message}`);
  process.exit(1);
});
