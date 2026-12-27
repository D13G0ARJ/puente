<div align="center">

<img src="docs/hero.png" alt="Puente: your Claude Code tabs in your pocket" width="100%">

<br>

**English** · [Español](README.es.md)

![Windows](https://img.shields.io/badge/PC-Windows%2010%20%2F%2011-0b0c10?logo=windows)
![Android](https://img.shields.io/badge/phone-Android%207%2B-0b0c10?logo=android)
![Claude Code](https://img.shields.io/badge/Claude%20Code-VS%20Code%20extension-0b0c10)
![Encryption](https://img.shields.io/badge/LAN-AES--256--GCM-4FD1A5)
[![License: MIT](https://img.shields.io/badge/license-MIT-0b0c10)](LICENSE)

</div>

---

You leave Claude Code working on three tabs, go make a coffee, and when you come back one of them has been waiting ten minutes for you to click **Allow**. Another one finished long ago and is waiting for your next instruction.

**Puente** ("bridge" in Spanish) puts all your Claude Code tabs on your Android phone. You can read what each one is doing, approve or reject permissions, answer Claude's questions and send new instructions without going back to the desk. It works with your normal Claude Code in VS Code, whatever account you log in with: no Remote Control, no cloud, nothing leaves your home network.

> The app interface is in Spanish.

## Features

| | |
|---|---|
| **Every tab at a glance** | All Claude Code tabs open in VS Code, with their project, title, last message, model and status: *Working*, *Asks for permission*, *Asks you*, or *Idle*. Tabs waiting for you go to the top. |
| **Progress and context** | Each tab shows how far along it is (*3/5 tasks* from Claude's task list, or *working for 8 min · 14 actions*) and how full its context is, so you know when it is about to summarize itself. |
| **Permissions** | When Claude wants to run a command or edit a file, you see exactly what it wants to do and tap **Allow** or **Reject**. Straight from the notification, too. |
| **Questions** | When Claude asks a multiple-choice question, you see the options and answer from the phone, or type your own answer. |
| **Send instructions** | Write to any tab from the phone. Puente types your message into that tab in VS Code, exactly as if you had typed it at the keyboard, so Claude treats it as a normal message from you. |
| **Readable conversations** | Full conversation with formatted text, code and lists. Tool calls are grouped (*Read Carrito.tsx · Edit pagos.ts…*) and you can open each one to see the command and its output. |
| **Agents** | See the subagents of each tab, which ones are still working, which model they use, and read their own conversation. |
| **Notifications** | Permissions, questions and "Claude finished" arrive as Android notifications with **Allow / Reject / Reply** buttons, even with the app closed. Each kind vibrates differently, so you can tell them apart without looking. You also get one heads-up when a conversation is close to its context limit. |
| **Smart routing** | Choose when permissions go to the phone: *when I'm away from the PC* (no keyboard or mouse for a few minutes), *always*, or *never*. If the phone is not reachable, they go back to VS Code so Claude is never stuck. |
| **Status panel** | Like `/status` in VS Code: model, permission mode, context, estimated cost, time, lines changed and tokens per model. It is read from local files, so it uses no tokens. |
| **Slash commands** | Type `/` to pick `/compact`, `/clear`, `/model` or one of your own skills and commands. |
| **Recent conversations** | Read the conversations of the last 7 days, including tabs you already closed. |
| **Open on the PC** | Continue a closed conversation in VS Code with one tap, or start a new one in a recent project with a first message. If the project is not open, Puente opens its VS Code window. |
| **Model** | Switch the model of an open tab (Puente sends `/model` to it) or pick the model new tabs start with. |
| **Comfortable reading** | Four text sizes, light theme, haptic feedback. |
| **Zero setup networking** | The phone finds the PC on your Wi-Fi by itself. Pair once with a 6-digit code. |

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/pestanas.png" width="200"><br><sub>All your tabs</sub></td>
    <td align="center"><img src="docs/screenshots/permiso.png" width="200"><br><sub>Approve a permission</sub></td>
    <td align="center"><img src="docs/screenshots/pregunta.png" width="200"><br><sub>Answer a question</sub></td>
    <td align="center"><img src="docs/screenshots/conversacion.png" width="200"><br><sub>Read the conversation</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/acciones.png" width="200"><br><sub>What Claude did</sub></td>
    <td align="center"><img src="docs/screenshots/agentes.png" width="200"><br><sub>Agents</sub></td>
    <td align="center"><img src="docs/screenshots/ajustes.png" width="200"><br><sub>Settings</sub></td>
    <td align="center"><img src="docs/screenshots/codigo.png" width="200"><br><sub>Pairing</sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="docs/screenshots/pc.png" width="420"><br><sub>PC app (lives in the system tray)</sub></td>
    <td align="center" colspan="2"><img src="docs/screenshots/pc-codigo.png" width="420"><br><sub>Pairing code on the PC</sub></td>
  </tr>
</table>

### New in 1.5

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/progreso.png" width="160"><br><sub>Progress and context</sub></td>
    <td align="center"><img src="docs/screenshots/estado.png" width="160"><br><sub>Status panel</sub></td>
    <td align="center"><img src="docs/screenshots/comandos.png" width="160"><br><sub>Slash commands</sub></td>
    <td align="center"><img src="docs/screenshots/continuar.png" width="160"><br><sub>Continue on the PC</sub></td>
    <td align="center"><img src="docs/screenshots/nueva.png" width="160"><br><sub>New conversation on the PC</sub></td>
  </tr>
</table>

<sub>Screenshots use made-up example projects.</sub>

## How it works

```
 ┌──────────────── PC (Windows) ────────────────┐          ┌──── Phone (Android) ────┐
 │                                              │          │                         │
 │  VS Code + Claude Code                       │          │  Puente app             │
 │    │  hooks (permission, question, stop)     │  Wi-Fi   │   · tabs and chats      │
 │    ▼                                         │◄────────►│   · approve / answer    │
 │  Puente (tray app) ── reads ~/.claude ───────│ AES-GCM  │   · send instructions   │
 │    │                                         │          │  Background service     │
 │    └─ types your messages into VS Code       │          │   · notifications       │
 └──────────────────────────────────────────────┘          └─────────────────────────┘
```

- **Reading.** Claude Code keeps every open tab in `~/.claude/sessions` and every conversation in `~/.claude/projects`. Puente reads those files (read-only) and sends the changes to the phone as they happen.
- **Permissions and questions.** Puente adds four [hooks](https://code.claude.com/docs/en/hooks) to your Claude Code `settings.json` (it saves a backup first). When Claude asks for a permission or a question, the hook asks Puente, and Puente waits for your answer on the phone. If Puente is closed, the hooks do nothing and Claude Code works exactly as before.
- **Sending messages.** Your message is typed into the right VS Code tab, as if you typed it yourself. Claude Code only trusts what you type in the tab; text injected through hooks is treated as untrusted and Claude may refuse to act on it.
- **No extra token usage.** Puente never calls the Claude API and never keeps a tab "listening". Claude only works when you ask it to.

## Security

Puente only works on your local network and everything between the phone and the PC is encrypted.

- **Pairing.** Phone and PC agree on a secret key with ECDH (P-256). The 6-digit code shown on the PC is mixed into the key (HKDF), and each side proves it has the same key before anything else. The code never travels over the network, so someone listening on the Wi-Fi cannot pair or read anything.
- **Every connection.** New keys per connection (one per direction), and every message is encrypted with **AES-256-GCM**.
- **Notification buttons.** *Allow / Reject / Reply* from the notification are encrypted too, carry a timestamp and a one-time nonce, so a captured request cannot be replayed.
- **Pairing protection.** One pairing at a time, codes expire, and pairing locks after repeated wrong codes.
- **Revoking.** Remove a phone from the PC app and it is disconnected immediately.
- **Local only.** The PC app listens on your network (TCP 8795, UDP 8796 for discovery) and only accepts browser requests from the phone app itself.

## Install

1. **PC.** Download the installer (`Puente-Setup-x.y.z.exe`) from [Releases](../../releases/latest) and install it. Puente lives in the system tray and starts with Windows (you can turn that off). If Windows Firewall asks, allow it on **private networks**.
2. **Hooks.** Open Puente from the tray and click **Install hooks**. Tabs that were already open need a reload: in VS Code, `Ctrl+Shift+P` → *Developer: Reload Window*.
3. **Phone.** Install `Puente-x.y.z.apk` from [Releases](../../releases/latest) (allow installing from your browser if Android asks). Open it on the same Wi-Fi as the PC, tap your PC and type the 6-digit code it shows.
4. **Notifications.** Allow notifications when the app asks. On Xiaomi, Huawei and similar phones also allow *Autostart* and set battery to *No restrictions*, or Android will close the background service.

The first time Puente sends a message to VS Code, VS Code asks *"Allow an extension to open this URI?"*. Tick *Do not ask again* and accept.

## Build from source

**PC** (Node.js 20+):

```bash
cd pc
npm install
npm start          # run
npm run dist       # build the installer in pc/dist
```

**Phone** (Node.js 20+, Android Studio / JDK 21):

```bash
cd movil
npm install
npm run android    # build the web app and sync it into android/
cd android
./gradlew assembleRelease
```

To sign the APK, create `movil/android/keystore.properties` with `storeFile`, `storePassword`, `keyAlias` and `keyPassword`. It is ignored by git.

## Project structure

```
pc/              Electron tray app
  main.js        window, tray, IPC
  src/server.js  HTTP + WebSocket server, pairing, permissions, message queue
  src/sesiones.js  reads Claude Code tabs and transcripts
  src/hooks.js   installs / removes the hooks in settings.json
  src/despertar.js types messages into VS Code (Windows SendInput)
  src/cifra.js   pairing and AES-GCM encryption
  hook/          the hook script Claude Code runs
movil/           Capacitor + React app
  src/           screens, connection, WebCrypto encryption
  android/       background service and notifications (Java)
```

## FAQ

**Does it work outside my home?** No. Puente only works when the phone and the PC are on the same network. That is on purpose.

**Does it work with the Claude Code CLI in a terminal?** Reading, permissions and questions work for any Claude Code session that loads the hooks. Typing messages from the phone is built for the VS Code extension.

**Can I change the model of a tab that is already open?** Yes. In the model sheet, Puente sends `/model` to that tab, as if you typed it in VS Code. You can also pick the model for new tabs.

**Does Puente use extra tokens?** No. The lists, progress, context and Status panel are read from Claude Code's files on your PC. Among the commands, `/model` and `/clear` use no tokens, `/compact` does (Claude writes a summary), and a skill costs the same as a normal message.

**What happens if my PC is locked?** Windows does not let any app type into a locked session, so messages from the phone cannot be delivered while it is locked. After unlocking, tap *Reintentar en VS Code* (retry) in the conversation. Reading, permissions and questions keep working.

## License

[MIT](LICENSE). Puente is an independent project and is not affiliated with Anthropic.
