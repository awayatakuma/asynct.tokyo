# asynctOS

**[asynct.tokyo](https://asynct.tokyo/)　·　[About](https://asynct.tokyo/about)　·　[Works](https://asynct.tokyo/works)　·　[Blog](https://asynct.tokyo/blog)　·　[RSS](https://asynct.tokyo/feed.xml)**

A Tokyo developer’s desktop on the web. Type a command, meet the resident mascot, or read about building a database in Rust.

東京でソフトウェアエンジニアをしている [asynct](https://github.com/awayatakuma) です。データベースや OS、プログラミング言語の中で何が起きているのか、気になると自分で作って確かめています。

このサイトにも、普段よく使う道具を持ち込みました。自己紹介は `whoami`、経歴は SQL の検索結果、作品集はファイルエクスプローラー。ひとつのデスクトップから、作ったものと、その途中で考えたことをたどれます。

[![asynctOS のホーム画面。ターミナルに自己紹介が表示され、隣のアバターが動く](docs/screenshots/home.gif)](https://asynct.tokyo/)

## まずは、画面の中の住人にご挨拶を

[ホーム](https://asynct.tokyo/)でオレンジ色の髪のアバターをクリックすると、ターミナルに返事が届きます。何度か続けてクリックしてみてください。負荷試験を始めたと思われるかもしれません。

コマンドは入力欄に打って Enter で実行できます。画面下のボタンからも試せます。

| コマンド | 起こること |
| --- | --- |
| `theme night` | プールサイドの昼景色から、ネオンの灯る東京の夜へ。東京の時刻に合わせるには `theme auto`。 |
| `chibi summon` | 小さな相棒がデスクトップに登場。つまんで移動できます。`chibi bye` と打つと、手を振って帰ります。 |
| `sudo coffee` | ちょっと休憩。 |
| `help` | 使えるコマンドを一覧表示します。 |

## 作ったものと、作ってみて分かったこと

### [sabidb](https://github.com/awayatakuma/sabidb)　·　Rust で作る RDBMS

「トランザクションの ACID のうち、なぜ C だけ説明しづらいんだろう？」

教科書を読みながらデータベースを実装していると、用語の定義だけでは片づかない疑問が出てきます。そんなときは、自分のコードがどこまで保証しているかを追いかけます。

- [ACID の C だけ腑に落ちないのはなぜか](https://asynct.tokyo/blog/acid-c-defines-which-state-is-correct) — データの正しさを決めるのは誰か。DB とアプリケーションの境界を考えました。
- [Rust で RDBMS を自作して直面した、Java 的並行処理からの脱却](https://asynct.tokyo/blog/refactoring-sabidb-in-gw) — まず動かすために増やしたロックを、あとから一つずつ見直した記録です。

### OS と言語処理系にも潜ってみる

- **[mikanos](https://github.com/awayatakuma/mikanos) · C++**　『ゼロからのOS自作入門』をたどり、UEFI での起動から、複数のアプリが重なったウィンドウで動くところまで。[動作デモ](https://asynct.tokyo/works#mikanos)では、立方体の横でブロック崩しが動きます。
- **[monkey-lang](https://github.com/awayatakuma/monkey-lang) · Go**　『Writing An Interpreter In Go』に沿って実装したインタプリタ。文字列が構文木になり、クロージャやマクロが動くまでを追いました。

| [作品を開く](https://asynct.tokyo/works) | [開発の記録を読む](https://asynct.tokyo/blog) |
| --- | --- |
| [![Works。左で作品を選び、右で説明とデモを見る](docs/screenshots/works.png)](https://asynct.tokyo/works) | [![Blog。技術タグで絞り込める記事一覧](docs/screenshots/blog.png)](https://asynct.tokyo/blog) |

## このデスクトップの仕組み

Astro で HTML を静的に生成し、ターミナルの操作や WebGL2 によるアバターの描画を TypeScript で実装しています。実装を読むなら、次の 3 か所がおすすめです。

- **文字を口の動きに変える。** [リップシンク](src/lib/avatar-rig/lipsync.ts)がセリフを母音と時間の列に変換し、[ターミナル](src/components/lab/Terminal.astro)が文字の表示と口の動きを合わせます。[表情スタジオ](https://asynct.tokyo/avatar)で表情の違いを試せます。
- **同じクリックでも、返事が変わる。** [セリフの選択処理](src/lib/lab/terminal-dialogue.ts)は昼夜、Chibi の有無、直前の会話を参照します。セリフはすべてブラウザ内で選びます。
- **経歴を SQL で表示する。** [プロフィールデータ](src/about.ts)から[クエリと結果表](src/components/lab/QueryResult.astro)をビルド時に生成します。見た目は SQL クライアントで、実行時の DB 接続は不要です。

## ローカルで動かす

Node.js 24 と npm を使用します。開発には API キーも外部サービスの契約も必要ありません。

```sh
git clone https://github.com/awayatakuma/asynct.tokyo.git
cd asynct.tokyo
npm ci
npm run dev
```

ターミナルに表示されたローカル URL を開いてください。

<details>
<summary>本番ビルド、テスト、Cloudflare Workers の設定</summary>

開発サーバーを停止し、次のコマンドで本番ビルドを配信します。

```sh
npm run check
npm run build
npm run preview -- --host 127.0.0.1 --port 4321
```

Google Chrome をインストールした環境で、プレビューを起動したまま同じディレクトリから実行します。

```sh
npm test
npm run test:idle
npm run test:intro
npm run test:about-sql
npm run test:chibi
```

変更はプルリクエストで提出します。CI を通して `main` にマージすると、Cloudflare Workers Builds が `npm run build` を実行し、Wrangler が `dist/` を配信します。Worker 名とカスタム 404 の設定は [wrangler.jsonc](wrangler.jsonc) にあります。Node.js のバージョンは [.node-version](.node-version)、配信設定は [_headers](public/_headers) と [_redirects](public/_redirects) にあります。

</details>

## ライセンスとクレジット

このサイトの自作コードと開発ドキュメントは [MIT License](LICENSE) で公開しています。著作権表示の `asynctp` は作者 asynct の旧名義です。

ブログ本文、キャラクターのイラスト・モデル、ロゴ、画像、動画などのコンテンツは、コードの MIT ライセンスの対象外です。別途利用条件の記載があるものを除き、転載や素材としての再利用については [About](https://asynct.tokyo/about#links) からご相談ください。

| 使用しているもの | ライセンス |
| --- | --- |
| Anime2.5DRig をベースにした 2.5D ランタイム（© 2026 hakoniwa） | [MIT](src/lib/avatar-rig/vendor/LICENSE) |
| IBM Plex Mono | [SIL Open Font License 1.1](public/licenses/IBM-Plex-Mono.txt) |
| Pixelify Sans | [SIL Open Font License 1.1](public/licenses/Pixelify-Sans.txt) |

日本語の本文には Google Fonts の IBM Plex Sans JP を使用しています。
