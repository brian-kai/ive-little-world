/* ==========================================================================
   ATELIER IVE — Curated Stage & World Tour Archive Data
   Pure static dataset exported for both browser & Node unit verification
   ========================================================================== */

const STAGE_DATA = {
  metrics: [
    {
      value: "02",
      label: "WORLD TOURS",
      sub: "SHOW WHAT I HAVE · SHOW WHAT I AM"
    },
    {
      value: "20+",
      label: "GLOBAL CITIES",
      sub: "跨亞洲・歐美・大洋洲巡演城市"
    },
    {
      value: "95,800",
      label: "TOKYO DOME",
      sub: "2024 東京巨蛋兩日完售動員"
    },
    {
      value: "08",
      label: "CURATED PLATES",
      sub: "五年星光典藏代表舞台"
    }
  ],

  categories: [
    { id: "all", label: "ALL · 全部舞台" },
    { id: "tour", label: "WORLD TOUR · 世界巡演" },
    { id: "festival", label: "FESTIVAL · 國際音樂節" },
    { id: "awards", label: "AWARDS · 頒獎典禮" },
    { id: "showcase", label: "SHOWCASE · 紀念舞台" }
  ],

  stages: [
    {
      id: "tokyo-dome-2024",
      plateNo: "PLATE 01",
      category: "tour",
      categoryLabel: "WORLD TOUR · 世界巡演",
      title: "東京巨蛋兩日完售終章",
      subtitle: "SHOW WHAT I HAVE · Encore at Tokyo Dome",
      date: "2024.09.04–05",
      city: "Tokyo, Japan",
      venue: "Tokyo Dome 東京巨蛋",
      attendance: "95,800 DIVE · 兩日完售",
      accent: "#DFC28E",
      bg: "#1D1815",
      eraId: "ive-switch",
      trackId: "i-am",
      photo: "./assets/images/stages/tokyo-dome-2024.jpg",
      photoAlt: "IVE 六位成員於《SHOW WHAT I HAVE》首次世界巡演安可舞台合唱，在桃紅燈海與漫天純白紙花中展現燦爛笑顏",
      photoPosition: "center 45%",
      photoCredit: "SHOW WHAT I HAVE World Tour Live Archive · Photo by Robbie Klinkenberg via Wikimedia Commons (CC BY-SA 4.0)",
      highlight: "首輪世界巡演最終安可殿堂，兩日動員 95,800 名 DIVE 點亮純白星海。",
      essay:
        "2024 年初秋，IVE 帶著首輪世界巡迴《SHOW WHAT I HAVE》踏上夢想殿堂東京巨蛋，寫下連續兩日 95,800 席全數完售的璀璨篇章。在現場樂團磅礴襯托下，〈I AM〉的清亮高音與搖滾改編版〈ROYAL〉交織出懾人氣場；當全場應援燈海伴隨安可合唱亮起，六位少女眼裡閃爍著的正是與 DIVE 共同抵達的高空風景。",
      setlist: [
        "I AM (Live Band Ver.)",
        "ROYAL (Rock Ver.)",
        "Blue Blood",
        "HEYA (해야)",
        "LOVE DIVE",
        "All Night"
      ],
      artworkSvg: `
        <svg viewBox="0 0 320 180" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M28 144C52 66 102 34 160 34C218 34 268 66 292 144" stroke="currentColor" stroke-width="1.2"/>
          <path d="M48 144C70 82 112 54 160 54C208 54 250 82 272 144" stroke="currentColor" stroke-width="0.9" stroke-dasharray="3 4"/>
          <path d="M74 144C92 98 124 76 160 76C196 76 228 98 246 144" stroke="currentColor" stroke-width="0.85" stroke-opacity="0.72"/>
          <path d="M160 34V144M112 44L138 144M208 44L182 144" stroke="currentColor" stroke-width="0.75" stroke-opacity="0.55"/>
          <path d="M160 74L165 92L183 97L165 102L160 120L155 102L137 97L155 92L160 74Z" stroke="currentColor" stroke-width="1.05" fill="currentColor" fill-opacity="0.1"/>
          <path d="M18 144H302M46 156H274" stroke="currentColor" stroke-width="1" stroke-linecap="round"/>
          <circle cx="90" cy="128" r="1.5" fill="currentColor"/>
          <circle cx="230" cy="128" r="1.5" fill="currentColor"/>
          <circle cx="160" cy="20" r="2" fill="currentColor"/>
        </svg>`
    },
    {
      id: "taipei-arena-2024",
      plateNo: "PLATE 02",
      category: "tour",
      categoryLabel: "WORLD TOUR · 世界巡演",
      title: "台北巡演雙夜溫柔合唱",
      subtitle: "SHOW WHAT I HAVE · Taipei Linkou Nights",
      date: "2024.03.02–03",
      city: "Taipei, Taiwan",
      venue: "NTSU Arena (Linkou) 國立體育大學綜合體育館",
      attendance: "18,000+ DIVE · 加場完售",
      accent: "#D89AA4",
      bg: "#22191C",
      eraId: "ive-mine",
      trackId: "either-way",
      photo: "./assets/images/stages/taipei-arena-2024.jpg",
      photoAlt: "IVE 全員身著粉彩浪漫洋裝於《SHOW WHAT I HAVE》世界巡演舞台合演，背景綻放夢幻紫粉蝴蝶結與飛鳥視覺光影",
      photoPosition: "center 52%",
      photoCredit: "SHOW WHAT I HAVE World Tour Live Archive · Photo by Robbie Klinkenberg via Wikimedia Commons (CC BY-SA 4.0)",
      highlight: "加場連開兩夜，全場整齊合唱〈Either Way〉與〈Shine With Me〉成為初春記憶。",
      essay:
        "2024 年三月春夜，《SHOW WHAT I HAVE》台北站在滿場應援星光中連演兩晚。從《I'VE MINE》細膩動人的〈Either Way〉、俏皮迷人的〈Off The Record〉到氣場全開的〈Baddie〉，成員們多次走向延伸舞台回應看台手幅；安可尾聲〈Shine With Me〉的溫柔大合唱，更讓舞台與觀眾席的距離化為零。",
      setlist: [
        "I AM",
        "Either Way",
        "Off The Record",
        "Baddie",
        "After LIKE",
        "Shine With Me"
      ],
      artworkSvg: `
        <svg viewBox="0 0 320 180" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect x="44" y="26" width="232" height="128" stroke="currentColor" stroke-width="0.85" stroke-opacity="0.45"/>
          <path d="M72 138L128 96H192L248 138" stroke="currentColor" stroke-width="1.1"/>
          <path d="M128 96V60C128 42.3 142.3 28 160 28C177.7 28 192 42.3 192 60V96" stroke="currentColor" stroke-width="1.15"/>
          <path d="M56 76C88 60 124 88 160 72C196 56 232 84 264 68" stroke="currentColor" stroke-width="0.9" stroke-dasharray="2 4"/>
          <path d="M160 108L164 118L174 122L164 126L160 136L156 126L146 122L156 118L160 108Z" stroke="currentColor" stroke-width="1" fill="currentColor" fill-opacity="0.1"/>
          <circle cx="94" cy="52" r="2.2" fill="currentColor"/>
          <circle cx="226" cy="52" r="2.2" fill="currentColor"/>
          <path d="M32 146H288" stroke="currentColor" stroke-width="1"/>
        </svg>`
    },
    {
      id: "kspo-show-what-i-am-2025",
      plateNo: "PLATE 03",
      category: "tour",
      categoryLabel: "WORLD TOUR · 世界巡演",
      title: "首爾啟航《SHOW WHAT I AM》",
      subtitle: "2nd World Tour Opening at KSPO Dome",
      date: "2025.10.31–11.02",
      city: "Seoul, Korea",
      venue: "KSPO Dome 首爾奧林匹克體操競技場",
      attendance: "36,000+ DIVE · 三日啟航",
      accent: "#B9C7D9",
      bg: "#181C22",
      eraId: "ive-secret",
      trackId: "xoxz",
      photo: "./assets/images/stages/kspo-show-what-i-am-2025.jpg",
      photoAlt: "IVE 於第二次世界巡演《SHOW WHAT I AM》現場換上暗夜鉚釘皮革舞台裝束，在深邃靛藍聚光燈下演繹俐落群舞",
      photoPosition: "center 30%",
      photoCredit: "SHOW WHAT I AM 2nd World Tour Live Archive · Photo by David Lee via Wikimedia Commons (CC BY 4.0)",
      highlight: "第二次世界巡演首爾連演三日，全面展開《IVE EMPATHY》與《IVE SECRET》新章。",
      essay:
        "2025 年深秋，IVE 重返首爾奧林匹克體操競技場揭開全新世界巡演《SHOW WHAT I AM》序幕。延續〈XOXZ〉神祕午夜沙龍與〈REBEL HEART〉的熾熱能量，寬幅立體延伸舞台結合多層次光影結構，為全球 DIVE 宣告她們從『自愛』走向『共鳴』後的全新舞台格局。",
      setlist: [
        "XOXZ",
        "GOTCHA (Baddest Eros)",
        "REBEL HEART",
        "ATTITUDE",
        "TKO",
        "Midnight Kiss"
      ],
      artworkSvg: `
        <svg viewBox="0 0 320 180" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <ellipse cx="160" cy="48" rx="92" ry="20" stroke="currentColor" stroke-width="1.15"/>
          <ellipse cx="160" cy="48" rx="58" ry="11" stroke="currentColor" stroke-width="0.85" stroke-dasharray="3 3"/>
          <path d="M68 48L44 134M252 48L276 134M106 58L94 134M214 58L226 134" stroke="currentColor" stroke-width="0.8" stroke-opacity="0.58"/>
          <path d="M98 150L138 110H182L222 150Z" stroke="currentColor" stroke-width="1.15" fill="currentColor" fill-opacity="0.08"/>
          <circle cx="160" cy="96" r="14" stroke="currentColor" stroke-width="1"/>
          <path d="M160 76V116M140 96H180" stroke="currentColor" stroke-width="0.85"/>
          <path d="M26 150H294" stroke="currentColor" stroke-width="1"/>
        </svg>`
    },
    {
      id: "lolla-chicago-2024",
      plateNo: "PLATE 04",
      category: "festival",
      categoryLabel: "FESTIVAL · 國際音樂節",
      title: "芝加哥 Lollapalooza 盛夏舞台",
      subtitle: "Grant Park Main Stage · Live Band Debut",
      date: "2024.08.03",
      city: "Chicago, USA",
      venue: "Grant Park · Lollapalooza Main Stage",
      attendance: "70,000+ 觀眾 · 戶外音樂節",
      accent: "#AEC6B4",
      bg: "#19201B",
      eraId: "ive-switch",
      trackId: "heya",
      photo: "./assets/images/stages/lolla-chicago-2024.jpg",
      photoAlt: "IVE 六位成員登上大型戶外音樂節舞台熱力唱跳〈I AM〉，金色煙火火花伴隨晴空雲彩屏幕點亮夜空",
      photoPosition: "center 30%",
      photoCredit: "K-POP Super Live Outdoor Festival Archive · Photo by Korea.net / KOCIS via Wikimedia Commons (CC BY-SA 2.0)",
      highlight: "45 分鐘全開麥搖滾樂團編制震撼格蘭特公園，〈HEYA〉與〈I AM〉點燃北美午後。",
      essay:
        "在芝加哥格蘭特公園的盛夏陽光下，IVE 站上 Lollapalooza 主舞台迎接數萬名世界各地樂迷。長達 45 分鐘不間斷的現場樂團編曲中，〈HEYA (해야)〉融合東方韻律的奔放魅力與〈I AM〉、〈Accendio〉的穩健全開麥實力掀起陣陣合唱浪潮，成為當年夏季最受國際樂評矚目的現場之一。",
      setlist: [
        "I AM",
        "ROYAL",
        "Accendio",
        "HEYA (해야)",
        "LOVE DIVE",
        "After LIKE"
      ],
      artworkSvg: `
        <svg viewBox="0 0 320 180" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M52 138V52H88V138M232 138V52H268V138" stroke="currentColor" stroke-width="1.15"/>
          <path d="M52 52L70 36L88 52M232 52L250 36L268 52" stroke="currentColor" stroke-width="0.95"/>
          <path d="M88 64H232M88 108H232" stroke="currentColor" stroke-width="0.85" stroke-opacity="0.65"/>
          <circle cx="160" cy="86" r="24" stroke="currentColor" stroke-width="1.1" fill="currentColor" fill-opacity="0.07"/>
          <path d="M114 86A46 46 0 0 1 206 86" stroke="currentColor" stroke-width="0.85" stroke-dasharray="3 4"/>
          <path d="M24 148C66 138 112 152 160 144C208 136 254 150 296 140" stroke="currentColor" stroke-width="0.95" stroke-linecap="round"/>
          <path d="M160 32V48M136 38L144 50M184 38L176 50" stroke="currentColor" stroke-width="0.9" stroke-linecap="round"/>
        </svg>`
    },
    {
      id: "lolla-europe-2025",
      plateNo: "PLATE 05",
      category: "festival",
      categoryLabel: "FESTIVAL · 國際音樂節",
      title: "巴黎・柏林雙城音樂節遠征",
      subtitle: "Lollapalooza Berlin & Paris · Summer 2025",
      date: "2025.07",
      city: "Paris & Berlin, Europe",
      venue: "Lollapalooza Europe Main Stage",
      attendance: "60,000+ 歐洲樂迷 · 雙城主舞台",
      accent: "#E2BA87",
      bg: "#231C17",
      eraId: "ive-empathy",
      trackId: "rebel-heart",
      photo: "./assets/images/stages/lolla-europe-2025.jpg",
      photoAlt: "IVE 成員身著純白水晶舞台裝於歐洲巡演舞台齊聲高舉右臂互動，台下觀眾席應援燈海與舞台霧光交織",
      photoPosition: "center 38%",
      photoCredit: "SHOW WHAT I HAVE European Live Archive · Photo by Robbie Klinkenberg via Wikimedia Commons (CC BY-SA 4.0)",
      highlight: "橫跨柏林與巴黎兩大歐洲戶外舞台，以〈REBEL HEART〉與〈ATTITUDE〉寫下盛夏詩篇。",
      essay:
        "繼北美大獲好評後，IVE 於 2025 年七月接連站上 Lollapalooza 柏林與巴黎舞台。黃昏微風裡，〈REBEL HEART〉激昂的弦樂旋律與〈ATTITUDE〉輕快自信的節奏在歐陸夜空迴盪，台上台下跨越語言的共鳴合唱，將『Empathy』的信念化為最動人的夏日風景。",
      setlist: [
        "REBEL HEART",
        "ATTITUDE",
        "I AM",
        "HEYA (해야)",
        "Kitsch",
        "After LIKE"
      ],
      artworkSvg: `
        <svg viewBox="0 0 320 180" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M74 142V76C74 48 112 32 160 32C208 32 246 48 246 76V142" stroke="currentColor" stroke-width="1.15"/>
          <path d="M104 142V86C104 64 128 52 160 52C192 52 216 64 216 86V142" stroke="currentColor" stroke-width="0.9" stroke-dasharray="2 3"/>
          <path d="M160 22L150 92H170L160 22Z" stroke="currentColor" stroke-width="0.85" stroke-opacity="0.72"/>
          <path d="M40 118C90 100 130 132 160 116C190 100 230 132 280 114" stroke="currentColor" stroke-width="0.95"/>
          <circle cx="160" cy="116" r="3" fill="currentColor"/>
          <path d="M28 142H292" stroke="currentColor" stroke-width="1.1"/>
        </svg>`
    },
    {
      id: "mma-daesang-trilogy",
      plateNo: "PLATE 06",
      category: "awards",
      categoryLabel: "AWARDS · 頒獎典禮",
      title: "年度大賞三部曲・典禮殿堂",
      subtitle: "MMA / MAMA Grand Ceremony Chronicles",
      date: "2022–2026",
      city: "Seoul / Global",
      venue: "MMA · MAMA Grand Awards Stage",
      attendance: "Daesang · 年度大賞榮耀編年",
      accent: "#E0AE8E",
      bg: "#231A1D",
      eraId: "love-dive",
      trackId: "love-dive",
      photo: "./assets/images/stages/mma-daesang-trilogy.jpg",
      photoAlt: "IVE 全員以高訂黑色禮服優雅現身 2024 Melon Music Awards（MMA）頒獎典禮紅毯舞台，展現典禮王者氣度",
      photoPosition: "center 18%",
      photoCredit: "2024 Melon Music Awards Gala Archive · Photo by 10Asia via Wikimedia Commons (CC BY 3.0)",
      highlight: "從〈LOVE DIVE〉雙冠奇蹟、〈I've IVE〉年度專輯到〈BANG BANG〉的典禮高訂敘事。",
      essay:
        "自 2022 年在 MMA 與 MAMA 以〈LOVE DIVE〉寫下新人賞與年度歌曲大賞雙冠神話起，IVE 每年的年末頒獎典禮皆如一部高訂電影短片：從邱比特鏡面群舞、2023 年《I've IVE》交響弦樂殿堂，一直到 2026 年〈BANG BANG〉再奪 MMA 年度歌曲，每一幕都凝鍊了她們五年間從容進化的王者風範。",
      setlist: [
        "ELEVEN (Ceremony Intro)",
        "LOVE DIVE (Grand Ver.)",
        "I AM (Orchestra Ver.)",
        "REBEL HEART",
        "BANG BANG"
      ],
      artworkSvg: `
        <svg viewBox="0 0 320 180" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M160 24L170 50L198 54L174 72L180 100L160 85L140 100L146 72L122 54L150 50L160 24Z" stroke="currentColor" stroke-width="1.1" fill="currentColor" fill-opacity="0.09"/>
          <path d="M96 116C84 94 90 66 112 52M224 116C236 94 230 66 208 52" stroke="currentColor" stroke-width="0.95" stroke-linecap="round"/>
          <path d="M74 148H246M92 136H228M112 124H208" stroke="currentColor" stroke-width="1.05" stroke-linecap="round"/>
          <path d="M160 102V124" stroke="currentColor" stroke-width="1"/>
          <circle cx="62" cy="76" r="2" fill="currentColor"/>
          <circle cx="258" cy="76" r="2" fill="currentColor"/>
        </svg>`
    },
    {
      id: "revive-solo-showcase-2026",
      plateNo: "PLATE 07",
      category: "showcase",
      categoryLabel: "SHOWCASE · 紀念舞台",
      title: "《REVIVE+》二專六人獨唱初登場",
      subtitle: "2nd Studio Album & 6-Solo Premiere Stage",
      date: "2026.02.23",
      city: "Seoul, Korea",
      venue: "YES24 Live Hall · REVIVE+ Showcase",
      attendance: "Media & DIVE Premiere · 6 Solo",
      accent: "#D5C19E",
      bg: "#1B1920",
      eraId: "revive-plus",
      trackId: "bang-bang",
      photo: "./assets/images/stages/revive-solo-showcase-2026.jpg",
      photoAlt: "IVE 六位成員身著象牙白與粉膚色高訂禮服於典禮舞台持麥微笑致意與鼓掌，展現純淨優雅的團隊群像",
      photoPosition: "center 20%",
      photoCredit: "Melon Music Awards Celebration Archive · Photo by K-POPIT 케이팝잇 via Wikimedia Commons (CC BY 3.0)",
      highlight: "雙主打〈BANG BANG〉、〈BLACKHOLE〉與六位成員專屬 Solo 舞台首度公開獻唱。",
      essay:
        "2026 年二月，闊別近三年的第二張正規專輯《REVIVE+》正式揭幕。在首爾發行紀念 Showcase 上，IVE 不僅以充滿爆發力的雙主打〈BANG BANG〉與〈BLACKHOLE〉驚豔四座，更輪番揭曉〈Force〉、〈Odd〉、〈In Your Heart〉、〈8〉、〈Unreal〉與〈Super ICY〉六首全創作參與的個人獨唱舞台，讓六種截然不同的美學在同一個夜晚齊聲綻放。",
      setlist: [
        "BANG BANG",
        "BLACKHOLE",
        "8 (Jang Wonyoung) · Force (An Yujin)",
        "Odd (Gaeul) · In Your Heart (Rei)",
        "Unreal (Liz) · Super ICY (Leeseo)"
      ],
      artworkSvg: `
        <svg viewBox="0 0 320 180" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <rect x="40" y="54" width="32" height="82" rx="16" stroke="currentColor" stroke-width="0.95"/>
          <rect x="82" y="44" width="32" height="92" rx="16" stroke="currentColor" stroke-width="1"/>
          <rect x="124" y="34" width="32" height="102" rx="16" stroke="currentColor" stroke-width="1.15"/>
          <rect x="164" y="34" width="32" height="102" rx="16" stroke="currentColor" stroke-width="1.15"/>
          <rect x="206" y="44" width="32" height="92" rx="16" stroke="currentColor" stroke-width="1"/>
          <rect x="248" y="54" width="32" height="82" rx="16" stroke="currentColor" stroke-width="0.95"/>
          <path d="M34 94C90 76 130 112 160 94C190 76 230 112 286 94" stroke="currentColor" stroke-width="0.85" stroke-dasharray="2 3"/>
          <path d="M24 148H296" stroke="currentColor" stroke-width="1"/>
        </svg>`
    },
    {
      id: "fifth-anniversary-2026",
      plateNo: "PLATE 08",
      category: "showcase",
      categoryLabel: "SHOWCASE · 紀念舞台",
      title: "五週年冬季沙龍紀念夜",
      subtitle: "5th Anniversary Salon Stage · Looks Can Kill",
      date: "2026.12.01",
      city: "Seoul, Korea",
      venue: "ATELIER 5th Anniversary Salon Stage",
      attendance: "5th Anniversary · Special Edition",
      accent: "#DDA6AE",
      bg: "#21181B",
      eraId: "looks-can-kill",
      trackId: "looks-can-kill",
      photo: "./assets/images/stages/fifth-anniversary-2026.jpg",
      photoAlt: "IVE 六位成員於 2026 年第 40 屆金唱片大賞（Golden Disc Awards）換上純白星光禮服合影並比出愛心手勢，慶賀出道五週年盛典",
      photoPosition: "center 20%",
      photoCredit: "40th Golden Disc Awards (2026) Gala Archive · Photo by 티비텐 TV10 via Wikimedia Commons (CC BY 4.0)",
      highlight: "慶祝 2021.12.01 出道五週年與五輯《Looks Can Kill》里程碑的溫暖沙龍演出。",
      essay:
        "2026 年 12 月 1 日，距離《ELEVEN》最初閃耀的那個冬夜正好五年。在燭光與絲絨簾幕交織的五週年紀念沙龍舞台上，IVE 重編獻唱〈ELEVEN〉與〈LOVE DIVE〉致敬起點，並以第五張迷你專輯主打〈Looks Can Kill〉與〈CRUMBS〉展現九張百萬銷量與進軍 Billboard 200 的沉穩氣度，最後將一首〈Shine With Me〉再次交到 DIVE 手中。",
      setlist: [
        "ELEVEN (5th Anniv. Salon Ver.)",
        "LOVE DIVE",
        "Looks Can Kill",
        "CRUMBS",
        "Shine With Me"
      ],
      artworkSvg: `
        <svg viewBox="0 0 320 180" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M46 146V44C46 34 54 26 64 26H256C266 26 274 34 274 44V146" stroke="currentColor" stroke-width="1"/>
          <path d="M46 44C82 64 114 60 160 34C206 60 238 64 274 44" stroke="currentColor" stroke-width="0.9"/>
          <circle cx="160" cy="88" r="34" stroke="currentColor" stroke-width="1" stroke-dasharray="2 4"/>
          <path d="M144 68L160 112L176 68" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="102" cy="88" r="2" fill="currentColor"/>
          <circle cx="218" cy="88" r="2" fill="currentColor"/>
          <circle cx="160" cy="134" r="2" fill="currentColor"/>
          <path d="M28 146H292" stroke="currentColor" stroke-width="1.1"/>
        </svg>`
    }
  ]
};

if (typeof window !== "undefined") window.ATELIER_STAGE_DATA = STAGE_DATA;
if (typeof module !== "undefined" && module.exports) module.exports = STAGE_DATA;
