# Reprodução da demonstração em vídeo

As fontes geram a narração em português, operam a interface em Chromium e montam as imagens, as legendas e os arquivos MP4. A captura abre o servidor de demonstração em uma porta de loopback disponível, usa o CSV da competição, percorre o caso CASO-001 e lê o arquivo de auditoria baixado pelo navegador.

## Ambiente

A execução original utilizou Windows, PowerShell, Node.js, Python 3, Chrome, Playwright Core e FFmpeg com libx264, libass e AAC. A locução usa a voz local Microsoft Maria Desktop, em português brasileiro. O arquivo de cenas fornece o texto de cada trecho. Python usa a biblioteca padrão.

## Executar a partir da raiz do repositório

Use uma pasta de trabalho nova para armazenar as dependências e os quadros de vídeo. O exemplo cria essa estrutura na pasta temporária do sistema. As últimas duas variáveis permitem informar explicitamente o navegador e o endereço exibido no encerramento.

```powershell
$repo = (Get-Location).Path
$env:BRIDGE_VIDEO_OUT = Join-Path $env:TEMP "bridge-hackbrasil-video"
$env:BRIDGE_VIDEO_WORK = Join-Path $env:BRIDGE_VIDEO_OUT "producao"
$env:BRIDGE_CHROME = Join-Path $env:ProgramFiles "Google/Chrome/Application/chrome.exe"
$env:BRIDGE_PUBLIC_DEMO = "https://bridge-ai-2026.github.io/bridge-hackbrasil-2026/"
npm install --prefix "$env:BRIDGE_VIDEO_WORK/deps" playwright-core @ffmpeg-installer/win32-x64
& "$repo/tools/video/voz.ps1"
python "$repo/tools/video/montar.py" timeline
node "$repo/tools/video/capturar.cjs" "$repo"
python "$repo/tools/video/montar.py" encode
```

A pasta de entrega recebe os MP4 com e sem narração, o SRT sincronizado, a miniatura e o roteiro. Ambos os MP4 contêm legendas abertas. A cópia silenciosa preserva o mesmo vídeo da principal. O processo utiliza a duração de cada frase para distribuir o material de interface ao longo de 175 segundos. A exibição do arquivo de auditoria reproduz um trecho do JSON baixado, identificado na tela.

Se a variável BRIDGE_PUBLIC_DEMO estiver ausente, a cartela informa o comando de execução local. É possível apontar BRIDGE_FFMPEG para um executável FFmpeg existente e BRIDGE_PLAYWRIGHT para uma instalação de Playwright Core. A pasta de trabalho guarda as capturas, os sons e os dados temporários da montagem.
