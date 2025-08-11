# Robocopy Monitor

A modern desktop application for managing and monitoring multiple Robocopy processes with real-time output display.

## Features

- **Multi-process Management**: Run and monitor multiple Robocopy tasks simultaneously
- **Real-time Output**: Live display of Robocopy stdout/stderr with timestamps and error highlighting
- **Intuitive UI**: Modern interface with folder selection, comprehensive Robocopy options, and preset configurations
- **Process Control**: Start, stop, and manage individual backup tasks
- **Task Persistence**: Save and restore task configurations across sessions
- **Preset Management**: Pre-configured settings for common backup scenarios (mirror, copy_new, backup_full, sync_folders)

## Technology Stack

- **Frontend**: SvelteKit 5.0 + TypeScript + TailwindCSS + DaisyUI
- **Backend**: Rust + Tauri 2.0
- **Architecture**: Desktop application with async process management and real-time event streaming

## Development

### Prerequisites

- Node.js and pnpm
- Rust and Cargo
- Windows (required for Robocopy functionality)

### Commands

**Frontend Development:**
```bash
pnpm dev          # Start Vite dev server (http://localhost:1420)
pnpm build        # Build SvelteKit static site
pnpm preview      # Preview built version
pnpm check        # Run Svelte type checking
pnpm check:watch  # Run Svelte type checking in watch mode
```

**Tauri Development:**
```bash
pnpm tauri dev    # Start Tauri development mode (frontend + Rust backend)
pnpm tauri build  # Build application for distribution
```

**Rust Backend:**
```bash
cargo check --manifest-path="src-tauri/Cargo.toml"  # Check Rust compilation
```

## Architecture

### Frontend (SvelteKit)
- Single Page Application (SPA) mode with client-side routing
- Reactive UI components for task management and output display
- LocalStorage-based task persistence
- Real-time communication with Rust backend via Tauri events

### Backend (Rust)
- Async process spawning and management with tokio
- Character encoding conversion (Shift-JIS → UTF-8) for Japanese Windows
- Custom task management system with unique task IDs
- Real-time output streaming via Tauri events

### Communication Flow
1. **Commands**: `start_task`, `stop_task` - Frontend to backend synchronous calls
2. **Events**: `robocopy-output` - Backend to frontend real-time data streaming
3. **Process Management**: Task ID-based identification and control of multiple processes

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Svelte](https://marketplace.visualstudio.com/items?itemName=svelte.svelte-vscode) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer).

## License

MIT License - see [LICENSE](LICENSE) file for details.
