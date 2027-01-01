# Hatsune Miku desktop buddy

A 3D companion for Windows who lives on your desktop. She sits on your windows, talks with you,
remembers what you tell her, dances, teases you and does small things on your PC when you ask.

![Miku sits on a window and talks, asks before she types into it, and holds up her hand for a high five](docs/buddy.png)

The pictures show her with a Miku model by rurune. Its terms don't allow passing it on, so the app
comes with a free sample avatar instead: [add a model of your own](#make-her-yours).

## What she does

**Talks.** Press Ctrl+Alt+M or the microphone and just talk. She answers when you pause, and you
can talk over her to stop her. Other programs are turned down during a call, or she would take
your music for you. Go quiet and she pokes you twice, then hangs up. The microphone is on only
while its button is red: press it again, press Esc or click her to hang up. You can type instead:
click her.

**Has feelings.** With Antigravity or Gemini she hears how you say something, not just the words.
Every reply comes with a mood that sets her face, her voice and how she holds herself: over 30 of
them, from laughing and shy to furious, scolding and crying.

![Twelve of her faces](docs/faces.png)

**Moves.** About 40 gestures and dances, which she picks while she talks. Ask for one ("do the
floss") or use "Do this" in the tray menu. Ask for a **high five** and slap her hand with the
mouse. Left alone she does small things by herself, strolls about and yawns at night. With
Windows' animation effects off she only moves when asked.

![Dances and gestures: disco, floss, twist, robot, victory jump, hug, scolding, facepalm, yawn and more](docs/moves.png)

**Sits on your windows.** She sits on top of the window you use, rides along when it moves and
hops over when you change windows. Without room above it, as when it is maximised, she sits on the
taskbar. Drag her anywhere to have her stand there; say "sit", or drop her on a window's top edge,
to put her back. **Scroll over her to make her bigger or smaller.**

**Remembers.** Every chat is saved as Markdown in `%USERPROFILE%\.miku-desktop\memory`, and all
brains share it. `chats` has a file per day; `topics` has one per thing she noted about you, linked
to related topics and to the moment you said it, so Obsidian can show it as a graph. When you
mention something from before she looks it up, says when it was and shows the source. Edit or
delete the files to correct her or make her forget.

**Looks things up.** With Antigravity she searches the web for news, weather, scores and facts and
tells you the answer. With the other brains she opens the search in your browser.

**Does things for you**, only when you ask:

| | |
|---|---|
| Right away | open an app, a website or one of your documents; search Google or YouTube; play a song in Spotify; pause, skip, volume |
| After you click Yes, each time | type or replace text in a window, press a button or menu, use a shortcut such as save, undo or bold |
| Never | delete files, close programs, touch a terminal, or act on windows that look private |

What she wants to type is shown to you first. If web pages or a picture of your screen had a part
in her answer, she asks before everything. To start a song she presses play in Spotify's own
window, which works while Spotify is in English.

**Keeps you company at work.** She knows which app and window title you have in front and remarks
on it every few minutes, and looks at the window itself when you ask her to. After 45 minutes
without a break she walks over to your mouse and jumps until you notice. She stays quiet in
meetings and full screen. All of it can be changed or switched off in her settings.

**Savage mode** is a switch in her settings for roasts without mercy. She still stops when you say
so and is kind when you are down.

## Install

Download the installer from the
[latest release](https://github.com/tejeshwarv16/hatsune-miku-desktop-buddy/releases/latest) and
run it. You need 64-bit Windows; she is made for and tested on Windows 11. The installer isn't
signed, so Windows may warn that it doesn't know the publisher: choose "More info", then "Run
anyway", or [build it yourself](#build). To remove her, use Windows' installed apps.

Click her, open the settings and pick a brain:

| Brain | Needs | Hears your voice | Web answers |
|---|---|---|---|
| Antigravity | Google's [Antigravity CLI](https://antigravity.google/docs/cli), signed in. Uses your Google plan's limits | yes | yes |
| Gemini API key | A key from [AI Studio](https://aistudio.google.com/api-keys) | yes | no |
| Another AI service | The address, model and key of anything that speaks OpenAI's chat format | no | no |
| Ollama | A model on this PC. Private, but slower and less clever | no | no |

A brain that can't hear gets text from Whisper, which runs on your PC after a one-time download of
about 77 MB. Her voice is a stock Microsoft Edge read-aloud voice with an effect and needs
internet.

## Privacy

- What you say, the title of the window in front, her notes and the memories she looks up go to
  the brain you picked. With Ollama they stay on your PC. What she says aloud goes to Microsoft,
  who makes the voice.
- Pictures of a window are taken only when you ask her to look, unless you allow them for her
  remarks too. Recordings and pictures that Antigravity keeps on your PC are deleted after each
  answer.
- Private browsing, passwords, banking and the like are left out, judged by the window's title.
  That can miss something, so don't rely on it for secrets.
- To see when you take a break she only checks how long keyboard and mouse have been still, never
  what you type.
- Her memory is plain text on your PC. API keys are in Windows Credential Manager.
- For Antigravity she is a face on the unmodified `agy` program (its `acp` mode), with her
  personality as a custom agent whose only tool is the web search. She starts only if `agy`
  confirms that it loaded that agent, refuses whatever it asks permission for, and never reads its
  login. See Google's [terms](https://antigravity.google/terms), section 6.

## Make her yours

Optional files in `%USERPROFILE%\.miku-desktop` (or the folder in `MIKU_HOME`):

- `avatar.vrm`: any VRM 0 or 1 character. Check its terms first: many may be used but not passed
  on. Models from VRoid Studio get all faces, others the nearest standard ones.
- `persona.json`: a copy of [personas/miku.json](personas/miku.json) to change her character or
  voice.
- `settings.json`: what you chose in her settings, plus the Gemini model.

New moves are a few key poses in [src/moves.js](src/moves.js), new faces a line in
[src/faces.js](src/faces.js).

## Build

Needs Node, Rust with the Visual Studio C++ tools, and WebView2 (part of Windows 11).

    npm install
    npm test
    cargo test --manifest-path src-tauri/Cargo.toml
    npm run app         # develop
    npm run installer   # src-tauri/target/release/bundle/nsis

| Where | What |
|---|---|
| `src/main.js` | the figure, conversation, calls, sitting and walking |
| `src/moves.js`, `src/faces.js` | gestures, dances and expressions |
| `src/memory.js`, `src/watch.js`, `src/talk.js` | memory, remarks on your work, tags and turn-taking |
| `src-tauri/src/brain.rs`, `antigravity.rs` | the brains |
| `src-tauri/src/hands.rs`, `screen.rs`, `duck.rs` | what she does, sees and turns down on the PC |

## Credits

- Code: [Apache-2.0](LICENSE).
- This is a non-commercial fan work. Hatsune Miku is (c) Crypton Future Media, INC.
  www.piapro.net, used in `personas/miku.json` under the
  [Piapro Character License](https://piapro.jp/license/pcl/summary). The voice is not Miku's.
- The Miku model in the pictures is "rurune式初音ミク" by [rurune](https://rurunerune.booth.pm). It is
  not part of this repository.
- `public/avatar.vrm` is pixiv's VRM1_Constraint_Twist_Sample, (c) 2022 pixiv Inc.
  (https://vrm.dev/licenses/1.0/).
- Inspired by [Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber) and
  [OpenUltron](https://github.com/codeWithNitish01/OpenUltron). No code of theirs is used.
