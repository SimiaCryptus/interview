# Cognotik Interview

**Cognotik Interview** is an interactive, offline-capable workbench for filling out structured questionnaires, mock interviews, timed quizzes, personality polls, and technical decision matrices—designed specifically for **AI Agent → Human → AI Agent** collaboration.

## Why It Exists

When an AI agent needs structured input from you—whether gathering project requirements, walking through an architecture decision, running a mock system-design interview, or quizzing your knowledge—long walls of chat questions are tedious to answer cleanly. Cognotik Interview gives you a focused, touch- and voice-friendly workspace that saves every keystroke locally and exports crisp **Markdown** or **JSON** ready to paste straight back to your agent.

## Five Built-In Modes

1. **Technical Decisions (`decision`)**: Highlights agent-recommended defaults with rationale and pros/cons, offers a **Blind Mode** toggle to avoid anchoring bias, lets you attach caveats to individual options, and exports an **ADR-ready Markdown** summary highlighting where you deviated from recommendations.
2. **Timed Knowledge Quizzes (`quiz`)**: Tracks per-question active timing (automatically pausing if you switch tabs), supports hard time limits, grades answers with explanations, and reports hesitation metrics.
3. **Interview Preparation (`prep`)**: Supports hands-free **Text-to-Speech** prompts and **Speech-to-Text** dictation so you can rehearse answers out loud, check self-assessment rubrics, and export your transcript for agent critique.
4. **Entertainment Polls (`poll`)**: Weighted trait and archetype scoring ("What Type of Flower Are You?") with shareable result cards.
5. **Requirements Intake (`intake`)**: Conditional follow-up questions (`showIf`), multi-select, and free-form fields for structured discovery.

## Key Capabilities

- **Never Lose Your Work**: Every selection, note, and timer tick saves automatically to browser local storage with IndexedDB archival and instant draft recovery.
- **Comment on Anything**: Tap the comment icon (`💬`) on any option to note why you rejected or qualified it, or open the question note drawer for broader context.
- **Text & Voice Co-Equal**: Switch seamlessly between tapping, keyboard shortcuts (`1–9`/`A–I`, `→`/`←`, `C`, `R`, `F`), reading aloud, and speaking commands (`"Option A"`, `"Comment: ..."`, `"Next"`).
- **Zero-Backend Sharing**: Share entire questionnaires inside a compressed `#q=` URL hash—no server uploads, no accounts.

## Privacy & Offline Support

Cognotik Interview runs **100% locally in your browser** as an installable Progressive Web App (PWA). Your drafts and exported responses stay on your device. Optional browser Speech Recognition may use your operating system's speech service depending on your platform.

## Links

- **Launch App**: [https://interview.cognotik.com/](https://interview.cognotik.com/)
- **Narrated Demo Series**: [demo/series/index.html](./demo/series/index.html)
- **Source Code**: [https://github.com/SimiaCryptus/interview](https://github.com/SimiaCryptus/interview)
- **Live Embedding Demo**: [examples/embed.html](./examples/embed.html)
