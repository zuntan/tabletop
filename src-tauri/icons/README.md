# Tabletop application icon

B案（Aboutの笑顔の机を簡略化したミント色の案）を2026-12-13に正式採用。

- `icon.svg`: 正式な編集用原稿。About原画は `src/assets/desk-link.svg` に保持。
- `512x512.png`, `256x256.png`, `128x128.png`, `64x64.png`, `32x32.png`: SVGを各解像度で直接描画した透過RGBA PNG。
- `icon.png`: `512x512.png` と同一。Tauriの既定ウィンドウアイコン。
- `icon.ico`: Windows用。16/24/32/48/64/128/256pxの各解像度を格納。

Tauriの `bundle.icon` でPNGとICOを参照。ブラウザ版のAbout原画・その他のUIアイコンは変更しない。
既存プロセスの表示はそのままで、次回起動時に新しいアイコンが読み込まれる。

PNGはChromiumでSVGを指定サイズ・deviceScaleFactor:1・omitBackground:trueにして描画。ICOは各サイズの描画結果をPillowで格納。これらの生成ツールは開発時のみ使用し、アプリの実行には不要。
