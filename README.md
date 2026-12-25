# StudyAI-Local-Whiteboard-
# StudyAI Local Whiteboard 🎓

A lightweight, self-hosted AI study tutor that combines **natural neural voice conversation** (Arabic & English) with an **animated HTML5 Canvas whiteboard** and lecture audio summarization—built to run smoothly on modest student laptops (e.g., 8GB RAM Windows laptops).

## ✨ Features

- **Natural Neural Voices (`edge-tts`):** Choose between three university-tutor personas (**Shakir**, **Fahad**, and **Sara**) with fluent Arabic and English neural speech—no robotic browser TTS.
- **Live Voice Input (`MediaRecorder`):** Ask questions directly with your microphone in Arabic, English, or mixed STEM code-switching, featuring a live audio visualizer and auto-silence detection.
- **Animated Whiteboard Teaching:** Step-by-step visual explanations with equations, highlighted headings, flowcharts, force diagrams, pie charts, tables, and interactive quizzes—plus automatic camera panning across columns.
- **Lecture Audio Summarization:** Record or upload long lectures to generate structured study summaries, key formulas, and potential exam questions.
- **Bilingual RTL/LTR Support:** Clean mixed rendering for Arabic explanations alongside English technical terminology and LaTeX math in summaries.

## 🛠️ Tech Stack

- **Backend:** Python, FastAPI, Uvicorn, Pydantic
- **AI & Voice:** Google GenAI (`gemini-3.5-flash-lite`), `edge-tts`
- **Frontend:** Vanilla HTML, CSS, JavaScript, HTML5 Canvas, Marked.js, KaTeX

## 🚀 Getting Started

### 1. Clone the repository
```bash
git clone [https://github.com/Mohamedaref99/](https://github.com/Mohamedaref99/)<YOUR_REPO_NAME>.git
cd <YOUR_REPO_NAME>
