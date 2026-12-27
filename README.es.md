<div align="center">

<img src="docs/hero.es.png" alt="Puente: Claude Code en tu bolsillo" width="100%">

<br>

[English](README.md) · **Español**

![Windows](https://img.shields.io/badge/PC-Windows%2010%20%2F%2011-0b0c10?logo=windows)
![Android](https://img.shields.io/badge/tel%C3%A9fono-Android%207%2B-0b0c10?logo=android)
![Claude Code](https://img.shields.io/badge/Claude%20Code-extensi%C3%B3n%20de%20VS%20Code-0b0c10)
![Cifrado](https://img.shields.io/badge/red%20local-AES--256--GCM-4FD1A5)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-0b0c10)](LICENSE)

</div>

---

Dejas a Claude Code trabajando en tres pestañas, vas por un café y, al volver, una lleva diez minutos esperando a que pulses **Permitir**. Otra terminó hace rato y está esperando tu siguiente instrucción.

**Puente** pone todas tus pestañas de Claude Code en tu teléfono Android. Puedes leer qué está haciendo cada una, aprobar o rechazar permisos, responder las preguntas de Claude y mandar instrucciones nuevas sin volver al escritorio. Funciona con tu Claude Code de siempre en VS Code, entres con la cuenta que entres: sin Remote Control, sin nube, nada sale de tu red de casa.

## Funciones

| | |
|---|---|
| **Todas las pestañas de un vistazo** | Cada pestaña de Claude Code abierta en VS Code, con su proyecto, título, último mensaje, modelo y estado: *Trabajando*, *Pide permiso*, *Te pregunta* o *Quieta*. Las que te esperan salen arriba. |
| **Progreso y contexto** | Cada pestaña muestra cuánto lleva (*3/5 tareas* de la lista de Claude, o *trabajando desde hace 8 min · 14 acciones*) y cuánto contexto ha usado, para saber cuándo está a punto de resumirse sola. |
| **Permisos** | Cuando Claude quiere ejecutar un comando o editar un archivo, ves exactamente qué quiere hacer y tocas **Aprobar** o **Rechazar**. También desde la notificación. |
| **Preguntas** | Cuando Claude te hace una pregunta con opciones, las ves en el teléfono y respondes, o escribes tu propia respuesta. |
| **Mandar instrucciones** | Escribe a cualquier pestaña desde el teléfono. Puente teclea tu mensaje en esa pestaña de VS Code, igual que si lo escribieras en el teclado, así Claude lo toma como un mensaje normal tuyo. |
| **Conversaciones legibles** | La conversación completa con formato, código y listas. Las herramientas se agrupan (*Leer Carrito.tsx · Editar pagos.ts…*) y puedes abrir cada una para ver el comando y su resultado. |
| **Agentes** | Los subagentes de cada pestaña: cuáles siguen trabajando, qué modelo usan, y su propia conversación. |
| **Notificaciones** | Permisos, preguntas y "Claude terminó" llegan como notificaciones de Android con botones **Aprobar / Rechazar / Responder**, aunque la app esté cerrada. Cada tipo vibra distinto, así sabes qué es sin mirar. Además te avisa una vez cuando una conversación está cerca de llenar su contexto. |
| **Reparto inteligente** | Eliges cuándo van los permisos al teléfono: *si no estoy en el PC* (sin teclado ni ratón durante unos minutos), *siempre* o *nunca*. Si el teléfono no está al alcance, vuelven a VS Code para que Claude nunca se quede trabado. |
| **Panel Estado** | Como `/status` en VS Code: modelo, modo de permisos, contexto, costo estimado, tiempo, líneas cambiadas y tokens por modelo. Se lee de archivos locales, así que no gasta tokens. |
| **Comandos de barra** | Escribe `/` para elegir `/compact`, `/clear`, `/model` o uno de tus skills y comandos. |
| **Conversaciones recientes** | Lee las conversaciones de los últimos 7 días, también de pestañas que ya cerraste. |
| **Abrir en la PC** | Continúa en VS Code una conversación cerrada con un toque, o empieza una nueva en un proyecto reciente con un primer mensaje. Si el proyecto no está abierto, Puente abre su ventana de VS Code. |
| **Modelo** | Cambia el modelo de una pestaña abierta (Puente le manda `/model`) o elige con qué modelo arrancan las pestañas nuevas. |
| **Lectura cómoda** | Cuatro tamaños de letra, tema claro y vibración al tocar. |
| **Sin configurar la red** | El teléfono encuentra solo al PC en tu WiFi. Emparejas una vez con un código de 6 cifras. |

## Capturas

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/pestanas.png" width="200"><br><sub>Todas tus pestañas</sub></td>
    <td align="center"><img src="docs/screenshots/permiso.png" width="200"><br><sub>Aprobar un permiso</sub></td>
    <td align="center"><img src="docs/screenshots/pregunta.png" width="200"><br><sub>Responder una pregunta</sub></td>
    <td align="center"><img src="docs/screenshots/conversacion.png" width="200"><br><sub>Leer la conversación</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/acciones.png" width="200"><br><sub>Lo que hizo Claude</sub></td>
    <td align="center"><img src="docs/screenshots/agentes.png" width="200"><br><sub>Agentes</sub></td>
    <td align="center"><img src="docs/screenshots/ajustes.png" width="200"><br><sub>Ajustes</sub></td>
    <td align="center"><img src="docs/screenshots/codigo.png" width="200"><br><sub>Emparejar</sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="docs/screenshots/pc.png" width="420"><br><sub>App del PC (vive en la bandeja del sistema)</sub></td>
    <td align="center" colspan="2"><img src="docs/screenshots/pc-codigo.png" width="420"><br><sub>Código de emparejamiento en el PC</sub></td>
  </tr>
</table>

### Novedades de la 1.5

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/progreso.png" width="160"><br><sub>Progreso y contexto</sub></td>
    <td align="center"><img src="docs/screenshots/estado.png" width="160"><br><sub>Panel Estado</sub></td>
    <td align="center"><img src="docs/screenshots/comandos.png" width="160"><br><sub>Comandos de barra</sub></td>
    <td align="center"><img src="docs/screenshots/continuar.png" width="160"><br><sub>Continuar en la PC</sub></td>
    <td align="center"><img src="docs/screenshots/nueva.png" width="160"><br><sub>Nueva conversación en la PC</sub></td>
  </tr>
</table>

<sub>Las capturas usan proyectos de ejemplo inventados.</sub>

## Cómo funciona

```
 ┌──────────────── PC (Windows) ────────────────┐          ┌──── Teléfono (Android) ─┐
 │                                              │          │                         │
 │  VS Code + Claude Code                       │          │  App Puente             │
 │    │  hooks (permiso, pregunta, fin)         │   WiFi   │   · pestañas y chats    │
 │    ▼                                         │◄────────►│   · aprobar / responder │
 │  Puente (bandeja) ── lee ~/.claude ──────────│ AES-GCM  │   · mandar instrucciones│
 │    │                                         │          │  Servicio de fondo      │
 │    └─ teclea tus mensajes en VS Code         │          │   · notificaciones      │
 └──────────────────────────────────────────────┘          └─────────────────────────┘
```

- **Lectura.** Claude Code guarda cada pestaña abierta en `~/.claude/sessions` y cada conversación en `~/.claude/projects`. Puente lee esos archivos (solo lectura) y manda los cambios al teléfono al momento.
- **Permisos y preguntas.** Puente agrega cuatro [hooks](https://code.claude.com/docs/en/hooks) a tu `settings.json` de Claude Code (antes guarda una copia). Cuando Claude pide un permiso o hace una pregunta, el hook le pregunta a Puente, y Puente espera tu respuesta en el teléfono. Si Puente está cerrado, los hooks no hacen nada y Claude Code funciona igual que siempre.
- **Mandar mensajes.** Tu mensaje se teclea en la pestaña correcta de VS Code, como si lo escribieras tú. Claude Code solo confía en lo que se escribe en la pestaña; el texto que llega por hooks lo trata como no confiable y Claude puede negarse a actuar.
- **Sin gastar tokens de más.** Puente nunca llama a la API de Claude y nunca deja una pestaña "escuchando". Claude solo trabaja cuando tú se lo pides.

## Seguridad

Puente solo funciona en tu red local y todo lo que va entre el teléfono y el PC va cifrado.

- **Emparejar.** El teléfono y el PC acuerdan una clave secreta con ECDH (P-256). El código de 6 cifras que muestra el PC se mezcla con la clave (HKDF) y cada lado demuestra que tiene la misma clave antes de nada más. El código nunca viaja por la red: alguien conectado a tu WiFi no puede emparejarse ni leer nada.
- **Cada conexión.** Claves nuevas en cada conexión (una por sentido) y cada mensaje cifrado con **AES-256-GCM**.
- **Botones de la notificación.** *Aprobar / Rechazar / Responder* desde la notificación también van cifrados, con hora y un número de un solo uso: una petición copiada no se puede repetir.
- **Protección del emparejamiento.** Un emparejamiento a la vez, los códigos vencen y se bloquea tras varios códigos equivocados.
- **Quitar un teléfono.** Lo quitas desde la app del PC y queda desconectado al instante.
- **Solo local.** La app del PC escucha en tu red (TCP 8795, UDP 8796 para encontrarla) y solo acepta peticiones de navegador de la propia app del teléfono.

## Instalación

1. **PC.** Descarga el instalador (`Puente-Setup-x.y.z.exe`) de [Releases](../../releases/latest) e instálalo. Puente vive en la bandeja del sistema y arranca con Windows (se puede desactivar). Si el Firewall de Windows pregunta, permítelo en **redes privadas**.
2. **Hooks.** Abre Puente desde la bandeja y pulsa **Instalar hooks**. Las pestañas que ya estaban abiertas necesitan recargarse: en VS Code, `Ctrl+Shift+P` → *Developer: Reload Window*.
3. **Teléfono.** Instala `Puente-x.y.z.apk` de [Releases](../../releases/latest) (permite instalar desde el navegador si Android lo pide). Ábrela en la misma WiFi que el PC, toca tu PC y escribe el código de 6 cifras que aparece.
4. **Notificaciones.** Permite las notificaciones cuando la app lo pida. En Xiaomi, Huawei y parecidos, activa también *Inicio automático* y pon la batería en *Sin restricciones*; si no, Android cierra el servicio de fondo.

La primera vez que Puente manda un mensaje a VS Code, VS Code pregunta *"Allow an extension to open this URI?"*. Marca *Do not ask again* y acepta.

## Compilar desde el código

**PC** (Node.js 20+):

```bash
cd pc
npm install
npm start          # abrir
npm run dist       # crear el instalador en pc/dist
```

**Teléfono** (Node.js 20+, Android Studio / JDK 21):

```bash
cd movil
npm install
npm run android    # compilar la app web y copiarla a android/
cd android
./gradlew assembleRelease
```

Para firmar el APK, crea `movil/android/keystore.properties` con `storeFile`, `storePassword`, `keyAlias` y `keyPassword`. Git lo ignora.

## Estructura

```
pc/              App de bandeja (Electron)
  main.js        ventana, bandeja, IPC
  src/server.js  servidor HTTP + WebSocket, emparejar, permisos, cola de mensajes
  src/sesiones.js  lee las pestañas y conversaciones de Claude Code
  src/hooks.js   pone / quita los hooks en settings.json
  src/despertar.js teclea los mensajes en VS Code (SendInput de Windows)
  src/cifra.js   emparejamiento y cifrado AES-GCM
  hook/          el script que ejecuta Claude Code
movil/           App de Capacitor + React
  src/           pantallas, conexión, cifrado con WebCrypto
  android/       servicio de fondo y notificaciones (Java)
```

## Preguntas frecuentes

**¿Funciona fuera de casa?** No. Puente solo funciona con el teléfono y el PC en la misma red. Es a propósito.

**¿Funciona con Claude Code en la terminal?** Leer, permisos y preguntas funcionan en cualquier sesión de Claude Code que cargue los hooks. Escribir mensajes desde el teléfono está hecho para la extensión de VS Code.

**¿Puedo cambiar el modelo de una pestaña ya abierta?** Sí. En la hoja del modelo, Puente le manda `/model` a esa pestaña, como si lo escribieras en VS Code. También puedes elegir el modelo de las pestañas nuevas.

**¿Puente gasta más tokens?** No. La lista, el progreso, el contexto y el panel Estado se leen de los archivos de Claude Code en tu PC. De los comandos, `/model` y `/clear` no gastan tokens, `/compact` sí (Claude escribe un resumen) y un skill gasta lo mismo que un mensaje normal.

**¿Qué pasa si el PC está bloqueado?** Windows no deja que ninguna app escriba en una sesión bloqueada, así que los mensajes del teléfono no se pueden entregar mientras esté bloqueado. Al desbloquear, toca *Reintentar en VS Code* en la conversación. Leer, permisos y preguntas siguen funcionando.

## Licencia

[MIT](LICENSE). Puente es un proyecto independiente y no está afiliado a Anthropic.
