# Technical Roadmap for Multi-Session Claude Code Desktop App

## Overview
Building a desktop application on top of Claude Code that provides an "inbox-like" experience for managing multiple coding sessions, with cloud sync and Slack integration.

## Phase 1: Local Session Explorer (MVP) ✅ COMPLETED
- [x] Basic Electron/React setup with Vite
- [x] Mock data and UI components
- [x] Read actual Claude Code session logs from ~/.claude/projects/
- [x] Parse JSONL files to extract session events (166 events per session)
- [x] Implement ccundo integration for undo/redo
- [x] Test with real Claude Code sessions (83 sessions displayed)

## Phase 2: Real-Time Updates and Notifications ✅ COMPLETED
- [x] Implement file watcher for live session updates (chokidar)
- [x] Add desktop notifications for background sessions
- [x] Read/unread state tracking
- [x] Allow sending prompts from the app UI (UI ready)
- [x] Handle permission requests from Claude (notification service)

## Phase 3: Cloud Sync & Multi-Device
- [ ] Set up cloud sync service (Firebase/Supabase)
- [ ] Implement agent-server communication
- [ ] Handle multi-device session ownership
- [ ] Add authentication system
- [ ] Test cross-device synchronization

## Phase 4: Slack Bot Integration
- [ ] Create Slack bot application
- [ ] Implement session listing in Slack
- [ ] Enable sending prompts via Slack
- [ ] Stream Claude responses to Slack
- [ ] Handle approval requests in Slack

## Phase 5: Refinement and Advanced Features
- [ ] Add session search functionality
- [ ] Implement session tagging/naming
- [ ] Add session branching/forking
- [ ] Performance optimizations
- [ ] Cost tracking integration

## Key Technical Components

### Session Data Storage
- Location: `~/.claude/projects/`
- Format: JSONL files
- Contains: Messages, tool operations, file edits

### Architecture
1. **Local Agent**: Monitors session files, syncs to cloud
2. **Cloud Service**: Central sync, manages cross-device state
3. **Desktop App**: Electron/React UI for session management
4. **Slack Bot**: Mobile interface for remote interaction

### Integration Points
- Claude Code CLI commands (`--resume`, `--continue`)
- Session hooks (SessionStart, Notification, etc.)
- ccundo for undo/redo operations

## References
- Session persistence: ~/.claude/projects/*.jsonl
- ccundo tool: https://github.com/ccundo/ccundo
- Claude Code hooks: Anthropic's Hooks system
- Design philosophy: "Unix utility" meant for composition