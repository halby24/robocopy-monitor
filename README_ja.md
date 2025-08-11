# Robocopy Monitor

複数のRobocopyプロセスを管理・監視し、リアルタイムで出力を表示する現代的なデスクトップアプリケーションです。

## 機能

- **複数プロセス管理**: 複数のRobocopyタスクを同時に実行・監視
- **リアルタイム出力**: Robocopyのstdout/stderrをタイムスタンプとエラーハイライト付きでライブ表示
- **直感的UI**: フォルダ選択、包括的なRobocopyオプション、プリセット設定を備えたモダンインターフェース
- **プロセス制御**: 個別のバックアップタスクの開始・停止・管理
- **タスク永続化**: セッション間でのタスク設定の保存・復元
- **プリセット管理**: 一般的なバックアップシナリオ用の事前設定（mirror、copy_new、backup_full、sync_folders）

## 技術スタック

- **フロントエンド**: SvelteKit 5.0 + TypeScript + TailwindCSS + DaisyUI
- **バックエンド**: Rust + Tauri 2.0
- **アーキテクチャ**: 非同期プロセス管理とリアルタイムイベントストリーミングを備えたデスクトップアプリケーション

## 開発

### 必要な環境

- Node.js と pnpm
- Rust と Cargo
- Windows（Robocopy機能に必要）

### コマンド

**フロントエンド開発:**
```bash
pnpm dev          # Vite開発サーバー起動 (http://localhost:1420)
pnpm build        # SvelteKit静的サイトビルド
pnpm preview      # ビルド版プレビュー
pnpm check        # Svelteタイプチェック実行
pnpm check:watch  # Svelteタイプチェック監視モード
```

**Tauri開発:**
```bash
pnpm tauri dev    # Tauri開発モード（フロントエンド + Rustバックエンド）
pnpm tauri build  # 配布用アプリケーションビルド
```

**Rustバックエンド:**
```bash
cargo check --manifest-path="src-tauri/Cargo.toml"  # Rustコンパイルチェック
```

## アーキテクチャ

### フロントエンド（SvelteKit）
- クライアントサイドルーティングを持つシングルページアプリケーション（SPA）モード
- タスク管理と出力表示のためのリアクティブUIコンポーネント
- LocalStorageベースのタスク永続化
- Tauriイベントを通じたRustバックエンドとのリアルタイム通信

### バックエンド（Rust）
- tokioによる非同期プロセス生成・管理
- 日本語Windows用の文字エンコーディング変換（Shift-JIS → UTF-8）
- 一意のタスクIDによるカスタムタスク管理システム
- Tauriイベントを通じたリアルタイム出力ストリーミング

### 通信フロー
1. **コマンド**: `start_task`、`stop_task` - フロントエンドからバックエンドへの同期呼び出し
2. **イベント**: `robocopy-output` - バックエンドからフロントエンドへのリアルタイムデータストリーミング
3. **プロセス管理**: タスクIDベースの複数プロセスの識別と制御

## 推奨IDE設定

[VS Code](https://code.visualstudio.com/) + [Svelte](https://marketplace.visualstudio.com/items?itemName=svelte.svelte-vscode) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)

## ライセンス

MITライセンス - 詳細は[LICENSE](LICENSE)ファイルをご覧ください。