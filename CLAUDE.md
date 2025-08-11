# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

robocopy-monitorはTauri 2.0 + SvelteKit + TypeScriptで構築されたWindows向けRobocopyプロセス管理・監視デスクトップアプリケーションです。複数のRobocopyプロセスの同時実行・監視とリアルタイム出力表示機能を提供します。

## Related Projects

- robocopy-backup-toolは../robocopy-backup-toolにあります

## Development Commands

**Frontend Development:**
- `pnpm dev` - Vite開発サーバー起動 (http://localhost:1420)
- `pnpm build` - SvelteKit静的サイト生成
- `pnpm preview` - ビルド版プレビュー
- `pnpm check` - Svelteタイプチェック実行
- `pnpm check:watch` - Svelteタイプチェック監視モード

**Tauri Development:**
- `pnpm tauri dev` - Tauri開発モード（フロントエンド + Rustバックエンド）
- `pnpm tauri build` - アプリケーション配布用ビルド

**Rust Backend:**
- `cargo check --manifest-path="src-tauri/Cargo.toml"` - Rustコードのコンパイルチェック

## Architecture Overview

### Frontend (SvelteKit + TypeScript)
- **SvelteKit 5.0** with TypeScript for reactive UI
- **SPA Mode** - adapter-staticを使用して単一ページアプリケーションとして動作
- **Vite 6.0** for development and bundling
- **@tauri-apps/api** for Rust backend communication

### Backend (Rust + Tauri 2.0)
- **src-tauri/src/lib.rs** - Tauriアプリケーションエントリポイント、コマンドハンドラー登録
- **src-tauri/src/robocopy.rs** - Robocopyプロセス管理の核心機能
  - RobocopyStartInfo構造体でタスク設定を管理
  - stdout/stderrの非同期読み取りとShift-JIS/UTF-8変換
  - Tauriイベント（"robocopy-output"）でフロントエンドに出力配信
- **src-tauri/src/join_map.rs** - カスタムタスク管理システム
  - タスクIDベースのJoinHandle管理
  - プロセスの適切な中断・終了処理

### Key Communication Patterns
1. **Tauri Commands**: `start_task`, `stop_task` - フロントエンドからバックエンドへの同期呼び出し
2. **Tauri Events**: `robocopy-output` - バックエンドからフロントエンドへのリアルタイムデータ配信
3. **Process Management**: TaskID文字列による複数プロセスの識別・制御

## Configuration Files

- **tauri.conf.json**: Tauri設定（800x600ウィンドウ、識別子: com.halby24.robocopy-monitor）
- **svelte.config.js**: SvelteKit設定（adapter-staticでSPAモード）
- **src-tauri/Cargo.toml**: Rust依存関係（tokio、uuid、chrono、encoding_rs等）

## Current Implementation Status

**実装済み（Rust Backend）:**
- Robocopyプロセスの開始・停止機能
- リアルタイム出力監視（stdout/stderr分離）
- 文字エンコーディング変換（Shift-JIS → UTF-8）
- タスクIDベースのプロセス管理

**実装済み（Svelte Frontend）:**
- バックアップタスク設定UI（フォルダ選択、Robocopyオプション設定）
- リアルタイム出力表示（タイムスタンプ付きログ、エラーハイライト）
- プロセス状態管理（開始・停止・削除、ステータス表示）
- 設定永続化（localStorageベースのタスク保存・復元）
- プリセット管理（mirror、copy_new、backup_full、sync_folders）
- UIコンポーネント（DaisyUI + Tailwind CSS）

## Development Notes

- アプリケーションはSPAモードで動作するため、ルーティングは全てクライアントサイド
- Robocopyは日本語WindowsではデフォルトでShift-JIS出力のため、encoding_rsで適切な変換が必要
- 複数プロセス管理にはCustomJoinMapでタスクIDとJoinHandleのマッピングを使用
- Tauriプラグイン（dialog、fs、shell、opener）がすでに設定済み
- このプロジェクトはSvelte5を使用しています
- **重要**: このプロジェクトはTauri 2.0を使用しています。パーミッション設定はsrc-tauri/capabilities/default.jsonで管理し、tauri.conf.jsonのsecurity.capabilitiesは使用しません（v1の古い形式）