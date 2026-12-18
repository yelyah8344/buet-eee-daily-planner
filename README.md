# BUET EEE Workspace

A student-made project for BUET EEE students, independent of BUET and the EEE department.

**Windows x64 · 1.2**

**Current course support is limited to L1-T1 through L2-T2.**

[Download the Windows installer](https://github.com/yelyah8344/buet-eee-workspace/releases/latest/download/BUET-EEE-Workspace-1.2-x64-setup.exe)

Run the downloaded setup file, then open **BUET EEE Workspace** from the Start menu. The installer is unsigned.

## What the app does

In Windows, use Ctrl++ or Ctrl+- to zoom the app, Ctrl+0 to reset, or hold Ctrl while scrolling. The PDF reader has its own zoom buttons.

Plan classes, assessments, marks, attendance, tuitions, and results. New profiles open at **L-1 T-1**, and the app remembers your semester when you switch.

![Today dashboard with the semester picker, appearance dropdown and planner navigation](docs/demos/today.png)

## Set up a semester and routine

1. Choose your semester in the header. Routine, marks, and assessments are stored per semester.
2. Open **Dashboard → Class routine**. Add a class manually, or upload or paste a routine image and review the extracted classes before adding them.
3. Click a class in the timetable to move or cancel one occurrence or edit its recurring time. The Dashboard reflects the changes.
4. Use **Assessments** for test dates, lab work, attendance, assignments, and marks. Use **Results** for letter grades, semester GPA, and CGPA.

![Weekly routine with routine image scanning and extra classes](docs/demos/routine-paste.png)

## Results and CGPA

Open **Results** to enter grades or import them from a copied result table or screenshot. The app calculates term GPA and CGPA, and can show what you need to reach a target. The demo uses sample grades.

![Results page for grades, GPA and CGPA](docs/demos/results.png)

## Study

Inspired by [LearnHarness](https://github.com/amosblomqvist/learnharness) by Amos Blomqvist. Visit the [LearnHarness GitHub page](https://github.com/amosblomqvist/learnharness) and [watch the LearnHarness walkthrough](https://youtu.be/kzcI5F4tGiU) for more information.

1. Open **Study → Topics**. Choose a term and course, then select **Show map** to see the prerequisites.
2. Choose **Teach me** for a guided lesson or **Practice** for a problem with hints and a hidden solution. Explain your reasoning, or use the drawing pad for handwritten working.
3. Reopen a saved lesson through **Resume** or **Lessons**. **My notes** has a searchable list and a graph.
4. The installer includes 20 full theory handbooks. You can also select a folder with your own handbook or numbered Reading List files.

[1-1 handbooks](handbooks/l1t1) · [1-2 handbooks](handbooks/l1t2) · [2-1 handbooks](handbooks/l2t1) · [2-2 handbooks](handbooks/l2t2)

![Academics page with past question analytics](docs/demos/study.png)

## Accounts and encrypted sync

In **Settings → Account and sync**, enter your BUET EEE email and select **Verify and send code**. Complete the human check in the Workspace verification window, send the code and enter the eight digits in the main window. Set a sync passphrase on your first device and use it on your other devices. If two devices have edits, choose which copy to keep. Export a JSON backup before switching copies when you need both.

![Account sign-in in the Windows app](docs/demos/account-sync.png)

In **Study**, use **Add handbook PDFs** to choose a file named by course, such as `EEE205.pdf`. Imported PDFs, local folder paths, and tutor API keys stay on the device.

## Engineering, laboratory, and programming

- **Engineering Tools** includes the Circuit Lab, SPICE simulation, plots, and calculators for signals, control, digital logic, power, and communications.
- **Academics** lists course Books when the Workspace authorizes your signed-in BUET EEE account. PDFs open in the app over the internet.
- **Laboratory** includes tools for experimental data analysis and reports. Sign in with your BUET EEE account to open or download lab sheets. The installer includes the full theory handbooks for offline reading.
- **Programming → Numeric Lab** runs numerical scripts and generates plots locally. The C/C++ Lab opens separately in your browser.
- **Academics** brings together Study, past-question analytics, and course materials. Sign in with your BUET EEE account to see the term Drive folders.

## Settings and AI

Open **Settings** to connect an AI or export and import planner JSON. Open the appearance icon in the header to choose a theme. The monitor follows Windows, the sun selects **Light**, the half-filled circle selects **Warm gray**, and the moon selects **Dark**.

- **ChatGPT or Claude subscription.** Under **AI tutor for Study**, select **Install** and **Sign in** for your provider. Finish signing in, then select **Check again** and choose the connection under **Tutor**.
- **Ollama Cloud.** Run `ollama signin`, then select the cloud model under **Tutor**. You can enter an Ollama Cloud model ID.
- **Provider API key.** Under **AI tutor for Study**, save an OpenAI, Anthropic, Google Gemini, or OpenRouter key, then select the provider and a model under **Tutor**.
- **Local AI for Assistant.** Use **Settings → Local AI for Assistant** to install or check Ollama and download Qwen. Then choose **Local Qwen (Ollama)** in Assistant. **Offline commands** can make planner edits without an account or AI setup.
- **Gemini in Assistant.** The **Gemini (Study tutor)** mode reuses the key saved for Study. Use **Ask Gemini** for general study questions and **Run offline** for classes, marks, assignments, or personal information.

Cloud requests send session content to the provider you select. API keys stay on your PC and are omitted from planner exports.

![Settings with JSON backups and AI setup](docs/demos/settings.png)

## Practice with past exam questions

Open **Academics → Term Final Practice** and choose a term, course, chapter, and lesson. Attempt the question first, then select **Show answer** to check the final result. You can also save question sets, start timed mocks, and track mistakes for revision.

![Term Final Practice question bank filters](docs/demos/term-final-practice.png)

## Back up or build

Use **Settings → Export JSON** to back up planner records and **Settings → Import JSON** to restore them. Windows data lives in `%APPDATA%\com.buet.eeeworkspace`, with rolling recovery copies.

To build the Windows installer from source, use a Windows shell with Rust and MSVC x64 build tools.

```sh
npm ci
npm test
npm run dist
```

The installer is generated under `src-tauri/target/release/bundle/nsis/`.

### Source layout

- [`web/`](web) contains the app page, JavaScript, styles, and visual assets.
- [`src-tauri/`](src-tauri) contains the Windows desktop shell and installer configuration.
- [`handbooks/`](handbooks) holds the full course PDFs, grouped by semester.
- [`tests/`](tests) covers planner and Study behavior. [`docs/demos/`](docs/demos) holds the screenshots.
