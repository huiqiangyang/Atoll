<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="nsh-ui/icon-1024.png">
    <img src="nsh-ui/icon-1024.png" alt="Atoll" height="56">
  </picture>
</p>

<p align="center">
  Bildiğin IDE, Rust ile yeniden yazıldı.
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · Türkçe
</p>

<p align="center">
  <a href="https://github.com/l0ng-ai/openidea/releases/latest"><b>İndir</b></a>
  &nbsp;·&nbsp;
  <a href="#eklentiler">Eklentiler</a>
  &nbsp;·&nbsp;
  <a href="#topluluk">Topluluk</a>
</p>

https://github.com/user-attachments/assets/234dd54c-1255-4b3a-b35c-533d78d737c0

Atoll, IntelliJ IDEA'nın çalışma biçimini (kısayol tuşlarını, araç pencerelerini,
her şeyi arama alışkanlığını) çekirdeği Rust ile yazılmış yerel bir uygulamaya taşır.

Editör, kod analizi, hata ayıklayıcı (debugger), Git, terminal, veritabanı ve HTTP istemcileri;
60'tan fazla dil için. macOS, Windows ve Linux sürümleri var.

macOS'ta Homebrew ile de kurabilirsiniz:

```bash
brew install --cask l0ng-ai/tap/openidea
```

## Eklentiler

Eklentiler; eylemler, kod tamamlama, hızlı düzeltmeler, araç pencereleri, özel editörler,
temalar, dosya simgeleri ve diller ekler. Korumalı (sandbox) WebAssembly bileşenleri olarak çalışırlar;
temalar, simge temaları ve diller için hiç kod yazmak gerekmez.

Eklentileri Ayarlar › Eklentiler (Settings › Plugins) bölümünden kur ya da
`openidea-plugin new` ile kendininkini başlat. [Resmi eklentilere](plugins/official) ve
[`plugins/README.md`](plugins/README.md) dosyasına bak. Eklenti API'si hâlâ önizleme aşamasında.

## Topluluk

- [Discord](https://discord.gg/AsZqMgxZm): sorular, geri bildirim ve sürüm haberleri.
- WeChat grubu, katılmak için kodu okut:

  <img src=".github/assets/wechat-group-5.png" alt="WeChat grubu QR kodu" width="200">

- Katkıda bulunmak için: [CONTRIBUTING.md](CONTRIBUTING.md) ve [AGENTS.md](AGENTS.md).

## Lisans

[Apache 2.0](LICENSE). Pakete dahil üçüncü taraf varlıklar [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md) dosyasında listelenir.

<sub>JetBrains ile bağlantılı değildir. IntelliJ IDEA, JetBrains s.r.o.'nun ticari markasıdır.</sub>
