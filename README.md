
# Teacher Data Analysis & Grading System

A production PWA for teachers — automate roster generation, build marklists, run grading, and analyze student performance, with full support for **Amharic**, **English**, and **Oromigna**. Built with React, TypeScript, and Vite, and installable on any device.

[Live Demo](https://your-demo-url.com) | [Report a Bug](https://github.com/your-username/repo/issues) | [Request a Feature](https://github.com/your-username/repo/issues)

---

## Status

- In active production use by teachers
- Installable PWA — works offline after first load
- Trilingual interface: Amharic / English / Oromigna

---

## Screenshots

| Dashboard | Marklist | Grading |
|---|---|---|
| ![Dashboard](./docs/screenshots/dashboard.png) | ![Marklist](./docs/screenshots/marklist.png) | ![Grading](./docs/screenshots/grading.png) |

> Replace paths with real screenshots. Include the language switcher in at least one shot.

---

## The Problem

Teachers spend hours every term manually building class rosters, compiling marklists, computing grades, and spotting struggling students — usually in spreadsheets that break, don't work offline, and aren't translated into the languages teachers actually use.

This app replaces that entire workflow with one installable PWA:

- **Roster generation** — import or create class lists and auto-generate sections
- **Marklist making** — enter marks per subject and per student in a structured grid
- **Grading system** — compute averages, totals, and letter grades automatically
- **Data analysis** — surface per-student and per-class performance at a glance
- **Trilingual UI** — every label, dialog, and error message available in Amharic, English, and Oromigna
- **Offline-first** — works when the school network doesn't

---

## Features

### Teacher Data Analysis
Per-student and per-class performance summaries — averages, pass rates, and weak-area detection — so teachers can act on data instead of re-typing it.

### Roster Generation
Create class rosters manually or import them, with automated section assignment and consistent student ID handling.

### Marklist Making
Structured marklist editor for entering marks by subject and student, with validation so invalid values can't be saved.

### Grading System
Automatic totals, averages, and grade calculation from entered marks — no formulas, no spreadsheets, no manual arithmetic.

### Trilingual Support
Full interface localization in **Amharic**, **English**, and **Oromigna**, switchable at any time. All dialogs, errors, and confirmations are translated too.

### Installable PWA
Works offline after the first load, installs to the home screen like a native app, and ships with proper icons for all device sizes.

### Offline-First Storage
Data persists locally so the app keeps working without connectivity — designed for classrooms with unreliable internet.

### Production Use
Already in use by teachers. Every change is tested against real classroom workflows, not just demos.

---

## Tech Stack

- **React** — Component-based UI
- **TypeScript** — Type-safe application logic
- **Vite** — Fast dev server and build
- **Oxlint** — Linting (default template configuration)
- **PWA** — Service worker caching + web app manifest for installability
- **Local persistence** — Client-side storage for offline use

---
 here demo check:
https://m-excel.tm2.workers.dev/
