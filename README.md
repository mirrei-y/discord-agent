# Agent

個人的に使用している Bot です。

## Features

- メッセージの転送 (ForwardService)
- 特定ユーザーのステータスを模倣 (StatusTraceService)
- 招待リンクの管理 (InviteService)
- 業務時間のタイマー (WorkingTimerService)

## How to run

開発モードで実行：
```
bun run dev
```

ビルド：
```
bun run build
```

ビルドされたファイルは `dist/mirrei-agent.mjs` に生成されます。
