# Vital Sense

**Vital Sense** is a private, emotionally intelligent AI companion and personal wellness workspace featuring four dedicated assistant modes (**Therapy**, **Doctor**, **Work**, and **Personal**), real-time voice conversations with an interactive 3D Cloudy Orb, private journaling, mood check-ins, and goal planning.

## Features

- **Four Dedicated Assistant Modes**: Switch seamlessly between **Therapy**, **Doctor**, **Work**, and **Personal** modes, each with tailored guidance, safety boundaries, and starter prompts.
- **Voice Studio & 3D Cloudy Orb**: Hands-free voice conversations powered by browser speech recognition, neural text-to-speech across five distinct voices (**Mia, Aria, Sofia, Jason, Leo**), live captions, and a custom Three.js GLSL volumetric orb that reacts to listening, thinking, and speaking states.
- **Live Chat Dictation**: Real-time microphone dictation with a canvas-based audio pulse meter.
- **Private Journal**: Distraction-free reflection editor with mood tagging, word counts, live search, and expandable entries.
- **Mood Check-Ins**: Log how you're feeling with a 1–5 intensity scale and optional notes that transition smoothly into supportive conversation.
- **Goals & Growth Pillars**: Explore guided pillars (Mindset, Finance, Fitness, Learning, Wellness, Impact) with AI-generated daily goal suggestions, topic coaching, custom goal creation, progress tracking, and streaks.
- **Local-First Accounts & Guest Mode**: Create local accounts (with SHA-256 salted password hashing in browser storage) or use Guest Mode immediately—chats, journals, goals, and workspace preferences persist across sessions.
- **Themes & Customization**: Choose between **Dark, Plum, Ocean, Sunset**, and **Aurora** themes, customize your default voice, and toggle automatic voice playback.

## Tech Stack

- **Frontend**: React 19, Vite, Tailwind CSS v4, React Router, Three.js (GLSL volumetric shaders), Motion, GSAP, Howler.js, Lucide Icons, React Markdown
- **Backend**: Node.js, Express, TypeScript (`tsx`)
- **AI & Speech**: `@google/genai` SDK (Gemini text generation & Gemini Text-to-Speech) + Web Speech API

## Getting Started

### Prerequisites

- Node.js 20+
- A Gemini API key (`GEMINI_API_KEY`)

### Installation

```bash
npm install
```

### Environment Variables

Create a `.env` file in the project root based on `.env.example`:

```env
GEMINI_API_KEY="your_gemini_api_key_here"
PORT=3000
```

### Development

Start the full-stack Express + Vite development server on port `3000`:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### Production Build & Start

```bash
npm run build
NODE_ENV=production npm start
```

### Type Check

```bash
npm run lint
```

## API Endpoints

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Service health check |
| `/api/v1/` | `POST` | Multi-turn AI chat completion with automatic retry & fallback |
| `/api/v1/convo/` | `POST` | Automatic 3–5 word conversation title generation |
| `/api/v1/audio/` | `POST` | Neural Text-to-Speech synthesis returning `audio/wav` |

## Project Structure

```text
├── server.ts                  # Express server, Vite middleware, Gemini chat/title/TTS API
├── index.html                 # HTML entry point & fonts
├── package.json               # Dependencies and scripts
├── public/                    # Static assets (LOGO2.svg, og.png, privacy.html)
└── src/
    ├── main.tsx               # App entry with BrowserRouter and ErrorBoundary
    ├── App.jsx                # Main chat workspace, routing, dictation, and playback
    ├── config.js              # API route definitions
    ├── account.js             # Local-first authentication and session management
    ├── accountData.js         # Reactive local data persistence adapter
    ├── constants/             # Assistant mode configurations and voice personas
    ├── utils/                 # Mode-aware prompt builder & Web Speech API hook
    ├── components/            # UI screens, CloudyOrb, Starfield, Journal, Mood, Goals
    ├── styles/                # Component stylesheets
    └── assets/                # Brand logos and icons
```

## Disclaimer

Vital Sense offers general wellness support, reflection, and productivity guidance. It does not diagnose medical or mental health conditions and is not a substitute for professional care.
