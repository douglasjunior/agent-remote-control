<p align="center">
  <b>English</b> · <a href="README.pt-BR.md">Português (Brasil)</a> · <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img src=".github/assets/banner.svg" alt="ARC, Agent Remote Control. Send a message. Get a pull request. A team of coding agents on your machine, with the CLIs you already use: your message travels from your phone through the CEO, Product Owner, Tech Lead, Developer, Code Reviewer and Git Ops agents to an opened pull request." width="100%">
</p>

<h1 align="center">ARC</h1>

<p align="center">
  Send a message from anywhere and a team of specialized AI coding agents, running on <em>your</em> machine with the CLIs <em>you</em> already use, scopes the request, plans it, writes the code, reviews it and opens the pull request.
</p>

<p align="center">
  <a href="#-install"><img src="https://img.shields.io/badge/download-ARC-7C3AED?style=flat-square&logo=github&logoColor=white" alt="Download ARC"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/douglasjunior/agent-remote-control?style=flat-square&color=7C3AED" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-0F172A?style=flat-square" alt="macOS, Windows and Linux">
  <a href="https://agentclientprotocol.com"><img src="https://img.shields.io/badge/protocol-ACP-0EA5E9?style=flat-square" alt="Agent Client Protocol"></a>
  <img src="https://img.shields.io/badge/Discord-bot-5865F2?style=flat-square&logo=discord&logoColor=white" alt="Discord bot">
  <img src="https://img.shields.io/badge/remote_access-WebRTC-0F766E?style=flat-square&logo=webrtc&logoColor=white" alt="Remote access over WebRTC">
  <a href="https://github.com/douglasjunior/agent-remote-control/pulls"><img src="https://img.shields.io/badge/PRs-welcome-22C55E?style=flat-square" alt="PRs welcome"></a>
</p>

<p align="center">
  <a href="#-install"><b>Install</b></a> ·
  <a href="#-first-run">First run</a> ·
  <a href="#-using-arc">Using ARC</a> ·
  <a href="#-use-it-from-your-phone">Phone</a> ·
  <a href="#-discord">Discord</a> ·
  <a href="#-troubleshooting--faq">FAQ</a> ·
  <a href="#-for-developers">Developers</a> ·
  <a href="#-license">License</a>
</p>

---

## 💡 What is ARC?

<p align="center">
  <img src=".github/assets/demo.gif" alt="ARC in action: a request typed in the chat, a team of AI agents building the app, the app running live beside the chat, and the board following every task." width="100%">
</p>

AI coding agents are great, as long as you are sitting in front of the terminal that runs them. **Agent Remote Control (ARC)** is a desktop app that puts the agent CLIs you already use (Claude Code, Codex, Copilot, Cursor, Antigravity, OpenCode) behind a web interface and a Discord bot, and wraps them in a team of specialized agents. Ask for a feature from your phone and the team scopes it, plans it, writes the code, reviews it and opens the pull request, on your machine, with your repositories and your logins.

**What you get**

- 📱 **Your AI dev team from your phone or any browser.** Scan a QR code and the page talks to your machine over an end-to-end encrypted connection, with no port to open and no VPN.
- 👥 **A team, not a single agent.** A CEO agent talks to you and delegates to a Product Owner, UX/UI Designer, Tech Lead, Developer, Code Reviewer, QA and Git Ops agent.
- 🔌 **Bring your own agent.** Six agent CLIs are supported. You pick the agent, model and effort for the whole team or for each role, and save the choices as a squad.
- 📋 **A board per conversation.** Features and tasks move through their statuses while you watch, from backlog to done, with the full history.
- 🙋 **Agents ask, you answer.** When something is ambiguous they ask you, one question at a time.
- 👀 **Watch it work, live.** Reasoning and tool calls stream into the feed as they happen. Steer or stop a turn at any time.
- 🖥️ **Preview what it builds.** Start a project from a template and see it running beside the chat.
- 🔔 **Notifications.** Your phone tells you when an agent has a question or a turn ends.
- 🏠 **Self-hosted, your credentials.** Repositories, SSH keys and CLI logins stay on your machine. No extra API keys: ARC reuses the subscriptions you have.

> [!WARNING]
> **The agents run with full autonomy on your machine.** Claude Code runs in `bypassPermissions` mode, Copilot with `allow_all`, and Codex and Cursor without approvals or sandbox. Anyone who can message the Discord bot, or who has the **access token** of the web interface, can run commands with your credentials. Keep the bot in a **private server** with people you trust, never share the token or a link that carries it, and consider a dedicated machine, VM or container for anything sensitive.

## 📦 Install

ARC is free and runs on Windows, macOS and Linux. Pick your computer and click its button to download the latest version.

<table>
  <tr>
    <td><b>Windows</b></td>
    <td><a href="https://apps.microsoft.com/detail/9NQPBTZB29N2"><img src="https://get.microsoft.com/images/en-us%20dark.svg" alt="Get it from Microsoft" height="44"></a></td>
  </tr>
  <tr>
    <td><b>Mac</b> with Apple Silicon<br><sub>M1, M2, M3, M4 or later</sub></td>
    <td><a href="https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-arm64.dmg"><img src="https://img.shields.io/badge/Download_for-Apple_Silicon-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Download for Mac with Apple Silicon"></a></td>
  </tr>
  <tr>
    <td><b>Mac</b> with Intel</td>
    <td><a href="https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-x64.dmg"><img src="https://img.shields.io/badge/Download_for-Intel_Mac-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Download for Mac with Intel"></a></td>
  </tr>
  <tr>
    <td><b>Linux</b></td>
    <td><a href="https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-x86_64.AppImage"><img src="https://img.shields.io/badge/Download-AppImage-FCC624?style=for-the-badge&logo=linux&logoColor=black" alt="Download the AppImage for Linux"></a></td>
  </tr>
</table>

Not sure which Mac you have? Open the Apple menu › **About This Mac**: it says **Chip Apple M…** on Apple Silicon and **Processor Intel** on Intel.

**Then:**

- **Windows:** the Microsoft Store installs ARC and keeps it up to date. Prefer an installer? Download the [`.exe`](https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-x64.exe); Windows may say "Windows protected your PC" because the installer is new: click **More info**, then **Run anyway**.
- **Mac:** open the downloaded file and drag **ARC** into **Applications**.
- **Linux:** allow the file to run as a program (right-click › **Properties** › **Permissions**, or `chmod +x ARC-x86_64.AppImage`) and open it.

ARC updates itself: when a new version is ready, **Restart to update** shows up in the window and in the tray menu. If agents are working, it asks before restarting, since a restart stops them. Installed from the Microsoft Store, ARC shows **Update in the Microsoft Store** instead, which opens its Store page.

Every file of every version is on [GitHub Releases](https://github.com/douglasjunior/agent-remote-control/releases).

**Other ways to run it:** [Docker](docs/DOCKER.md) for a server or a headless machine, or [from source](docs/DEVELOPMENT.md) if you want to hack on it.

## 🤖 Supported agents

ARC runs the agent CLIs already on your computer and installs none of them. On first launch it lists the ones it finds and links to the install page of the missing ones; you need at least one, and you can log in to it from ARC itself.

| Agent | Install |
|---|---|
| Claude Code | [code.claude.com](https://code.claude.com/docs/en/setup) |
| OpenAI Codex | [developers.openai.com](https://developers.openai.com/codex/cli) |
| GitHub Copilot | [docs.github.com](https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli) |
| Cursor | [cursor.com](https://cursor.com/cli) |
| Google Antigravity | [antigravity.google](https://antigravity.google/) |
| OpenCode | [opencode.ai](https://opencode.ai/docs/) (works with its free and local models without a login) |

The projects ARC creates need [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org/en/download) 24 or newer and [pnpm](https://pnpm.io/installation) 10 or newer on your computer. The first launch checks for them (Settings › General checks again) and says how to install what is missing; on macOS it can open the Xcode Command Line Tools installer for Git. ARC itself runs without them.

## 🚀 First run

The first launch asks **where to keep your projects** (the folder ARC creates repositories in; Settings and the tray menu change it later) and then opens a short wizard:

1. **Tools.** ARC checks Git, Node.js and pnpm, which the projects use; you can skip what you don't need.
2. **Agents.** It lists the agent CLIs it found, links to the install page of the missing ones and signs you in to one.
3. **Remote access** (optional). Turn it on to get the QR code that pairs your phone.
4. **Start a conversation.** Pick a suggested first message for the CEO, such as creating a new app, or skip it and write your own.

You can skip the wizard; the choice is remembered, and Settings has the same options whenever you need them.

## 🧭 Using ARC

- **Conversations.** Each conversation is a mission with its own team, board and sessions. They are listed in the sidebar, where you can rename or archive them. Type what you want in the composer; attach files and images or record a voice message.
- **The team.** The **CEO** is the one you talk to: it turns your request into tasks and delegates each to the right agent, in parallel when it can. The **Product Owner** writes the requirements, the **UX/UI Designer** the design (with a working prototype), the **Tech Lead** the technical solution, the **Developer** the code and tests, **Git Ops** the pull request, the **Code Reviewer** reviews it and **QA** tests it like a real user. An **IT Support** agent, only if you agree, sets up your machine. [Meet the team](docs/ARCHITECTURE.md#meet-the-team) has the details.
- **The board.** Every conversation keeps features and tasks as a tree or a kanban. Agents read and write their own tasks; you can create tasks yourself and send a simple one straight to development.
- **Questions.** An agent that needs a decision asks you in the chat. An unanswered question expires after five minutes and the recommended answer is assumed.
- **Projects and preview.** Ask the CEO to create a project and it makes a repository from a template (a React web app today). The monitor icon in the header opens a live preview beside the chat, with reload and open in a new tab.
- **Squads.** In a conversation's **Settings**, pick the agent, model and effort of each role. **Save as squad** keeps the choices, **Apply squad** reuses them, and one squad can be the default for new conversations.
- **Steer or stop.** Send a follow-up while an agent works, or cancel the turn.
- **Skills.** Agents read short guides called skills when a task calls for them. The book icon in the header lists them. Ask the CEO to create one, for example "a skill that teaches QA how to test our Electron app".
- **Settings.** The gear icon opens every option: agents, squads, skills, network, Discord, speech and the rest. [Configuration](docs/CONFIGURATION.md) lists them.

## 📱 Use it from your phone

1. Open ARC and turn on **remote access** (in the wizard or in Settings).
2. Click **Open on another device** in the top bar and scan the QR code with your phone's camera. The page opens already signed in, and from a conversation it opens that same conversation.
3. Turn on **Notify me on this device** in Settings > General to get a notification when an agent asks a question, a turn ends or an agent stops.

A phone on the same Wi-Fi can also open ARC without remote access: set **Listen on** to `0.0.0.0` in Settings › Network and, after the restart, the QR code and link of each network address of your computer show right below it, on that computer only. The desktop app keeps its port from one start to the next, so the link stays the same. A server run from a terminal or Docker also prints a QR code of its LAN address at startup.

> [!IMPORTANT]
> Remote access loads the page from a **signaling server** that introduces your phone to your computer and receives the connection path when it opens. Your messages travel end to end encrypted and never go through it. Whoever operates that server could still serve a page that reads your access token, so use one you trust, or [host your own](docs/remote-access.md). [Web interface and remote access](docs/WEB.md) explains the details and the public server the author offers, at your own risk.

## 💬 Discord

ARC also works as a Discord bot: invite it to a private server, mention it in a channel (it opens a thread per task) or send it a DM, and the same team answers. Creating the bot takes a few minutes: see [docs/DISCORD.md](docs/DISCORD.md).

## 🛟 Troubleshooting & FAQ

<details>
<summary><b>An agent shows "Not installed"</b></summary>

Install the CLI with its vendor's instructions (the agents table above, or the link in Settings > Agents) and click **Check again**. A desktop app does not always see the same `PATH` as your terminal: ARC merges the `PATH` of your login shell into its own, so if the CLI works in a terminal but not in ARC, make sure its folder is added in your shell profile (`.zshrc`, `.bashrc`, ...) and restart ARC.

</details>

<details>
<summary><b>macOS asks for the "ARC Safe Storage" keychain item</b></summary>

It is the key ARC uses to encrypt the local data of its window (cookies and similar), kept in your login keychain. Electron, the framework ARC is built on, creates it, and it never leaves your Mac. Click **Always Allow**.

</details>

<details>
<summary><b>Windows SmartScreen blocks the installer</b></summary>

The installer has not built reputation yet. Click **More info**, then **Run anyway**. Installed from the Microsoft Store, the app shows no such warning.

</details>

<details>
<summary><b>The AppImage does not start</b></summary>

Make it executable (`chmod +x`). It carries its own FUSE library and needs only the kernel's FUSE module and `fusermount3`, which desktop distributions include; on a minimal install, add the `fuse3` package.

</details>

<details>
<summary><b>The server did not start</b></summary>

The splash screen offers **Try again** and **Open the log folder**. The logs name the problem; the usual cause is another program using the port or a damaged data folder. When you open an issue, attach the logs after removing anything private.

</details>

<details>
<summary><b>The microphone asks to download something</b></summary>

Voice messages are transcribed on your computer. The first time, ARC offers to download `whisper-cli`, `ffmpeg` and a speech model into its data folder. Choose the model and device in Settings > Speech, or turn it off.

</details>

<details>
<summary><b>Where is my data?</b></summary>

In the app's data folder: `~/Library/Application Support/Agent Remote Control` on macOS, `%APPDATA%\Agent Remote Control` on Windows and `~/.config/Agent Remote Control` on Linux. Conversations, the board and settings live in `data/arc.sqlite`, and your own skills in `data/skills/`. Your repositories are in the projects folder you chose.

</details>

<details>
<summary><b>How do I update or uninstall?</b></summary>

Updates download in the background, and **Restart to update** in the tray menu or the window installs them, after you confirm the restart when agents are working. The Microsoft Store installs the updates of an app installed from it; **Update in the Microsoft Store** opens its Store page as soon as a newer version is there. To uninstall, remove the app as usual: move it to the Trash on macOS, use **Apps** in the Windows settings, or delete the AppImage on Linux. Delete the data folder above to remove its data too.

</details>

## 🛠️ For developers

- [Development](docs/DEVELOPMENT.md): run from source, tests, the desktop app in development.
- [Build and release](docs/build-and-release.md): installers, signing and releases.
- [Configuration](docs/CONFIGURATION.md): every setting and environment variable.
- [Docker](docs/DOCKER.md), [Discord](docs/DISCORD.md) and [Web interface](docs/WEB.md).
- [Remote access](docs/remote-access.md): the signaling server and the TURN relay.

## 🧠 How it works

A NestJS server runs the agent CLIs over the [Agent Client Protocol](https://agentclientprotocol.com) and serves the web interface and the Discord bot; the desktop app wraps it. The diagrams, the modules and how the team works are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 🤝 Contributing

Contributions are very welcome, from bug reports and ideas to new agents and new channels. Read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md), fork the repository and open a pull request with [Conventional Commits](https://www.conventionalcommits.org/) in English. Found a bug or have an idea? [Open an issue](https://github.com/douglasjunior/agent-remote-control/issues).

## ⭐ Star History

If Agent Remote Control saves you a trip to the desk, consider giving it a star. It helps other people find the project.

<a href="https://star-history.com/#douglasjunior/agent-remote-control&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=douglasjunior/agent-remote-control&type=Date&theme=dark">
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=douglasjunior/agent-remote-control&type=Date" width="600">
  </picture>
</a>

## 📄 License

[MIT](LICENSE) © Douglas Nassif Roma Junior

---

## 🌐 Author & More Projects

<p align="center">
  <a href="https://douglasjunior.work">
    <img src="docs/portfolio-banner.svg" alt="Discover more open source projects by Douglas Junior" width="800" />
  </a>
</p>

<p align="center">
  Discover more open-source libraries, creative animation engines, and developer tools at <a href="https://douglasjunior.work"><b>douglasjunior.work</b></a>.
</p>
