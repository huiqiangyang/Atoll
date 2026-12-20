<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="nsh-ui/icon-1024.png">
    <img src="nsh-ui/icon-1024.png" alt="Atoll" height="56">
  </picture>
</p>

<p align="center">
  Native Shell (nsh) üzerinde kurulmuş bir IDE çalışma alanı.
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · Türkçe
</p>

Atoll iki parçadan oluşur:

- **Rust arka uç (`crates/`, `atoll-server` ikilisi)** — projeler ve çalışma alanları, dosya
  arama, LSP, DAP, Git/VCS, terminaller, derleme ve çalıştırma, dil servisleri, eklenti
  barındırıcısı ve HTTP, veritabanları, Docker, SSH/uzak bağlantı, JVM araçları ve kodlama
  ajanı oturumları gibi isteğe bağlı alanlar.
- **nsh TSX istemcisi (`nsh-ui/`)** — nsh'nin yerel editörü, pencere kabuğu ve işleyicisiyle
  kurulmuş etkin çalışma alanı. `atoll-server --web` ile WebSocket RPC (`/api/ws`, protokol
  v4) üzerinden konuşur.

Özgün React + Tauri masaüstü istemcisi kaldırıldı. Aynı nsh istemcisi web, macOS, Windows ve
Linux için paketlenebilir; dar ekranlar için mobil bir düzeni vardır.

## Durum

Atoll etkin geliştirme aşamasındadır. nsh çalışma alanı ve Rust sunucusu kaynaktan
çalıştırılabilir; sürüm çıktıları `.github/workflows/release.yml` tarafından `v*`
etiketlerinde veya elle tetiklendiğinde üretilir. Eklenti API'si hâlâ önizleme aşamasındadır.

`atoll-server --web`, kendi HTML giriş sayfasını bir token ile koruyabilir; ancak nsh çalışma
alanı bu giriş ekranını henüz uygulamıyor. Bu nedenle yerel geliştirmede sunucu `--no-auth`
ile çalıştırılır.

## Çalışma alanında neler var

- **Yerleşim** — yerleştirilebilir araç pencereleri (Proje, Git, Terminal, Sorunlar, Geçmiş,
  Ajanlar, Kullanımlar, Çağrı Hiyerarşisi, Eklenti Görünümleri), sürüklenebilir ayırıcılar,
  editör sekmeleri ve bölmeleri, kompakt mobil kabuk.
- **Editör ve kod analizi** — `languages/` altındaki 97 dil tanımından sözdizimi vurgulaması
  yapan nsh yerel editörü; dosya içi ve dosyalar arası bul/değiştir, Go to File, Search
  Everywhere, kırıntılar (breadcrumbs), sorunlar; tamamlama, hover, tanılama, tanıma/uygulamaya
  gitme, kullanımları bulma, çağrı hiyerarşisi, yeniden adlandırma, biçimlendirme ve içe
  aktarmaları düzenleme gibi LSP özellikleri.
- **Git** — sahneleme, commit seçenekleri (sign-off, hooks, author), push, dal yönetimi,
  commit geçmişi grafiği, blame, stash, çalışma ağacı ve commit farkları, çakışma çözümü.
- **Ajan oturumları** — kurulu kodlama ajanlarıyla (ACP) görev başlatma, yerel çalışma
  kopyasında veya yeni bir worktree'de çalışma; çalışan oturumları yönlendirme, kuyruğa alma
  veya durdurma.
- **Eklentiler** — korumalı WebAssembly bileşenleri (`wasm32-wasip2`) ve bildirimsel temalar,
  simge temaları, diller ve görünümler. Ayarlar › Eklentiler bölümünden yönetin veya
  `atoll-plugin new` ile başlayın.
- **Java araçları** — `java/` altında JDT LS uzantıları, JUnit runner, JVM inspect, JDBC
  bridge, Kotlin bridge, Java build/usages paketleri ve yamalı Lombok ajanı.

Bazı arka uç crate'lerinin yetenekleri henüz nsh istemcisinde sunulmuyor.

## Mimari

```
nsh TSX istemcisi (web veya yerel, nsh-ui/)
        │  WebSocket üzerinden JSON: hello / invoke / response / event
        ▼
atoll-server --web  ──►  ide-host (Rust, crates/)
        │                  projeler, arama, VCS, LSP, DAP, terminaller, eklentiler, ...
        └─ derlenmiş istemciyi --web-dir üzerinden sunar; sayfa ve soket aynı kaynakta
```

Yerel bir paket `atoll-server` ikilisini uygulamanın yanına ekleyip rastgele bir loopback
portunda başlatabilir; yalnızca istemci paketi veya web sürümü yapılandırılmış bir
`atoll-server` sunucusuna bağlanır.

## Depo yapısı

| Yol | İçerik |
| --- | --- |
| `crates/` | Rust arka uç: `ide-host` (`atoll-server` ve `atoll-plugin` ikilileri) ve alan crate'leri (`ide-lsp`, `ide-vcs`, `ide-terminal`, `ide-plugin`, `ide-db`, `ide-web`, `ide-agent`, ...) |
| `nsh-ui/` | Etkin nsh TSX istemcisi, derleme/paketleme betikleri ve mock sunucu; ayrıntılar için [`nsh-ui/README.md`](nsh-ui/README.md) |
| `languages/` | Dil tanımları (algılama, yorumlar, LSP, DAP) |
| `plugins/`, `sdk/`, `wit/` | Resmî ve örnek eklentiler, Rust eklenti SDK'sı ve `atoll:plugin@1.0` WIT world |
| `java/` | Java araç paketleri ve yamalı Lombok ajanı |
| `fixtures/` | Testlerde ve elle kontrollerde kullanılan örnek projeler |
| `generators/` | Kod ve varlık üreticileri |

## Derleme ve çalıştırma

Gereksinimler:

- Rust 1.100+ (sabit sürüm `rust-toolchain.toml` içinde)
- İstemci için [nsh](https://nsh.dev) CLI 0.10+ (`export PATH="$PATH:$HOME/.nsh/bin"`)
- Bun yalnızca mock arka uç için; pnpm yalnızca bir eklentinin `web-src/` klasörünü yeniden
  derlemek için

```sh
# 1. Arka ucu derle
cargo build -p ide-host --bin atoll-server

# 2. nsh istemcisini derle
bash nsh-ui/build.sh

# 3. İstemciyi ve RPC'yi aynı kaynaktan sun
./target/debug/atoll-server --web --no-auth --host 0.0.0.0 --port 8090 \
  --project /path/to/project --web-dir nsh-ui/dist
```

`http://127.0.0.1:8090/` adresini açın. `--no-auth` yalnızca yerel geliştirme içindir.
`--project` otomatik olarak güvenilir kabul edilir; iletişim kutusundan başka bir yol açılırken
önce güven ayarı yapılır.

Rust derlemeden yalnızca arayüz üzerinde çalışmak için mock arka ucu kullanın (düzenlemeler
bellekte kalır):

```sh
bun nsh-ui/dev/mock-server.mjs      # PROJECT=/some/folder kök dizini seçer
```

## Paketleme ve sürümler

`nsh-ui/package.sh`, `nsh package` komutunu sarmalar:

```sh
# Yalnızca istemci (varsayılan) veya yanında yerel atoll-server ile
bash nsh-ui/package.sh --target macos --out nsh-ui/out-macos
bash nsh-ui/package.sh --target macos --bundle-server \
  --server-bin target/release/atoll-server

# Diğer hedefler ve mağaza biçimleri
bash nsh-ui/package.sh --target linux --bundle-server
bash nsh-ui/package.sh --target windows --bundle-server
bash nsh-ui/package.sh --target web --asset-url https://cdn.example.com/atoll
bash nsh-ui/package.sh --target android --format apk
bash nsh-ui/package.sh --target android --format aab --keystore release.jks --key-alias upload
bash nsh-ui/package.sh --target macos --format pkg --sign "Apple Distribution: ..."
bash nsh-ui/package.sh --target windows --format msix
```

`--bundle-server`, macOS, Linux ve Windows için masaüstü dizin/arşiv paketlerini destekler;
`pkg` ve `msix` paketleri sunucuyu ayrı taşımalıdır. Paketlenen sunucu hedef işletim sistemi
ve mimarisiyle uyumlu olmalıdır. Tüm bayraklar, imzalama, mağaza yayını ve güncelleme notları
için [`nsh-ui/README.md`](nsh-ui/README.md) dosyasına bakın.

`.github/workflows/release.yml`, `v*` etiketlerinde veya elle tetiklendiğinde web sitesini ve
sunucu dahil Linux, macOS, Windows masaüstü paketlerini derler, workflow artifact'i olarak
yükler; etiketlerde ayrıca çıktıları içeren bir GitHub Release oluşturur.

## Eklentiler

Eklentiler `wasm32-wasip2` için derlenmiş WebAssembly bileşenleridir. `plugin.toml` bildirimi
yetenekleri ve arayüz katkılarını tanımlar; bildirimsel temalar, simge temaları ve diller için
kod gerekmez. Barındırıcı eklentileri korumalı olarak çalıştırır ve `wit/` içindeki
`atoll:plugin@1.0` world'ünü sunar.

```sh
# Dahili şablonlarla yeni eklenti oluştur
cargo build -p ide-host --bin atoll-plugin
./target/debug/atoll-plugin new my-plugin

# SDK veya WIT değişikliklerinden sonra paketli eklenti bileşenlerini yeniden derle
bash plugins/build.sh
```

[Resmî eklentilere](plugins/official), [`sdk/rust/atoll-plugin`](sdk/rust/atoll-plugin) ve
[`plugins/README.md`](plugins/README.md) dosyasına bakın. Eklenti API'si önizleme
aşamasındadır ve değişebilir.

## Kontroller

```sh
export PATH="$PATH:$HOME/.nsh/bin"

nsh check nsh-ui/App.tsx
nsh test nsh-ui
bash nsh-ui/build.sh

cargo check -p ide-host --bin atoll-server
cargo test --workspace
```

Arayüz değişikliklerinde gerçek sunucuyu derlenmiş `nsh-ui/dist` ile çalıştırın ve sonucu
tarayıcıda konsol/sayfa hataları dahil kontrol edin. LSP davranışı için dil sunucusunu
Ayarlar › Diller bölümünden kurun ve gerçek bir projeyle test edin.

## Katkı ve güvenlik

- Katkı rehberi: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Katkı ve kodlama kuralları: [`AGENTS.md`](AGENTS.md)
- İstemci haritası ve kurallar: [`nsh-ui/README.md`](nsh-ui/README.md)
- Güvenlik bildirimleri: [`SECURITY.md`](SECURITY.md) — herkese açık issue'larda değil,
  özel olarak bildirin.

Topluluk:

- [Discord](https://discord.gg/AsZqMgxZm) — sorular, geri bildirim ve sürüm haberleri.
- WeChat grubu, katılmak için kodu okut:

  <img src=".github/assets/wechat-group-5.png" alt="WeChat grubu QR kodu" width="200">

## Lisans

[Apache 2.0](LICENSE). Pakete dahil üçüncü taraf varlıklar [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md) dosyasında listelenir.

<sub>JetBrains ile bağlantılı değildir. IntelliJ IDEA, JetBrains s.r.o.'nun ticari markasıdır.</sub>
