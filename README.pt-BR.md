<p align="center">
  <a href="README.md">English</a> · <b>Português (Brasil)</b> · <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img src=".github/assets/banner.svg" alt="ARC, Agent Remote Control. Mande uma mensagem e receba um pull request. Um time de agentes de código na sua máquina, com as CLIs que você já usa: a mensagem sai do seu celular e passa pelos agentes CEO, Product Owner, Tech Lead, Developer, Code Reviewer e Git Ops até virar um pull request aberto." width="100%">
</p>

<h1 align="center">ARC</h1>

<p align="center">
  Mande uma mensagem de qualquer lugar e um time de agentes de IA especializados, rodando na <em>sua</em> máquina com as CLIs que <em>você</em> já usa, entende o pedido, planeja, escreve o código, revisa e abre o pull request.
</p>

<p align="center">
  <a href="#-instalação"><img src="https://img.shields.io/badge/baixar-ARC-7C3AED?style=flat-square&logo=github&logoColor=white" alt="Baixar o ARC"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/douglasjunior/agent-remote-control?style=flat-square&color=7C3AED" alt="Licença MIT"></a>
  <img src="https://img.shields.io/badge/plataforma-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-0F172A?style=flat-square" alt="macOS, Windows e Linux">
  <a href="https://agentclientprotocol.com"><img src="https://img.shields.io/badge/protocolo-ACP-0EA5E9?style=flat-square" alt="Agent Client Protocol"></a>
  <img src="https://img.shields.io/badge/Discord-bot-5865F2?style=flat-square&logo=discord&logoColor=white" alt="Bot do Discord">
  <img src="https://img.shields.io/badge/acesso_remoto-WebRTC-0F766E?style=flat-square&logo=webrtc&logoColor=white" alt="Acesso remoto por WebRTC">
  <a href="https://github.com/douglasjunior/agent-remote-control/pulls"><img src="https://img.shields.io/badge/PRs-bem--vindos-22C55E?style=flat-square" alt="PRs bem-vindos"></a>
</p>

<p align="center">
  <a href="#-instalação"><b>Instalação</b></a> ·
  <a href="#-primeira-execução">Primeira execução</a> ·
  <a href="#-usando-o-arc">Usando o ARC</a> ·
  <a href="#-use-pelo-celular">Celular</a> ·
  <a href="#-discord">Discord</a> ·
  <a href="#-solução-de-problemas-e-faq">FAQ</a> ·
  <a href="#-para-desenvolvedores">Desenvolvedores</a> ·
  <a href="#-licença">Licença</a>
</p>

---

## 💡 O que é o ARC?

<p align="center">
  <img src=".github/assets/demo.gif" alt="ARC em ação: um pedido digitado no chat, um time de agentes de IA construindo o app, o app rodando ao vivo ao lado do chat e o board acompanhando cada tarefa." width="100%">
</p>

Agentes de IA para programação são ótimos, desde que você esteja na frente do terminal onde eles rodam. O **Agent Remote Control (ARC)** é um app de desktop que coloca as CLIs de agentes que você já usa (Claude Code, Codex, Copilot, Cursor, Antigravity, OpenCode) por trás de uma interface web e de um bot do Discord, e as organiza num time de agentes especializados. Peça uma funcionalidade pelo celular e o time entende o pedido, planeja, escreve o código, revisa e abre o pull request, na sua máquina, com os seus repositórios e os seus logins.

**O que você ganha**

- 📱 **Seu time de desenvolvimento com IA no celular ou em qualquer navegador.** Escaneie um QR code e a página fala com a sua máquina por uma conexão criptografada de ponta a ponta, sem abrir porta e sem VPN.
- 👥 **Um time, não um agente só.** Um agente CEO conversa com você e delega para os agentes Product Owner, UX/UI Designer, Tech Lead, Developer, Code Reviewer, QA e Git Ops.
- 🔌 **Use o seu agente.** São seis CLIs de agentes suportadas. Você escolhe o agente, o modelo e o esforço do time todo ou de cada papel, e salva as escolhas como um squad.
- 📋 **Um quadro por conversa.** Funcionalidades e tarefas passam pelos seus status enquanto você acompanha, do backlog ao concluído, com o histórico completo.
- 🙋 **Os agentes perguntam, você responde.** Quando algo é ambíguo, eles perguntam a você, uma pergunta de cada vez.
- 👀 **Veja o trabalho ao vivo.** O raciocínio e as chamadas de ferramentas aparecem no feed na hora. Redirecione ou pare um turno quando quiser.
- 🖥️ **Veja o que está sendo construído.** Comece um projeto a partir de um modelo e veja ele rodando ao lado do chat.
- 🔔 **Notificações.** O celular avisa quando um agente tem uma pergunta ou um turno termina.
- 🏠 **Auto-hospedado, com as suas credenciais.** Repositórios, chaves SSH e logins das CLIs ficam na sua máquina. Sem chaves de API extras: o ARC reaproveita as assinaturas que você já tem.

> [!WARNING]
> **Os agentes rodam com autonomia total na sua máquina.** O Claude Code roda no modo `bypassPermissions`, o Copilot com `allow_all`, e o Codex e o Cursor sem aprovações e sem sandbox. Qualquer pessoa que consiga mandar mensagem para o bot do Discord, ou que tenha o **token de acesso** da interface web, pode rodar comandos com as suas credenciais. Mantenha o bot num **servidor privado** com pessoas de confiança, nunca compartilhe o token nem um link que o carregue, e considere uma máquina dedicada, uma VM ou um contêiner para qualquer coisa sensível.

## 📦 Instalação

O ARC é gratuito e roda no Windows, no macOS e no Linux. Escolha o seu computador e clique no botão dele para baixar a versão mais recente.

<table>
  <tr>
    <td><b>Windows</b></td>
    <td><a href="https://apps.microsoft.com/detail/9NQPBTZB29N2"><img src="https://get.microsoft.com/images/pt-br%20dark.svg" alt="Baixe na Microsoft" height="44"></a></td>
  </tr>
  <tr>
    <td><b>Mac</b> com Apple Silicon<br><sub>M1, M2, M3, M4 ou mais novo</sub></td>
    <td><a href="https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-arm64.dmg"><img src="https://img.shields.io/badge/Baixar_para-Apple_Silicon-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Baixar para Mac com Apple Silicon"></a></td>
  </tr>
  <tr>
    <td><b>Mac</b> com Intel</td>
    <td><a href="https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-x64.dmg"><img src="https://img.shields.io/badge/Baixar_para-Mac_Intel-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Baixar para Mac com Intel"></a></td>
  </tr>
  <tr>
    <td><b>Linux</b></td>
    <td><a href="https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-x86_64.AppImage"><img src="https://img.shields.io/badge/Baixar-AppImage-FCC624?style=for-the-badge&logo=linux&logoColor=black" alt="Baixar o AppImage para Linux"></a></td>
  </tr>
</table>

Não sabe qual é o seu Mac? Abra o menu Apple › **Sobre Este Mac**: aparece **Chip Apple M…** no Apple Silicon e **Processador Intel** no Intel.

**Depois:**

- **Windows:** a Microsoft Store instala o ARC e o mantém atualizado. Prefere um instalador? Baixe o [`.exe`](https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-x64.exe); o Windows pode dizer "O Windows protegeu o computador" porque o instalador é novo: clique em **Mais informações** e depois em **Executar assim mesmo**.
- **Mac:** abra o arquivo baixado e arraste o **ARC** para **Aplicativos**.
- **Linux:** permita que o arquivo rode como programa (botão direito › **Propriedades** › **Permissões**, ou `chmod +x ARC-x86_64.AppImage`) e abra-o.

O ARC se atualiza sozinho: quando uma versão nova está pronta, **Reiniciar para atualizar** aparece na janela e no menu da bandeja. Se houver agentes trabalhando, ele pergunta antes de reiniciar, porque o reinício os interrompe. Instalado pela Microsoft Store, o ARC mostra **Atualizar na Microsoft Store**, que abre a página dele na Store.

Todos os arquivos de todas as versões estão no [GitHub Releases](https://github.com/douglasjunior/agent-remote-control/releases).

**Outras formas de rodar:** [Docker](docs/DOCKER.md) para um servidor ou uma máquina sem tela, ou [a partir do código-fonte](docs/DEVELOPMENT.md) se quiser mexer nele (documentação em inglês).

## 🤖 Agentes suportados

O ARC roda as CLIs de agentes que já estão no seu computador e não instala nenhuma delas. Na primeira abertura ele lista as que encontrou e dá o link de instalação das que faltam; você precisa de pelo menos uma, e pode fazer login nela pelo próprio ARC.

| Agente | Instalação |
|---|---|
| Claude Code | [code.claude.com](https://code.claude.com/docs/en/setup) |
| OpenAI Codex | [developers.openai.com](https://developers.openai.com/codex/cli) |
| GitHub Copilot | [docs.github.com](https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli) |
| Cursor | [cursor.com](https://cursor.com/cli) |
| Google Antigravity | [antigravity.google](https://antigravity.google/) |
| OpenCode | [opencode.ai](https://opencode.ai/docs/) (funciona com os modelos gratuitos e locais dele, sem login) |

Os projetos que o ARC cria precisam do [Git](https://git-scm.com/downloads), do [Node.js](https://nodejs.org/en/download) 24 ou mais novo e do [pnpm](https://pnpm.io/installation) 10 ou mais novo no seu computador. A primeira abertura verifica os três (Configurações › Geral verifica de novo) e explica como instalar o que falta; no macOS, pode abrir o instalador das Xcode Command Line Tools para o Git. O ARC em si funciona sem eles.

## 🚀 Primeira execução

A primeira abertura pergunta **onde guardar os seus projetos** (a pasta onde o ARC cria os repositórios; as Configurações e o menu da bandeja mudam isso depois) e então abre um assistente curto:

1. **Ferramentas.** O ARC confere o Git, o Node.js e o pnpm, que os projetos usam; dá para pular o que você não precisar.
2. **Agentes.** Ele lista as CLIs de agentes que encontrou, dá o link de instalação das que faltam e faz o login em uma delas.
3. **Acesso remoto** (opcional). Ative para receber o QR code que conecta o seu celular.
4. **Comece uma conversa.** Escolha uma primeira mensagem sugerida para o CEO, como criar um app novo, ou pule e escreva a sua.

Você pode pular o assistente; a escolha fica salva, e as Configurações têm as mesmas opções quando você precisar.

## 🧭 Usando o ARC

- **Conversas.** Cada conversa é uma missão com o seu próprio time, quadro e sessões. Elas ficam na barra lateral, onde você pode renomeá-las ou arquivá-las. Escreva o que você quer no campo de mensagem; anexe arquivos e imagens ou grave uma mensagem de voz.
- **O time.** O **CEO** é quem conversa com você: ele transforma o pedido em tarefas e delega cada uma ao agente certo, em paralelo quando dá. O **Product Owner** escreve os requisitos, o **UX/UI Designer** o design (com um protótipo funcionando), o **Tech Lead** a solução técnica, o **Developer** o código e os testes, o **Git Ops** o pull request, o **Code Reviewer** revisa e o **QA** testa como um usuário de verdade. Um agente de **IT Support**, só se você concordar, prepara a sua máquina. [Conheça o time](docs/ARCHITECTURE.md#meet-the-team) tem os detalhes (em inglês).
- **O quadro.** Toda conversa guarda funcionalidades e tarefas em árvore ou em kanban. Os agentes leem e escrevem as próprias tarefas; você pode criar tarefas e mandar uma simples direto para o desenvolvimento.
- **Perguntas.** Um agente que precisa de uma decisão pergunta no chat. Uma pergunta sem resposta expira depois de cinco minutos e a resposta recomendada é assumida.
- **Projetos e prévia.** Peça ao CEO para criar um projeto e ele cria um repositório a partir de um modelo (hoje, um app web em React). O ícone de monitor no cabeçalho abre uma prévia ao vivo ao lado do chat, com recarregar e abrir numa nova aba.
- **Squads.** Nas **Configurações** de uma conversa, escolha o agente, o modelo e o esforço de cada papel. **Salvar como squad** guarda as escolhas, **Aplicar squad** as reaproveita, e um squad pode ser o padrão das conversas novas.
- **Redirecionar ou parar.** Mande uma mensagem enquanto um agente trabalha, ou cancele o turno.
- **Skills.** Os agentes leem guias curtos chamados skills quando uma tarefa pede. O ícone de livro no cabeçalho lista todas. Peça ao CEO para criar uma, por exemplo "uma skill que ensina o QA a testar o nosso app Electron".
- **Configurações.** O ícone de engrenagem abre todas as opções: agentes, squads, skills, rede, Discord, fala e o resto. [Configuração](docs/CONFIGURATION.md) lista todas (em inglês).

## 📱 Use pelo celular

1. Abra o ARC e ative o **acesso remoto** (no assistente ou nas Configurações).
2. Clique em **Abrir em outro dispositivo** na barra do topo e escaneie o QR code com a câmera do celular. A página abre já conectada e, se você estava numa conversa, abre essa mesma conversa.
3. Ative **Notificar-me neste dispositivo** em Configurações › Geral para ser avisado quando um agente fizer uma pergunta, um turno terminar ou um agente parar.

Um celular na mesma rede Wi-Fi também abre o ARC sem o acesso remoto: em Configurações › Rede, mude **Escutar em** para `0.0.0.0` e, depois do reinício, o QR code e o link de cada endereço de rede do seu computador aparecem logo abaixo, só nesse computador. O app de desktop mantém a mesma porta de uma abertura para a outra, então o link não muda. Um servidor rodando pelo terminal ou pelo Docker também mostra um QR code do endereço da rede local ao iniciar.

> [!IMPORTANT]
> O acesso remoto carrega a página de um **servidor de sinalização** que só apresenta o seu celular ao seu computador; as suas mensagens trafegam criptografadas de ponta a ponta e nunca passam por ele. Mesmo assim, quem opera esse servidor poderia entregar uma página que lê o seu token de acesso, então use um em que você confie, ou [hospede o seu](docs/remote-access.md). [Interface web e acesso remoto](docs/WEB.md) explica os detalhes e o servidor público que o autor oferece, por sua conta e risco (em inglês).

## 💬 Discord

O ARC também funciona como bot do Discord: convide-o para um servidor privado, mencione-o num canal (ele abre uma thread por tarefa) ou mande uma DM, e o mesmo time responde. Criar o bot leva alguns minutos: veja [docs/DISCORD.md](docs/DISCORD.md) (em inglês).

## 🛟 Solução de problemas e FAQ

<details>
<summary><b>Um agente aparece como "Não instalado"</b></summary>

Instale a CLI seguindo as instruções do fabricante (a tabela de agentes acima, ou o link em Configurações › Agentes) e clique em **Verificar de novo**. Um app de desktop nem sempre enxerga o mesmo `PATH` do seu terminal: o ARC junta o `PATH` do seu shell de login ao dele, então, se a CLI funciona no terminal mas não no ARC, confira se a pasta dela está no perfil do seu shell (`.zshrc`, `.bashrc`, ...) e reinicie o ARC.

</details>

<details>
<summary><b>O macOS pede o item "ARC Safe Storage" do Chaveiro</b></summary>

É a chave que o ARC usa para criptografar os dados locais da janela (cookies e afins), guardada no seu chaveiro de login. O Electron, o framework em que o ARC é feito, cria essa chave, e ela nunca sai do seu Mac. Clique em **Sempre Permitir**.

</details>

<details>
<summary><b>O SmartScreen do Windows bloqueia o instalador</b></summary>

O instalador ainda não tem reputação. Clique em **Mais informações** e depois em **Executar assim mesmo**. Instalando pela Microsoft Store esse aviso não aparece.

</details>

<details>
<summary><b>O AppImage não abre</b></summary>

Torne-o executável (`chmod +x`). Ele traz a própria biblioteca FUSE e só precisa do módulo FUSE do kernel e do `fusermount3`, que as distribuições de desktop já incluem; numa instalação mínima, adicione o pacote `fuse3`.

</details>

<details>
<summary><b>O servidor não iniciou</b></summary>

A tela de abertura oferece **Tentar de novo** e **Abrir a pasta de logs**. Os logs dizem qual é o problema; a causa mais comum é outro programa usando a porta ou uma pasta de dados danificada. Ao abrir uma issue, anexe os logs depois de tirar qualquer coisa privada.

</details>

<details>
<summary><b>O microfone pede para baixar algo</b></summary>

As mensagens de voz são transcritas no seu computador. Na primeira vez, o ARC oferece baixar o `whisper-cli`, o `ffmpeg` e um modelo de fala para a pasta de dados dele. Escolha o modelo e o dispositivo em Configurações › Fala, ou desative.

</details>

<details>
<summary><b>Onde ficam os meus dados?</b></summary>

Na pasta de dados do app: `~/Library/Application Support/Agent Remote Control` no macOS, `%APPDATA%\Agent Remote Control` no Windows e `~/.config/Agent Remote Control` no Linux. Conversas, quadro e configurações ficam em `data/arc.sqlite`, e as suas skills em `data/skills/`. Os seus repositórios ficam na pasta de projetos que você escolheu.

</details>

<details>
<summary><b>Como atualizo ou desinstalo?</b></summary>

As atualizações são baixadas em segundo plano, e **Reiniciar para atualizar** no menu da bandeja ou na janela as instala, depois que você confirma o reinício se houver agentes trabalhando. A Microsoft Store instala as atualizações do app instalado por ela; **Atualizar na Microsoft Store** abre a página dele na Store assim que há uma versão nova. Para desinstalar, remova o app como de costume: mova para o Lixo no macOS, use **Aplicativos** nas Configurações do Windows ou apague o AppImage no Linux. Apague também a pasta de dados acima para remover os dados.

</details>

## 🛠️ Para desenvolvedores

A documentação técnica está em inglês:

- [Development](docs/DEVELOPMENT.md): rodar a partir do código-fonte, testes, o app de desktop em desenvolvimento.
- [Build and release](docs/build-and-release.md): instaladores, assinatura e releases.
- [Configuration](docs/CONFIGURATION.md): todas as configurações e variáveis de ambiente.
- [Docker](docs/DOCKER.md), [Discord](docs/DISCORD.md) e [Web interface](docs/WEB.md).
- [Remote access](docs/remote-access.md): o servidor de sinalização e o relay TURN.

## 🧠 Como funciona

Um servidor NestJS roda as CLIs de agentes pelo [Agent Client Protocol](https://agentclientprotocol.com) e serve a interface web e o bot do Discord; o app de desktop o envolve. Os diagramas, os módulos e o funcionamento do time estão em [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 🤝 Contribuindo

Contribuições são muito bem-vindas, de relatos de bugs e ideias a novos agentes e novos canais. Leia o [CONTRIBUTING.md](CONTRIBUTING.md) e o [AGENTS.md](AGENTS.md), faça um fork do repositório e abra um pull request com [Conventional Commits](https://www.conventionalcommits.org/) em inglês. Achou um bug ou tem uma ideia? [Abra uma issue](https://github.com/douglasjunior/agent-remote-control/issues).

## ⭐ Histórico de estrelas

Se o Agent Remote Control te poupa uma ida até a mesa, considere dar uma estrela. Isso ajuda outras pessoas a encontrar o projeto.

<a href="https://star-history.com/#douglasjunior/agent-remote-control&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=douglasjunior/agent-remote-control&type=Date&theme=dark">
    <img alt="Gráfico do histórico de estrelas" src="https://api.star-history.com/svg?repos=douglasjunior/agent-remote-control&type=Date" width="600">
  </picture>
</a>

## 📄 Licença

[MIT](LICENSE) © Douglas Nassif Roma Junior

---

## 🌐 Autor e mais projetos

<p align="center">
  <a href="https://douglasjunior.work">
    <img src="docs/portfolio-banner.svg" alt="Conheça mais projetos open source de Douglas Junior" width="800" />
  </a>
</p>

<p align="center">
  Conheça mais bibliotecas open source, motores de animação e ferramentas para desenvolvedores em <a href="https://douglasjunior.work"><b>douglasjunior.work</b></a>.
</p>
