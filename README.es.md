<p align="center">
  <a href="README.md">English</a> · <a href="README.pt-BR.md">Português (Brasil)</a> · <b>Español</b>
</p>

<p align="center">
  <img src=".github/assets/banner.svg" alt="ARC, Agent Remote Control. Envía un mensaje y recibe un pull request. Un equipo de agentes de código en tu máquina, con las CLI que ya usas: el mensaje sale de tu teléfono y pasa por los agentes CEO, Product Owner, Tech Lead, Developer, Code Reviewer y Git Ops hasta convertirse en un pull request abierto." width="100%">
</p>

<h1 align="center">ARC</h1>

<p align="center">
  Envía un mensaje desde cualquier lugar y un equipo de agentes de IA especializados, que corre en <em>tu</em> máquina con las CLI que <em>tú</em> ya usas, entiende el pedido, lo planifica, escribe el código, lo revisa y abre el pull request.
</p>

<p align="center">
  <a href="#-instalación"><img src="https://img.shields.io/badge/descargar-ARC-7C3AED?style=flat-square&logo=github&logoColor=white" alt="Descargar ARC"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/douglasjunior/agent-remote-control?style=flat-square&color=7C3AED" alt="Licencia MIT"></a>
  <img src="https://img.shields.io/badge/plataforma-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-0F172A?style=flat-square" alt="macOS, Windows y Linux">
  <a href="https://agentclientprotocol.com"><img src="https://img.shields.io/badge/protocolo-ACP-0EA5E9?style=flat-square" alt="Agent Client Protocol"></a>
  <img src="https://img.shields.io/badge/Discord-bot-5865F2?style=flat-square&logo=discord&logoColor=white" alt="Bot de Discord">
  <img src="https://img.shields.io/badge/acceso_remoto-WebRTC-0F766E?style=flat-square&logo=webrtc&logoColor=white" alt="Acceso remoto por WebRTC">
  <a href="https://github.com/douglasjunior/agent-remote-control/pulls"><img src="https://img.shields.io/badge/PRs-bienvenidos-22C55E?style=flat-square" alt="PRs bienvenidos"></a>
</p>

<p align="center">
  <a href="#-instalación"><b>Instalación</b></a> ·
  <a href="#-primer-inicio">Primer inicio</a> ·
  <a href="#-cómo-usar-arc">Cómo usar ARC</a> ·
  <a href="#-úsalo-desde-tu-teléfono">Teléfono</a> ·
  <a href="#-discord">Discord</a> ·
  <a href="#-solución-de-problemas-y-preguntas-frecuentes">Preguntas</a> ·
  <a href="#-para-desarrolladores">Desarrolladores</a> ·
  <a href="#-licencia">Licencia</a>
</p>

---

## 💡 ¿Qué es ARC?

<p align="center">
  <img src=".github/assets/demo.gif" alt="ARC en acción: un pedido escrito en el chat, un equipo de agentes de IA construyendo la app, la app funcionando en vivo junto al chat y el tablero siguiendo cada tarea." width="100%">
</p>

Los agentes de IA para programar son geniales, siempre que estés frente a la terminal donde corren. **Agent Remote Control (ARC)** es una app de escritorio que pone las CLI de agentes que ya usas (Claude Code, Codex, Copilot, Cursor, Antigravity, OpenCode) detrás de una interfaz web y de un bot de Discord, y las organiza en un equipo de agentes especializados. Pide una funcionalidad desde tu teléfono y el equipo la entiende, la planifica, escribe el código, lo revisa y abre el pull request, en tu máquina, con tus repositorios y tus inicios de sesión.

**Lo que obtienes**

- 📱 **Tu equipo de desarrollo con IA en el teléfono o en cualquier navegador.** Escanea un código QR y la página habla con tu máquina por una conexión cifrada de extremo a extremo, sin abrir puertos y sin VPN.
- 👥 **Un equipo, no un solo agente.** Un agente CEO habla contigo y delega en los agentes Product Owner, UX/UI Designer, Tech Lead, Developer, Code Reviewer, QA y Git Ops.
- 🔌 **Usa tu propio agente.** Hay seis CLI de agentes compatibles. Eliges el agente, el modelo y el esfuerzo de todo el equipo o de cada rol, y guardas la elección como un squad.
- 📋 **Un tablero por conversación.** Las funcionalidades y las tareas pasan por sus estados mientras miras, del backlog a terminado, con todo el historial.
- 🙋 **Los agentes preguntan, tú respondes.** Cuando algo es ambiguo te preguntan, una pregunta a la vez.
- 👀 **Mira el trabajo en vivo.** El razonamiento y las llamadas a herramientas aparecen en el feed al momento. Redirige o detén un turno cuando quieras.
- 🖥️ **Mira lo que construye.** Empieza un proyecto desde una plantilla y míralo funcionando junto al chat.
- 🔔 **Notificaciones.** Tu teléfono te avisa cuando un agente tiene una pregunta o termina un turno.
- 🏠 **Autoalojado, con tus credenciales.** Los repositorios, las claves SSH y los inicios de sesión de las CLI se quedan en tu máquina. Sin claves de API extra: ARC reutiliza las suscripciones que ya tienes.

> [!WARNING]
> **Los agentes corren con autonomía total en tu máquina.** Claude Code corre en modo `bypassPermissions`, Copilot con `allow_all`, y Codex y Cursor sin aprobaciones ni sandbox. Cualquiera que pueda escribirle al bot de Discord, o que tenga el **token de acceso** de la interfaz web, puede ejecutar comandos con tus credenciales. Mantén el bot en un **servidor privado** con personas de confianza, nunca compartas el token ni un enlace que lo lleve, y considera una máquina dedicada, una VM o un contenedor para cualquier cosa sensible.

## 📦 Instalación

ARC es gratuito y funciona en Windows, macOS y Linux. Elige tu computadora y haz clic en su botón para descargar la versión más reciente.

<table>
  <tr>
    <td><b>Windows</b></td>
    <td><a href="https://apps.microsoft.com/detail/9NQPBTZB29N2"><img src="https://get.microsoft.com/images/es%20dark.svg" alt="Obtenlo de Microsoft" height="44"></a></td>
  </tr>
  <tr>
    <td><b>Mac</b> con Apple Silicon<br><sub>M1, M2, M3, M4 o posterior</sub></td>
    <td><a href="https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-arm64.dmg"><img src="https://img.shields.io/badge/Descargar_para-Apple_Silicon-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Descargar para Mac con Apple Silicon"></a></td>
  </tr>
  <tr>
    <td><b>Mac</b> con Intel</td>
    <td><a href="https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-x64.dmg"><img src="https://img.shields.io/badge/Descargar_para-Mac_Intel-000000?style=for-the-badge&logo=apple&logoColor=white" alt="Descargar para Mac con Intel"></a></td>
  </tr>
  <tr>
    <td><b>Linux</b></td>
    <td><a href="https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-x86_64.AppImage"><img src="https://img.shields.io/badge/Descargar-AppImage-FCC624?style=for-the-badge&logo=linux&logoColor=black" alt="Descargar el AppImage para Linux"></a></td>
  </tr>
</table>

¿No sabes qué Mac tienes? Abre el menú Apple › **Acerca de este Mac**: dice **Chip Apple M…** en Apple Silicon y **Procesador Intel** en Intel.

**Después:**

- **Windows:** Microsoft Store instala ARC y lo mantiene actualizado. ¿Prefieres un instalador? Descarga el [`.exe`](https://github.com/douglasjunior/agent-remote-control/releases/latest/download/ARC-x64.exe); Windows puede decir "Windows protegió su PC" porque el instalador es nuevo: haz clic en **Más información** y luego en **Ejecutar de todas formas**.
- **Mac:** abre el archivo descargado y arrastra **ARC** a **Aplicaciones**.
- **Linux:** permite que el archivo se ejecute como programa (clic derecho › **Propiedades** › **Permisos**, o `chmod +x ARC-x86_64.AppImage`) y ábrelo.

ARC se actualiza solo: cuando hay una versión nueva lista, **Reiniciar para actualizar** aparece en la ventana y en el menú de la bandeja. Si hay agentes trabajando, pregunta antes de reiniciar, porque el reinicio los detiene. Instalado desde Microsoft Store, ARC muestra **Actualizar en Microsoft Store**, que abre su página en la Store.

Todos los archivos de todas las versiones están en [GitHub Releases](https://github.com/douglasjunior/agent-remote-control/releases).

**Otras formas de ejecutarlo:** [Docker](docs/DOCKER.md) para un servidor o una máquina sin pantalla, o [desde el código fuente](docs/DEVELOPMENT.md) si quieres modificarlo (documentación en inglés).

## 🤖 Agentes compatibles

ARC ejecuta las CLI de agentes que ya están en tu computadora y no instala ninguna. En el primer inicio lista las que encontró y enlaza la página de instalación de las que faltan; necesitas al menos una, y puedes iniciar sesión en ella desde el propio ARC.

| Agente | Instalación |
|---|---|
| Claude Code | [code.claude.com](https://code.claude.com/docs/en/setup) |
| OpenAI Codex | [developers.openai.com](https://developers.openai.com/codex/cli) |
| GitHub Copilot | [docs.github.com](https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli) |
| Cursor | [cursor.com](https://cursor.com/cli) |
| Google Antigravity | [antigravity.google](https://antigravity.google/) |
| OpenCode | [opencode.ai](https://opencode.ai/docs/) (funciona con sus modelos gratuitos y locales, sin iniciar sesión) |

Los proyectos que crea ARC necesitan [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org/en/download) 24 o más reciente y [pnpm](https://pnpm.io/installation) 10 o más reciente en tu equipo. El primer inicio los comprueba (Ajustes › General vuelve a comprobarlos) y explica cómo instalar lo que falta; en macOS puede abrir el instalador de las Xcode Command Line Tools para Git. ARC en sí funciona sin ellos.

## 🚀 Primer inicio

El primer inicio pregunta **dónde guardar tus proyectos** (la carpeta donde ARC crea los repositorios; los Ajustes y el menú de la bandeja la cambian después) y luego abre un asistente corto:

1. **Herramientas.** ARC comprueba Git, Node.js y pnpm, que usan los proyectos; puedes omitir lo que no necesites.
2. **Agentes.** Lista las CLI de agentes que encontró, enlaza la página de instalación de las que faltan e inicia sesión en una.
3. **Acceso remoto** (opcional). Actívalo para obtener el código QR que vincula tu teléfono.
4. **Empieza una conversación.** Elige un primer mensaje sugerido para el CEO, como crear una app nueva, o sáltalo y escribe el tuyo.

Puedes saltarte el asistente; la elección se recuerda, y los Ajustes tienen las mismas opciones cuando las necesites.

## 🧭 Cómo usar ARC

- **Conversaciones.** Cada conversación es una misión con su propio equipo, tablero y sesiones. Aparecen en la barra lateral, donde puedes renombrarlas o archivarlas. Escribe lo que quieres en el campo de mensaje; adjunta archivos e imágenes o graba un mensaje de voz.
- **El equipo.** El **CEO** es con quien hablas: convierte tu pedido en tareas y delega cada una en el agente adecuado, en paralelo cuando puede. El **Product Owner** escribe los requisitos, el **UX/UI Designer** el diseño (con un prototipo funcionando), el **Tech Lead** la solución técnica, el **Developer** el código y las pruebas, **Git Ops** el pull request, el **Code Reviewer** lo revisa y **QA** lo prueba como un usuario real. Un agente de **IT Support**, solo si aceptas, prepara tu máquina. [Conoce al equipo](docs/ARCHITECTURE.md#meet-the-team) tiene los detalles (en inglés).
- **El tablero.** Cada conversación guarda funcionalidades y tareas como árbol o como kanban. Los agentes leen y escriben sus propias tareas; tú puedes crear tareas y enviar una sencilla directo a desarrollo.
- **Preguntas.** Un agente que necesita una decisión te pregunta en el chat. Una pregunta sin respuesta vence a los cinco minutos y se asume la respuesta recomendada.
- **Proyectos y vista previa.** Pide al CEO que cree un proyecto y crea un repositorio desde una plantilla (hoy, una app web en React). El ícono de monitor del encabezado abre una vista previa en vivo junto al chat, con recargar y abrir en una pestaña nueva.
- **Squads.** En los **Ajustes** de una conversación, elige el agente, el modelo y el esfuerzo de cada rol. **Guardar como squad** guarda la elección, **Aplicar squad** la reutiliza, y un squad puede ser el predeterminado de las conversaciones nuevas.
- **Redirigir o detener.** Envía un mensaje mientras un agente trabaja, o cancela el turno.
- **Skills.** Los agentes leen guías cortas llamadas skills cuando una tarea lo requiere. El ícono de libro del encabezado las lista. Pide al CEO que cree una, por ejemplo "una skill que enseñe a QA a probar nuestra app de Electron".
- **Ajustes.** El ícono de engranaje abre todas las opciones: agentes, squads, skills, red, Discord, voz y el resto. [Configuration](docs/CONFIGURATION.md) las lista (en inglés).

## 📱 Úsalo desde tu teléfono

1. Abre ARC y activa el **acceso remoto** (en el asistente o en los Ajustes).
2. Haz clic en **Abrir en otro dispositivo** en la barra superior y escanea el código QR con la cámara del teléfono. La página se abre con la sesión iniciada y, desde una conversación, abre esa misma conversación.
3. Activa **Notificarme en este dispositivo** en Ajustes › General para recibir un aviso cuando un agente haga una pregunta, termine un turno o se detenga.

Un teléfono en la misma red Wi-Fi también puede abrir ARC sin acceso remoto: en Ajustes › Red, cambia **Escuchar en** a `0.0.0.0` y, después del reinicio, el código QR y el enlace de cada dirección de red de tu computadora aparecen justo debajo, solo en esa computadora. La app de escritorio mantiene el mismo puerto de un inicio a otro, así que el enlace no cambia. Un servidor iniciado desde una terminal o con Docker también muestra un código QR de su dirección de red local al arrancar.

> [!IMPORTANT]
> El acceso remoto carga la página desde un **servidor de señalización** que solo presenta tu teléfono a tu computadora; tus mensajes viajan cifrados de extremo a extremo y nunca pasan por él. Aun así, quien opera ese servidor podría entregar una página que lea tu token de acceso, así que usa uno en el que confíes, o [aloja el tuyo](docs/remote-access.md). [Interfaz web y acceso remoto](docs/WEB.md) explica los detalles y el servidor público que ofrece el autor, bajo tu propio riesgo (en inglés).

## 💬 Discord

ARC también funciona como bot de Discord: invítalo a un servidor privado, menciónalo en un canal (abre un hilo por tarea) o envíale un mensaje directo, y responde el mismo equipo. Crear el bot lleva unos minutos: consulta [docs/DISCORD.md](docs/DISCORD.md) (en inglés).

## 🛟 Solución de problemas y preguntas frecuentes

<details>
<summary><b>Un agente aparece como "No instalado"</b></summary>

Instala la CLI con las instrucciones del fabricante (la tabla de agentes de arriba, o el enlace en Ajustes › Agentes) y haz clic en **Comprobar de nuevo**. Una app de escritorio no siempre ve el mismo `PATH` que tu terminal: ARC suma el `PATH` de tu shell de inicio de sesión al suyo, así que, si la CLI funciona en una terminal pero no en ARC, comprueba que su carpeta esté en el perfil de tu shell (`.zshrc`, `.bashrc`, ...) y reinicia ARC.

</details>

<details>
<summary><b>macOS pide el ítem "ARC Safe Storage" del llavero</b></summary>

Es la clave que ARC usa para cifrar los datos locales de su ventana (cookies y similares), guardada en tu llavero de inicio de sesión. Electron, el framework con el que está hecho ARC, la crea, y nunca sale de tu Mac. Haz clic en **Permitir siempre**.

</details>

<details>
<summary><b>SmartScreen de Windows bloquea el instalador</b></summary>

El instalador todavía no tiene reputación. Haz clic en **Más información** y luego en **Ejecutar de todas formas**. Instalado desde Microsoft Store, este aviso no aparece.

</details>

<details>
<summary><b>El AppImage no se abre</b></summary>

Hazlo ejecutable (`chmod +x`). Trae su propia biblioteca FUSE y solo necesita el módulo FUSE del kernel y `fusermount3`, que las distribuciones de escritorio incluyen; en una instalación mínima, agrega el paquete `fuse3`.

</details>

<details>
<summary><b>El servidor no se inició</b></summary>

La pantalla de inicio ofrece **Reintentar** y **Abrir la carpeta de registros**. Los registros dicen cuál es el problema; la causa habitual es otro programa usando el puerto o una carpeta de datos dañada. Si abres un issue, adjunta los registros después de quitar cualquier dato privado.

</details>

<details>
<summary><b>El micrófono pide descargar algo</b></summary>

Los mensajes de voz se transcriben en tu computadora. La primera vez, ARC ofrece descargar `whisper-cli`, `ffmpeg` y un modelo de voz en su carpeta de datos. Elige el modelo y el dispositivo en Ajustes › Voz, o desactívalo.

</details>

<details>
<summary><b>¿Dónde están mis datos?</b></summary>

En la carpeta de datos de la app: `~/Library/Application Support/Agent Remote Control` en macOS, `%APPDATA%\Agent Remote Control` en Windows y `~/.config/Agent Remote Control` en Linux. Las conversaciones, el tablero y la configuración están en `data/arc.sqlite`, y tus propias skills en `data/skills/`. Tus repositorios están en la carpeta de proyectos que elegiste.

</details>

<details>
<summary><b>¿Cómo actualizo o desinstalo?</b></summary>

Las actualizaciones se descargan en segundo plano, y **Reiniciar para actualizar** en el menú de la bandeja o en la ventana las instala, después de que confirmes el reinicio si hay agentes trabajando. Microsoft Store instala las actualizaciones de la app instalada desde ella; **Actualizar en Microsoft Store** abre su página en la Store apenas hay una versión nueva. Para desinstalar, quita la app como siempre: muévela a la Papelera en macOS, usa **Aplicaciones** en la Configuración de Windows o borra el AppImage en Linux. Borra también la carpeta de datos de arriba para quitar sus datos.

</details>

## 🛠️ Para desarrolladores

La documentación técnica está en inglés:

- [Development](docs/DEVELOPMENT.md): ejecutar desde el código fuente, pruebas, la app de escritorio en desarrollo.
- [Build and release](docs/build-and-release.md): instaladores, firma y releases.
- [Configuration](docs/CONFIGURATION.md): todas las opciones y variables de entorno.
- [Docker](docs/DOCKER.md), [Discord](docs/DISCORD.md) y [Web interface](docs/WEB.md).
- [Remote access](docs/remote-access.md): el servidor de señalización y el relay TURN.

## 🧠 Cómo funciona

Un servidor NestJS ejecuta las CLI de agentes mediante el [Agent Client Protocol](https://agentclientprotocol.com) y sirve la interfaz web y el bot de Discord; la app de escritorio lo envuelve. Los diagramas, los módulos y el funcionamiento del equipo están en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 🤝 Contribuir

Las contribuciones son muy bienvenidas, desde reportes de errores e ideas hasta agentes y canales nuevos. Lee [CONTRIBUTING.md](CONTRIBUTING.md) y [AGENTS.md](AGENTS.md), haz un fork del repositorio y abre un pull request con [Conventional Commits](https://www.conventionalcommits.org/) en inglés. ¿Encontraste un error o tienes una idea? [Abre un issue](https://github.com/douglasjunior/agent-remote-control/issues).

## ⭐ Historial de estrellas

Si Agent Remote Control te ahorra un viaje al escritorio, considera darle una estrella. Ayuda a que otras personas encuentren el proyecto.

<a href="https://star-history.com/#douglasjunior/agent-remote-control&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=douglasjunior/agent-remote-control&type=Date&theme=dark">
    <img alt="Gráfico del historial de estrellas" src="https://api.star-history.com/svg?repos=douglasjunior/agent-remote-control&type=Date" width="600">
  </picture>
</a>

## 📄 Licencia

[MIT](LICENSE) © Douglas Nassif Roma Junior

---

## 🌐 Autor y más proyectos

<p align="center">
  <a href="https://douglasjunior.work">
    <img src="docs/portfolio-banner.svg" alt="Descubre más proyectos de código abierto de Douglas Junior" width="800" />
  </a>
</p>

<p align="center">
  Descubre más bibliotecas de código abierto, motores de animación y herramientas para desarrolladores en <a href="https://douglasjunior.work"><b>douglasjunior.work</b></a>.
</p>
