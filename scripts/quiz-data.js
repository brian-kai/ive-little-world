/* ==========================================================================
   ATELIER IVE — L'Examen DIVE (Soul Era & Muse Personality Quiz Data)
   Editorial Traditional Chinese + French/English Subtitles
   ========================================================================== */

(function (root) {
  "use strict";

  const QUIZ_DATA = {
    questions: [
      {
        id: "q1",
        kicker: "QUESTION I · NOCTURNE",
        title: "深夜的街景氛圍：如果今晚有一小時的獨處漫步，你會走向哪裡？",
        subtitle: "Midnight Atmosphere — Which nocturnal street scene draws your footsteps?",
        options: [
          {
            label: "鏡面櫥窗映著雨後微光與玫瑰霓虹的靜謐巷弄",
            en: "Rain-kissed boutique windows reflecting soft rose neon in a quiet alley",
            eraWeights: { "love-dive": 3, "looks-can-kill": 1 },
            museWeights: { wonyoung: 3, leeseo: 1 }
          },
          {
            label: "天橋上遠眺整座城市燈火與即將破曉的天際線",
            en: "An elevated walkway overlooking city lights before the break of dawn",
            eraWeights: { "ive-ive": 3, "ive-empathy": 1 },
            museWeights: { yujin: 3, liz: 1 }
          },
          {
            label: "掛著暖黃串燈、流洩木吉他與海風氣息的轉角咖啡館",
            en: "A cozy corner café strung with warm amber bulbs and acoustic melodies",
            eraWeights: { "ive-empathy": 3, "ive-switch": 1 },
            museWeights: { liz: 3, rei: 1 }
          },
          {
            label: "只剩黑膠唱盤與低頻節拍在迴盪的午夜藝術沙龍",
            en: "A velvet-lit midnight vinyl lounge humming with crisp basslines",
            eraWeights: { "revive-plus": 3, "love-dive": 1 },
            museWeights: { gaeul: 3, wonyoung: 1 }
          }
        ]
      },
      {
        id: "q2",
        kicker: "QUESTION II · COURAGE",
        title: "面對新挑戰的心境：當眼前出現一扇未知的大門，你的第一個念頭是？",
        subtitle: "Facing the Unknown — How does your inner compass respond to a new chapter?",
        options: [
          {
            label: "「就趁現在華麗登場」——相信自己的氣場足以改寫劇本",
            en: "Step into the spotlight—your gaze alone rewrites the opening scene",
            eraWeights: { "looks-can-kill": 3, "love-dive": 1 },
            museWeights: { leeseo: 3, wonyoung: 1 }
          },
          {
            label: "「飛向更高處吧」——把未知當成助跑道，坦然迎接所有目光",
            en: "Fly higher than yesterday—turn uncertainty into an open runway",
            eraWeights: { "ive-ive": 3, "revive-plus": 1 },
            museWeights: { yujin: 3, gaeul: 1 }
          },
          {
            label: "「換個視角就會看見秘境」——把難題拆解成奇幻又有趣的謎題",
            en: "Flip the perspective—transform every hurdle into an enchanting riddle",
            eraWeights: { "ive-switch": 3, "ive-empathy": 1 },
            museWeights: { rei: 3, liz: 1 }
          },
          {
            label: "「守住自己的節奏」——在沉靜裡蓄滿力量，等待最精準的一拍",
            en: "Hold your own tempo—gather quiet focus until the exact beat drops",
            eraWeights: { "revive-plus": 3, "looks-can-kill": 1 },
            museWeights: { gaeul: 3, leeseo: 1 }
          }
        ]
      },
      {
        id: "q3",
        kicker: "QUESTION III · GARDEROBE & PARFUM",
        title: "你的週末穿搭與香調：翻開衣櫃，最能代表此刻心情的造型是？",
        subtitle: "Weekend Silhouette & Scent — Which editorial look speaks to your mood?",
        options: [
          {
            label: "絲緞襯衫與珍珠耳墜，揉合大馬士革玫瑰與微甜櫻桃木香調",
            en: "Silk ribbon blouse, pearl drops, and a trail of velvet rose & cherry wood",
            eraWeights: { "love-dive": 3, "ive-switch": 1 },
            museWeights: { wonyoung: 3, rei: 1 }
          },
          {
            label: "象牙白羊絨開襟衫配單寧長褲，散發白茶、柑橘與海鹽氣息",
            en: "Ivory cashmere cardigan and vintage denim, scented with white tea & sea salt",
            eraWeights: { "ive-empathy": 3, "ive-ive": 1 },
            museWeights: { liz: 3, yujin: 1 }
          },
          {
            label: "復古蕾絲領片與撞色貝蕾帽，帶點青蘋果、白麝香與底片濾鏡感",
            en: "Vintage lace collar and beret with crisp green apple, musk & pastel film grain",
            eraWeights: { "ive-switch": 3, "love-dive": 1 },
            museWeights: { rei: 3, wonyoung: 1 }
          },
          {
            label: "剪裁俐落的深炭黑西裝外套，點綴雪松、冷冽佛手柑與琥珀尾韻",
            en: "Sharp obsidian tailored blazer layered with cedarwood, bergamot & amber",
            eraWeights: { "revive-plus": 3, "ive-ive": 1 },
            museWeights: { gaeul: 3, yujin: 1 }
          }
        ]
      },
      {
        id: "q4",
        kicker: "QUESTION IV · POÉTIQUE",
        title: "最觸動你的歌詞意象：哪一句紙頁邊緣的筆記，會讓你想畫下底線？",
        subtitle: "Lyric Imagery — Which poetic line stays underlined in your margin?",
        options: [
          {
            label: "「屏住呼吸躍入深海，只要懷抱去愛的勇氣，隨時都是優雅瞬間。」",
            en: "Hold your breath and dive in—courage is the purest form of elegance.",
            eraWeights: { "love-dive": 3, "ive-empathy": 1 },
            museWeights: { wonyoung: 3, liz: 1 }
          },
          {
            label: "「別害怕成為特別的光，那是你人生最耀眼、無可取代的段落。」",
            en: "Never fear standing out as your own light—this sky belongs to your wings.",
            eraWeights: { "ive-ive": 3, "looks-can-kill": 1 },
            museWeights: { yujin: 3, leeseo: 1 }
          },
          {
            label: "「就算偶爾與世界格格不入，也請保護好心中那顆叛逆又溫暖的心。」",
            en: "Even when out of step with the world, keep your rebel heart tender and true.",
            eraWeights: { "ive-empathy": 3, "love-dive": 1 },
            museWeights: { liz: 3, wonyoung: 1 }
          },
          {
            label: "「不需要等待誰遞上許可，當你推開門的那一刻，全場都是你的特寫。」",
            en: "Wait for no permission—the moment you enter, every frame belongs to you.",
            eraWeights: { "looks-can-kill": 3, "revive-plus": 1 },
            museWeights: { leeseo: 3, gaeul: 1 }
          }
        ]
      },
      {
        id: "q5",
        kicker: "QUESTION V · SOUS LES PROJECTEURS",
        title: "站在舞台聚光燈下的瞬間：如果能定格一幕演唱會畫面，你最嚮往哪一秒？",
        subtitle: "Under the Stage Lights — Which live performance frame captures your heart?",
        options: [
          {
            label: "紅絲絨大幕拉開、全場瞬間屏息時，特寫鏡頭定格的那一記眼神",
            en: "The velvet curtain parts in silence—a single close-up gaze steals the arena",
            eraWeights: { "looks-can-kill": 3, "ive-ive": 1 },
            museWeights: { leeseo: 3, yujin: 1 }
          },
          {
            label: "萬人齊聲合唱亮起銀白燈海，抬頭望向看台張開雙臂的高潮副歌",
            en: "Tens of thousands singing in unison beneath an ocean of ivory starlight",
            eraWeights: { "ive-ive": 3, "ive-switch": 1 },
            museWeights: { yujin: 3, rei: 1 }
          },
          {
            label: "燈光切換成赤金日輪與奇幻靛藍，彷彿走進東方神話繪卷的轉場",
            en: "Gold eclipse beams and indigo mist transforming the stage into living folklore",
            eraWeights: { "ive-switch": 3, "revive-plus": 1 },
            museWeights: { rei: 3, gaeul: 1 }
          },
          {
            label: "低音貝斯震動地板、全場跟著俐落刀群舞整齊律動的安可高潮",
            en: "Synchronized choreography pulsing to heavy bass during a breathless encore",
            eraWeights: { "revive-plus": 3, "ive-empathy": 1 },
            museWeights: { gaeul: 3, liz: 1 }
          }
        ]
      },
      {
        id: "q6",
        kicker: "QUESTION VI · MÉMOIRE",
        title: "五年後你想保留的記憶座標：在時光膠囊裡，你會放進哪一件紀念品？",
        subtitle: "Five-Year Coordinate — What keepsake will you seal inside your time capsule?",
        options: [
          {
            label: "夾在燙金手帳裡的一張拍立得底片與乾燥白玫瑰花瓣",
            en: "A Polaroid tucked beside pressed white rose petals in a gilded notebook",
            eraWeights: { "love-dive": 3, "ive-ive": 1 },
            museWeights: { wonyoung: 3, yujin: 1 }
          },
          {
            label: "寫滿真摯字句的手寫信箋，與陪自己度過無數夜晚的耳機歌單",
            en: "Handwritten letters and the late-night playlist that comforted every season",
            eraWeights: { "ive-empathy": 3, "looks-can-kill": 1 },
            museWeights: { liz: 3, leeseo: 1 }
          },
          {
            label: "色彩柔和的可愛 MINIVE 吊飾與寫著祕密暗號的插畫明信片",
            en: "A pastel MINIVE charm and an illustrated postcard marked with secret codes",
            eraWeights: { "ive-switch": 3, "revive-plus": 1 },
            museWeights: { rei: 3, gaeul: 1 }
          },
          {
            label: "燙印日期的巨蛋演唱會票根，與提醒自己永遠閃耀的黑膠試壓盤",
            en: "An embossed stadium ticket stub and a test-pressing vinyl stamped with 2026",
            eraWeights: { "looks-can-kill": 3, "ive-switch": 1 },
            museWeights: { leeseo: 3, rei: 1 }
          }
        ]
      }
    ],

    results: [
      {
        eraId: "love-dive",
        eraTitle: "LOVE DIVE",
        year: "2022",
        archetypeTitle: "深海邱比特 · 優雅自愛的哲學家",
        archetypeEn: "Le Narcisse d'Or · The Elegant Diver",
        defaultMuseId: "wonyoung",
        signatureSong: "LOVE DIVE",
        trackId: "love-dive",
        reading:
          "你的靈魂底色屬於 2022 年那場席捲樂壇的鏡面浪潮。你不靠喧囂證明自己，而是懂得在屏息之間優雅躍入未知——對生活保持從容的儀式感，同時擁有一顆勇敢去愛、也深深珍愛自己的心。",
        luckyNote: "Lucky Note · 屏住呼吸躍入未知的瞬間，優雅早已替你寫好答案。",
        recommendedTheme: "rose",
        accent: "#8F3242"
      },
      {
        eraId: "ive-ive",
        eraTitle: "I've IVE",
        year: "2023",
        archetypeTitle: "破曉領航者 · 高空飛翔的自我宣言",
        archetypeEn: "L'Aurore Dorée · Sovereign Radiance",
        defaultMuseId: "yujin",
        signatureSong: "I AM",
        trackId: "i-am",
        reading:
          "你身上閃耀著《I've IVE》那種如破曉般明朗而堅定的光束。無論面對多少期待或考驗，你總能冷靜校準方向、帶著同伴一同奔向更開闊的天際線——真正的高光時刻，是你坦然相信自己的那一秒。",
        luckyNote: "Lucky Note · 別害怕成為與眾不同的光，整片高空都在等你張開雙翼。",
        recommendedTheme: "ivory",
        accent: "#A67C3B"
      },
      {
        eraId: "ive-switch",
        eraTitle: "IVE SWITCH",
        year: "2024",
        archetypeTitle: "奇幻鏡界織夢者 · 雙重視角的魔法師",
        archetypeEn: "Le Prisme Fantastique · Mystic Switch",
        defaultMuseId: "rei",
        signatureSong: "HEYA (해야)",
        trackId: "heya",
        reading:
          "你的內心住著一座奇幻畫廊，既愛復古底片與柔和粉彩的溫柔細節，也能在轉瞬間切換成神秘而驚豔的東方神話視角。你擅長在平凡日常裡發現隱藏的驚喜暗號，為身邊的人點亮意想不到的風景。",
        luckyNote: "Lucky Note · 輕轉視角的萬花筒，日常邊界之外正藏著你的奇幻王國。",
        recommendedTheme: "obsidian",
        accent: "#4E6B58"
      },
      {
        eraId: "ive-empathy",
        eraTitle: "IVE EMPATHY",
        year: "2025",
        archetypeTitle: "叛逆溫柔的共鳴詩 · 赤誠同行者",
        archetypeEn: "La Résonance · Rebel Heart & Grace",
        defaultMuseId: "liz",
        signatureSong: "REBEL HEART",
        trackId: "rebel-heart",
        reading:
          "你已從單純的自我凝視走向溫柔而深邃的共鳴。你既有不願被世俗框架馴服的赤誠稜角，也有像海風般靜靜接住朋友情緒的柔軟力道——你明白最動人的力量，是讓自己與同路人一起發光。",
        luckyNote: "Lucky Note · 溫柔從來不是妥協，而是看遍世界後依然選擇真誠歌唱。",
        recommendedTheme: "ivory",
        accent: "#9C6B3B"
      },
      {
        eraId: "revive-plus",
        eraTitle: "REVIVE+",
        year: "2026",
        archetypeTitle: "午夜重生節拍 · 沉靜而炙熱的蛻變",
        archetypeEn: "La Renaissance · Midnight Kinetic",
        defaultMuseId: "gaeul",
        signatureSong: "BANG BANG",
        trackId: "bang-bang",
        reading:
          "你的靈魂與二專《REVIVE+》同步脈動——外表看似沉靜克制，內心卻蘊藏著隨時能引爆全場的俐落節奏。你重視長久累積的底氣，懂得在夜色中打磨作品，一旦站上舞台便以無懈可擊的姿態震撼所有人。",
        luckyNote: "Lucky Note · 不必追趕別人的鐘擺，屬於你的精準節拍正在蓄力重生。",
        recommendedTheme: "obsidian",
        accent: "#2F3E56"
      },
      {
        eraId: "looks-can-kill",
        eraTitle: "Looks Can Kill",
        year: "2026",
        archetypeTitle: "銀幕女主角 · 銳利耀眼的五週年星芒",
        archetypeEn: "L'Héroïne · Cinematic Magnetism",
        defaultMuseId: "leeseo",
        signatureSong: "Looks Can Kill",
        trackId: "looks-can-kill",
        reading:
          "你天生擁有五週年《Looks Can Kill》的電影感氣場——不需多餘解釋，一個從容的轉身便能定格整座場域的視線。你擁抱成長帶來的銳利度，也永遠保有初登場時那份無畏而炙熱的少女星光。",
        luckyNote: "Lucky Note · 當你自信推開大門的那一刻，全場鏡頭皆為你而定格。",
        recommendedTheme: "rose",
        accent: "#B55D47"
      }
    ]
  };

  if (typeof window !== "undefined") {
    window.ATELIER_QUIZ_DATA = QUIZ_DATA;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = QUIZ_DATA;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
