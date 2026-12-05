/* ==========================================================================
   ATELIER IVE — Curated Member Profile Monographs (Verified through Dec 2026)
   Pure static dataset exported for both browser & Node unit verification
   ========================================================================== */

(function () {
  "use strict";

  const MEMBER_PROFILES_DATA = {
    memberOrder: ["yujin", "gaeul", "rei", "wonyoung", "liz", "leeseo"],

    profiles: {
      yujin: {
        id: "yujin",
        monographCode: "MONOGRAPH I",
        zodiac: "處女座 · Virgo",
        symbol: "☉ Soleil · 晨光",
        fanNickname: "安狗狗 / 隊長俞真",
        metaDescription:
          "ATELIER IVE 五週年人物專誌 MONOGRAPH I：安俞真（AN YUJIN）深度人物寫真、〈Heroine〉詞作與二專《REVIVE+》個人單曲〈Force〉音樂編年、MINIVE 角色 GANGANJI 與舞台典藏。",
        chord: [293.66, 369.99, 440.0, 554.37, 659.25],
        signatureQuote: {
          tc: "在聚光燈亮起之前，先讓自己成為能照亮彼此的光；只要我們並肩站上舞台，就能飛往更高的天空。",
          en: "Before the spotlights rise, let us become the light that steadies one another—together, every horizon opens.",
          source: "ATELIER IVE · 5th Anniversary Monograph Note"
        },
        quotes: [
          {
            tc: "身處暴風中心也不會動搖的理由，是因為身後有成員，前方永遠有閃耀著的 DIVE。",
            en: "Even at the center of the storm, I never waver—because my members stand beside me, and DIVE shines ahead.",
            context: "隊長視角 · Leadership"
          },
          {
            tc: "如果人生是一場沒有預演的長鏡頭，我想把〈Heroine〉寫給每一位在日常裡勇敢前行的主角。",
            en: "If life is an unrehearsed long take, I wrote 'Heroine' for everyone moving forward with quiet bravery.",
            context: "創作靈感 · Songwriting"
          },
          {
            tc: "別害怕偶爾流露真實的自己；能放聲大笑，也能全力以赴地歌唱，這就是屬於我的 Force。",
            en: "Never fear showing who you truly are—to laugh wholeheartedly and sing with full conviction is my Force.",
            context: "二專獨唱 · REVIVE+ Era"
          }
        ],
        extendedBio: [
          "出生於大田廣域市的安俞真，彷彿天生帶著初秋正午的朗闊陽光。2021 年初冬以 IVE 隊長之姿隨《ELEVEN》登場時，她年僅十八歲，卻已展現出超越年齡的沉穩格局與舞台掌控力。173 公分的修長身姿與標誌性的爽朗笑靨，使她在鏡頭前既能承載高級時裝的俐落輪廓，亦能於私下流露如「安狗狗」般真摯毫無距離感的親和力。",
          "在音樂維度上，安俞真的聲線如破曉時分貫穿雲層的金色光束——清亮、飽滿且極具穿透力。從《LOVE DIVE》優雅魅惑的低吟轉折，到首張正規專輯《I've IVE》代表作〈I AM〉裡令人屏息的高音躍升，她始終是 IVE 群像和聲中最穩固的樑柱。2023 年更親筆為收錄曲〈Heroine〉單獨填詞，以第一人稱書寫屬於當代女性的無畏敘事，展露細膩的文字筆觸。",
          "跨入五週年的 2026 年，從芝加哥 Lollapalooza 的炙熱午后到東京巨蛋九萬五千名觀眾的純白星海，安俞真已然淬鍊成真正意義上的全能領航者。無論是在 FENDI 時尚伸展台與綜藝節目裡收放自如的機智光芒，抑或是在二專《REVIVE+》個人單曲〈Force〉中所釋放的磅礴能量，她始終用篤定而溫暖的步伐，牽引著 IVE 與 DIVE 走向更遼闊的下一章。"
        ],
        styleNotes: [
          {
            label: "FASHION · 時尚美學",
            title: "義式俐落剪裁與 FENDI 晨光氣場",
            detail:
              "偏愛線條修長的大衣、單肩洋裝與極簡金屬配飾，將義式摩登廓形轉化為清爽大氣的都會女神風格。"
          },
          {
            label: "VOCAL · 聲線特質",
            title: "無可替代的破曉式高音支柱",
            detail:
              "在現場樂團編制下依舊穩健的高音張力與氣息控制，是〈I AM〉與〈REBEL HEART〉現場沸點的核心。"
          },
          {
            label: "STAGE · 舞台氣場",
            title: "視線所及皆為領地的核心控場力",
            detail:
              "懂得隨場館尺度精準調節眼神與呼吸節奏，從容引領大型音樂節萬人合唱與延伸舞台互動。"
          },
          {
            label: "PERSONA · 私下反差",
            title: "綜藝全能與溫暖細心的「安狗狗」",
            detail:
              "鏡頭前是反應敏捷的綜藝靈魂，轉身回到休息室則是永遠第一個確認成員狀態與麥克風的可靠隊長。"
          }
        ],
        milestones: [
          {
            year: "2021",
            eraId: "eleven",
            title: "以隊長之名啟程 · 《ELEVEN》奇蹟開局",
            detail:
              "2021 年 12 月 1 日帶領 IVE 正式出道，出道僅七日即摘下首座一位並累計 13 冠王，確立高完成度領航姿態。"
          },
          {
            year: "2023",
            eraId: "ive-ive",
            title: "〈I AM〉飛翔高空與〈Heroine〉單獨作詞",
            detail:
              "在首張正規專輯《I've IVE》以〈I AM〉寫下 PAK 與 MMA 年度專輯大賞紀錄，並首次為〈Heroine〉擔綱單獨作詞。"
          },
          {
            year: "2024",
            eraId: "ive-switch",
            title: "芝加哥音樂節與東京巨蛋的現場王座",
            detail:
              "隨《IVE SWITCH》展開《SHOW WHAT I HAVE》高潮，於 Lollapalooza 芝加哥主舞台與東京巨蛋兩日完售寫下全開麥傳奇。"
          },
          {
            year: "2025",
            eraId: "ive-empathy",
            title: "從《IVE EMPATHY》再赴第二次世界巡演",
            detail:
              "以〈REBEL HEART〉奪下 11 冠王並遠征歐洲雙城音樂節，十月底領軍於首爾 KSPO Dome 揭開《SHOW WHAT I AM》序幕。"
          },
          {
            year: "2026",
            eraId: "revive-plus",
            title: "個人單曲〈Force〉與五週年星冕里程碑",
            detail:
              "於二專《REVIVE+》獻唱個人曲〈Force〉，並以〈BANG BANG〉奪下 MMA 年度歌曲與葛萊美提名，迎接出道五週年。"
          }
        ],
        soloSpotlight: {
          title: "Force",
          album: "REVIVE+ (2026)",
          eraId: "revive-plus",
          trackId: "bang-bang",
          moodTags: ["破曉動能", "高張力聲線", "領航宣言"],
          linerNote:
            "收錄於二專《REVIVE+》後半部 Solo 篇章的〈Force〉，將安俞真歷經五年大型巡演磨礪後的自信凝聚成純粹聲浪。節拍如晨曦推進，副歌層層疊高的旋律線不僅展現她游刃有餘的寬廣音域，也象徵一位隊長在無數掌聲與考驗之後依然無畏向前的內在原力。",
          youtubeQuery: "IVE An Yujin Force solo REVIVE+"
        },
        credits: [
          {
            song: "Heroine",
            eraId: "ive-ive",
            trackId: "i-am",
            roleBadge: "單獨作詞 · LYRICS",
            note: "首張正規專輯《I've IVE》收錄曲，安俞真首次獨立操刀全曲填詞，描繪成為自己人生主角的篤定心境。"
          },
          {
            song: "Force (An Yujin Solo)",
            eraId: "revive-plus",
            trackId: "bang-bang",
            roleBadge: "SOLO 演繹 · SOLO",
            note: "二專《REVIVE+》專屬個人曲，凝聚力量感節奏與極具辨識度的清爽高音爆發力。"
          },
          {
            song: "I AM",
            eraId: "ive-ive",
            trackId: "i-am",
            roleBadge: "高音支柱 · VOCAL",
            note: "以幾乎垂直攀升的副歌旋律定義 IVE 黃金時代，成為無數現場演出最震撼的記憶座標。"
          },
          {
            song: "REBEL HEART",
            eraId: "ive-empathy",
            trackId: "rebel-heart",
            roleBadge: "共鳴領唱 · LEAD",
            note: "在搖滾弦樂的推進中以堅定語氣揭開共鳴篇章，帶領作品勇奪音樂節目 11 冠王。"
          },
          {
            song: "ELEVEN",
            eraId: "eleven",
            trackId: "eleven",
            roleBadge: "出道領航 · DEBUT",
            note: "2021 年初冬的起點之作，以遊刃有餘的眼神轉換與穩健音色奠定全團高規格第一印象。"
          }
        ],
        featuredStages: [
          {
            stageId: "tokyo-dome-2024",
            memberMoment:
              "在東京巨蛋 95,800 名 DIVE 匯聚的純白燈海之中，安俞真於樂團版〈I AM〉與〈ROYAL〉之間展現撼動巨蛋穹頂的現場全開麥高音，成為首輪世巡最耀眼的定格。"
          },
          {
            stageId: "lolla-chicago-2024",
            memberMoment:
              "頂著芝加哥格蘭特公園盛夏陽光，她以流暢從容的英語應對與滿溢感染力的帶動，領軍完成 45 分鐘搖滾樂團編制演出，贏得北美樂評一致盛讚。"
          }
        ],
        miniveLore: {
          code: "GANGANJI",
          nameKr: "강안지",
          species: "黃金小狗 · Golden Puppy",
          personality:
            "陽光正直、充滿守護欲且隨時準備好陪成員奔跑的暖心領隊，眼神永遠閃爍著真誠的琥珀微光。",
          charmDetail:
            "微微垂落的蓬鬆金耳朵與嘴角自然揚起的微笑弧度，恰如舞台下總是朝著 DIVE 熱烈揮手的安俞真。",
          paletteNote: "Champagne Amber 香檳琥珀（#A67C3B / #F7F1E5）"
        },
        atelierNotes: [
          {
            kicker: "ARCHIVE NOTE · 01",
            text: "在《I've IVE》時期獨立完成的〈Heroine〉歌詞裡，處處可見她作為隊長對同伴與自我的溫柔勉勵，被 DIVE 譽為最貼近本色的一封音樂信。"
          },
          {
            kicker: "ARCHIVE NOTE · 02",
            text: "「安狗狗（안댕댕 / 강안지）」的暱稱源於她直率真誠的笑顏與忠實守護團隊的氣質，與舞台上極具王者風範的領航氣場形成迷人對比。"
          },
          {
            kicker: "ARCHIVE NOTE · 03",
            text: "自《ELEVEN》至《Looks Can Kill》，每逢海外音樂節或大型場館安可，安俞真總以清晰自然的即時互動帶起全場大合唱的節拍。"
          }
        ]
      },

      gaeul: {
        id: "gaeul",
        monographCode: "MONOGRAPH II",
        zodiac: "天秤座 · Libra",
        symbol: "☽ Automne · 銀杏弦月",
        fanNickname: "秋天先輩 / 仁川小松鼠",
        metaDescription:
          "ATELIER IVE 五週年人物專誌 MONOGRAPH II：金秋天（GAEUL）深度人物寫真、〈ROYAL〉與〈CRUMBS〉創作軌跡、〈Odd〉Solo 單曲、MINIVE 角色 DAL-E 與舞台典藏。",
        chord: [220.0, 261.63, 329.63, 392.0, 493.88],
        signatureQuote: {
          tc: "不必急著追趕別人的鐘擺；在屬於自己的靜謐節奏裡積蓄力量，每個季節終將準時為你綻放。",
          en: "Never rush to match another's pendulum—gather focus in your own quiet cadence, and your season arrives right on time.",
          source: "ATELIER IVE · Autumn Poetics Archive"
        },
        quotes: [
          {
            tc: "如果舞台是一部精密運轉的長篇推理小說，我希望每個轉身與頓點都能成為讓人反覆回味的伏筆。",
            en: "If the stage is a finely plotted mystery, I want every pivot and pause to linger like an unforgettable clue.",
            context: "舞台哲學 · Choreography"
          },
          {
            tc: "無論是〈ROYAL〉的初試啼聲，還是〈CRUMBS〉裡的文字碎片，都是我學會用低語表達熱愛的方式。",
            en: "From my first verses on 'ROYAL' to the quiet fragments of 'CRUMBS', writing lyrics taught me how to whisper devotion.",
            context: "詞曲探索 · Lyricism"
          },
          {
            tc: "安靜並不代表退讓，真正沉得住氣的人，往往能在關鍵的一拍精準改變整首歌的空氣。",
            en: "Stillness is never retreat—the one who holds her breath calmly can shift the entire room on a single downbeat.",
            context: "個人單曲 · Odd Era"
          }
        ],
        extendedBio: [
          "名字本身即是一季風景的金秋天，來自仁川廣域市，是 IVE 之中外柔內剛的靜謐詩篇。身為隊內最年長的大姊，她在鏡頭之外總帶著溫雅從容的書卷氣——喜歡閱讀推理小說、偏愛條理分明的筆記，也總在喧鬧的待機室裡以柔和卻穩定的語氣安撫著妹妹們的情緒。",
          "然而當音樂節拍落下，金秋天便如深秋暮藍夜色中劃破天際的銀杏葉鋒，瞬間展現出令人屏息的精準度與爆發力。作為主舞與饒舌擔當，她對身體重心、手勢角度與節奏留白的掌控近乎苛刻，無論是《LOVE DIVE》中親手參與 Rap 作詞的〈ROYAL〉，還是《After LIKE》席捲全場的「秋天先輩」記憶點，都讓她在四拍之間寫下不可取代的存在感。",
          "五年間的累積，在 2026 年迎來最沉著而絢爛的豐收。二專《REVIVE+》個人單曲〈Odd〉以冷冽迷人的律動勾勒她獨有的午夜美學；十月第五張迷你專輯《Looks Can Kill》中，她更與 Liz 一同參與〈CRUMBS〉填詞，將那些平日珍藏於筆記本裡的思緒織進旋律，證明了靜水深流的藝術家終會在時間裡綻放無可替代的稜角。"
        ],
        styleNotes: [
          {
            label: "FASHION · 時尚美學",
            title: "首爾時裝週的暮藍極簡與學院廓形",
            detail:
              "擅長駕馭深海藍、燕麥灰與修身短版剪裁西裝，將優雅大姊氣質揉合冷靜克制的都會編輯感。"
          },
          {
            label: "DANCE · 舞蹈美學",
            title: "毫秒不差的刀群舞幾何軸心",
            detail:
              "以極強的核心穩定度著稱，能在繁複走位中維持如剪影般俐落的線條，為 IVE 群舞定調精度基準。"
          },
          {
            label: "LYRICS · 文字創作",
            title: "從〈ROYAL〉Rap 到〈CRUMBS〉的細膩伏筆",
            detail:
              "平日沉浸於推理小說的閱讀習慣，讓她的歌詞語句總帶有畫面感與耐人尋味的冷靜張力。"
          },
          {
            label: "PERSONA · 私下反差",
            title: "柔和包容、被稱作「秋天先輩」的溫柔大姊",
            detail:
              "既能因一句俐落舞台表現讓全場尖叫「先輩」，私下卻是會悄悄替妹妹整理衣領的細心傾聽者。"
          }
        ],
        milestones: [
          {
            year: "2021",
            eraId: "eleven",
            title: "仁川少女初冬登場 · 主舞與可靠大姊定位確立",
            detail:
              "以《ELEVEN》隨 IVE 出道，在異國感節奏與流暢走位之間展現紮實基本功與令人過目難忘的冷豔氣韻。"
          },
          {
            year: "2022",
            eraId: "love-dive",
            title: "〈ROYAL〉Rap 作詞與「秋天先輩」現象級誕生",
            detail:
              "在《LOVE DIVE》收錄曲〈ROYAL〉與 Rei 共同參與 Rap 填詞，並於《After LIKE》以俐落段落掀起全網先輩熱潮。"
          },
          {
            year: "2024",
            eraId: "ive-switch",
            title: "東方神話群舞淬鍊與首次世巡萬人舞台",
            detail:
              "於《IVE SWITCH》〈HEYA〉與〈Accendio〉展現高難度群舞張力，並完成芝加哥 Lollapalooza 與東京巨蛋殿堂演出。"
          },
          {
            year: "2025",
            eraId: "ive-secret",
            title: "《IVE SECRET》午夜氣場與首爾二巡啟航",
            detail:
              "在〈XOXZ〉與〈TKO〉釋放成熟魅惑的低頻舞感，於 KSPO Dome 三日連演《SHOW WHAT I AM》展現全方位舞台進化。"
          },
          {
            year: "2026",
            eraId: "looks-can-kill",
            title: "二專個人曲〈Odd〉與〈CRUMBS〉詞作雙開花",
            detail:
              "二月在《REVIVE+》推出極具個人辨識度的 Solo 曲〈Odd〉，十月於五輯《Looks Can Kill》參與〈CRUMBS〉作詞。"
          }
        ],
        soloSpotlight: {
          title: "Odd",
          album: "REVIVE+ (2026)",
          eraId: "revive-plus",
          trackId: "blackhole",
          moodTags: ["午夜律動", "冷冽優雅", "節奏美學"],
          linerNote:
            "〈Odd〉彷彿一場發生在午夜美術館的獨舞。低音貝斯與切分節拍精準貼合金秋天修長而冷靜的嗓音質感，不靠過度裝飾，僅憑氣音與律動停頓便營造出高級且帶點神祕的聽覺張力，是「安靜卻最具掌控力」的秋天哲學最佳寫照。",
          youtubeQuery: "IVE Gaeul Odd solo REVIVE+"
        },
        credits: [
          {
            song: "ROYAL",
            eraId: "love-dive",
            trackId: "love-dive",
            roleBadge: "RAP 作詞 · LYRICS",
            note: "二單《LOVE DIVE》經典收錄曲，金秋天與 Rei 共同參與 Rap 作詞，為華麗節拍寫入從容貴氣的韻腳。"
          },
          {
            song: "CRUMBS",
            eraId: "looks-can-kill",
            trackId: "looks-can-kill",
            roleBadge: "共同作詞 · LYRICS",
            note: "五輯《Looks Can Kill》深情篇章，金秋天與 Liz 攜手參與詞作，細膩拾起記憶裡微光般的線索。"
          },
          {
            song: "Odd (Gaeul Solo)",
            eraId: "revive-plus",
            trackId: "blackhole",
            roleBadge: "SOLO 演繹 · SOLO",
            note: "《REVIVE+》個人獨唱代表作，以極簡而銳利的節拍空間展現主舞兼饒舌的雙重藝術魅力。"
          },
          {
            song: "After LIKE",
            eraId: "after-like",
            trackId: "after-like",
            roleBadge: "經典段落 · SIGNATURE",
            note: "華麗弦樂與煙火間一句俐落節奏段落，讓「秋天先輩」成為跨越年度的經典舞台符號。"
          },
          {
            song: "BLACKHOLE",
            eraId: "revive-plus",
            trackId: "blackhole",
            roleBadge: "編舞核心 · DANCE",
            note: "在二專雙主打磅礴結構中撐起深邃沉靜的肢體軸線，將力量收斂於精微角度之中。"
          }
        ],
        featuredStages: [
          {
            stageId: "kspo-show-what-i-am-2025",
            memberMoment:
              "在首爾奧林匹克體操競技場《SHOW WHAT I AM》三日啟航演出中，金秋天於〈XOXZ〉與〈TKO〉之間切換自如，將立體延伸舞台化為精準如鐘錶齒輪般的舞蹈伸展台。"
          },
          {
            stageId: "revive-solo-showcase-2026",
            memberMoment:
              "2026 年 2 月《REVIVE+》首爾紀念 Showcase 上，她首次公開獻唱〈Odd〉，在極簡聚光燈下以游刃有餘的呼吸與俐落身段定格全場視線。"
          }
        ],
        miniveLore: {
          code: "DAL-E",
          nameKr: "달이",
          species: "靈巧松鼠 · Nimble Squirrel",
          personality:
            "心思細膩、對細節有著驚人觀察力的小偵探，喜歡把秋天的銀杏葉與心事整齊收進小口袋。",
          charmDetail:
            "圓潤靈動的眼眸與靈巧小爪，正如金秋天在舞台上敏捷捕捉每一拍重音時的專注模樣。",
          paletteNote: "Midnight Autumn 暮藍秋墨（#2F3E56 / #EFECE6）"
        },
        atelierNotes: [
          {
            kicker: "ARCHIVE NOTE · 01",
            text: "金秋天偏愛閱讀日本與歐美推理小說，那份抽絲剝繭的邏輯思考，也潛移默化體現在她編排動作細節與撰寫歌詞時的結構感。"
          },
          {
            kicker: "ARCHIVE NOTE · 02",
            text: "「秋天先輩」的稱號雖始於〈After LIKE〉時期一幕帥氣定格，但真正讓 DIVE 長久心動的，是她對舞台紀律與待人溫柔始終如一的反差。"
          },
          {
            kicker: "ARCHIVE NOTE · 03",
            text: "從 2022 年〈ROYAL〉到 2026 年〈CRUMBS〉，她的文字風格從俐落果斷逐步延伸至留白詩意，印證了五年間心境的開闊。"
          }
        ]
      },

      rei: {
        id: "rei",
        monographCode: "MONOGRAPH III",
        zodiac: "水瓶座 · Aquarius",
        symbol: "❀ Papillon · 粉彩蝶夢",
        fanNickname: "豆順伊 콩순이 / 蝴蝶少女怜",
        metaDescription:
          "ATELIER IVE 五週年人物專誌 MONOGRAPH III：直井怜（REI）深度人物寫真、〈ROYAL〉與〈Looks Can Kill〉作詞、〈In Your Heart〉Solo 單曲與 MINIVE 角色 NAORI 典藏。",
        chord: [349.23, 440.0, 523.25, 659.25, 783.99],
        signatureQuote: {
          tc: "在平凡的午後貼上一張底片貼紙，替世界調淡一點飽和度——溫柔與可愛，本身就是最有個性的力量。",
          en: "Place a pastel film sticker over an ordinary afternoon—tenderness and whimsy hold an unmistakable power of their own.",
          source: "ATELIER IVE · Pastel Sketchbook"
        },
        quotes: [
          {
            tc: "從名古屋來到首爾，我把兩種語言的溫度都折進歌詞裡，希望能輕輕落進你心裡。",
            en: "From Nagoya to Seoul, I fold the warmth of two languages into my verses so they land softly in your heart.",
            context: "雙語創作 · Bilingual Craft"
          },
          {
            tc: "為〈Looks Can Kill〉寫詞的時候，我想像著一位少女不再躲避鏡頭，而是微笑著回望整個世界。",
            en: "While writing for 'Looks Can Kill', I pictured a heroine meeting every lens with an unbothered, luminous smile.",
            context: "五輯主打 · Looks Can Kill"
          },
          {
            tc: "如果心裡偶爾下起小雨，請把〈In Your Heart〉當成一張寄給自己的粉彩明信片吧。",
            en: "Whenever a quiet drizzle visits your day, keep 'In Your Heart' as a pastel postcard addressed gently to yourself.",
            context: "二專獨唱 · REVIVE+ Era"
          }
        ],
        extendedBio: [
          "來自日本愛知縣名古屋市的直井怜（Rei），是 IVE 審美宇宙裡最迷人的一筆粉彩濾鏡。作為團內唯一的日本籍成員，她以驚人的語言天賦將韓語韻律與日式細膩感融合得天衣無縫，為作品注入獨特的語氣彈性——時而像棉花糖般軟糯可愛，轉瞬又能化作帶著慵懶潮酷感的時尚饒舌主音。",
          "在螢幕內外，Rei 同樣是一位天生的視覺策展人。熱愛手繪插畫、復古底片攝影與蝴蝶意象的她，總能在不經意間引領世代潮流；從個人創意構圖的「Rei 式自拍」到參與〈ROYAL〉的饒舌作詞，她證明了少女的可愛從不單薄，而是建立在豐沛感受力與鮮明自我風格之上的獨立美學。",
          "步入 2026 年，這位曾在初登場時帶著青澀卻堅定眼神的名古屋少女，已綻放出令人驚嘆的創作羽翼。二專《REVIVE+》個人單曲〈In Your Heart〉如一封寫給 DIVE 的溫柔手寫信；十月五輯《Looks Can Kill》中她更親自參與同名主打詞作，並現身 Valentino 活動綻放青瓷淺霧般的空靈魅力，化作翩然停駐於世界舞台上的優雅蝴蝶。"
        ],
        styleNotes: [
          {
            label: "FASHION · 時尚美學",
            title: "Valentino 空靈浪漫與復古底片少女感",
            detail:
              "擅長將蕾絲領片、蝴蝶結髮飾、貝蕾帽與高級訂製服混搭出帶點古靈精怪的巴黎東京折衷主義。"
          },
          {
            label: "RAP & VOCAL · 聲線特質",
            title: "軟萌與潮流感並存的日韓雙語流動感",
            detail:
              "擁有辨識度極高的微沙啞奶音與彈性咬字，能在同一段歌詞裡精準切換甜美低語與慵懶酷颯。"
          },
          {
            label: "CREATIVE · 視覺品味",
            title: "手繪插畫、貼紙美學與自成一派的構圖",
            detail:
              "總習慣隨身攜帶底片相機與繪本，將日常微小快樂轉化為專屬「Rei 宇宙」的視覺語言。"
          },
          {
            label: "PERSONA · 私下反差",
            title: "被成員寵愛的「豆順伊」與真摯暖心的傾聽者",
            detail:
              "偶爾流露天然呆萌的逗趣反應，卻總記得每個紀念日並親手繪製卡片送給成員與 DIVE。"
          }
        ],
        milestones: [
          {
            year: "2021",
            eraId: "eleven",
            title: "跨海圓夢 · 以《ELEVEN》獨特嗓音驚豔亮相",
            detail:
              "從名古屋赴韓追夢後於 2021 年 12 月隨 IVE 出道，以極具記憶點的饒舌聲線與軟萌外貌迅速擄獲全球目光。"
          },
          {
            year: "2022",
            eraId: "love-dive",
            title: "〈ROYAL〉參與 Rap 作詞與「粉彩蝶夢」美學成型",
            detail:
              "在《LOVE DIVE》收錄曲〈ROYAL〉寫下朗朗上口的饒舌段落，同年隨《After LIKE》攀上百萬銷量與 14 冠高峰。"
          },
          {
            year: "2024",
            eraId: "ive-switch",
            title: "東京巨蛋故鄉凱旋與東方奇幻美學詮釋",
            detail:
              "於《IVE SWITCH》〈HEYA〉與〈Accendio〉展現靈動變化，九月更隨隊站上夢寐以求的東京巨蛋迎接兩日 95,800 名觀眾。"
          },
          {
            year: "2025",
            eraId: "ive-secret",
            title: "歐洲音樂節盛夏巡禮與《IVE SECRET》暗號魅力",
            detail:
              "橫跨巴黎與柏林 Lollapalooza 舞台，並於《IVE SECRET》〈XOXZ〉中演繹結合甜美與神秘感的午夜沙龍詞曲氛圍。"
          },
          {
            year: "2026",
            eraId: "looks-can-kill",
            title: "〈In Your Heart〉獨唱與五輯主打〈Looks Can Kill〉作詞",
            detail:
              "二月在《REVIVE+》發表溫柔個人曲〈In Your Heart〉，十月更參與五輯主打〈Looks Can Kill〉歌詞創作並寫下 Billboard 200 進榜里程碑。"
          }
        ],
        soloSpotlight: {
          title: "In Your Heart",
          album: "REVIVE+ (2026)",
          eraId: "revive-plus",
          trackId: "either-way",
          moodTags: ["手寫明信片", "粉彩夢境", "雙語溫度"],
          linerNote:
            "〈In Your Heart〉是直井怜在二專《REVIVE+》裡遞出的一張溫柔便箋。清透的電鋼琴與細碎節拍彷彿午後陽光灑在畫桌邊緣，她以近乎耳語的真誠唱腔訴說著「無論相隔多遠，我都在你心底留了一個位置」，將五年來跨海前行的思念化作最輕盈的擁抱。",
          youtubeQuery: "IVE Rei In Your Heart solo REVIVE+"
        },
        credits: [
          {
            song: "Looks Can Kill",
            eraId: "looks-can-kill",
            trackId: "looks-can-kill",
            roleBadge: "主打作詞 · LYRICS",
            note: "第五張迷你專輯同名主打曲，Rei 親自參與詞作，為「Girl Hero」概念注入鋭利而不失優雅的視角。"
          },
          {
            song: "ROYAL",
            eraId: "love-dive",
            trackId: "love-dive",
            roleBadge: "RAP 作詞 · LYRICS",
            note: "出道僅四個月便與金秋天共同參與〈ROYAL〉Rap 作詞，展現跨越語言限制的靈敏語感。"
          },
          {
            song: "In Your Heart (Rei Solo)",
            eraId: "revive-plus",
            trackId: "either-way",
            roleBadge: "SOLO 演繹 · SOLO",
            note: "《REVIVE+》個人單曲，以粉彩般柔和的氛圍承載寫給 DIVE 的真摯情書。"
          },
          {
            song: "HEYA (해야)",
            eraId: "ive-switch",
            trackId: "heya",
            roleBadge: "饒舌流動 · RAP",
            note: "將鮮明彈跳的節拍感揉入東方神話意象之中，成為全曲最具立體層次的記憶點之一。"
          },
          {
            song: "XOXZ",
            eraId: "ive-secret",
            trackId: "xoxz",
            roleBadge: "暗號美學 · AESTHETIC",
            note: "在「Evil Cupid」的午夜沙龍主題下，以俏皮又神祕的咬字勾勒獨特氛圍感。"
          }
        ],
        featuredStages: [
          {
            stageId: "fifth-anniversary-2026",
            memberMoment:
              "在 2026 年 12 月 1 日五週年冬季沙龍紀念夜上，Rei 唱起由自己參與作詞的〈Looks Can Kill〉時眼神清亮篤定，替五年來的成長寫下最動人的註腳。"
          },
          {
            stageId: "lolla-europe-2025",
            memberMoment:
              "於 2025 年盛夏的巴黎與柏林 Lollapalooza 音樂節舞台，她在微風與暮色中帶領歐洲樂迷擺動雙手，復古精靈般的造型與穩健饒舌圈粉無數。"
          }
        ],
        miniveLore: {
          code: "NAORI",
          nameKr: "나오리",
          species: "軟萌小雞 · Fluffy Chick",
          personality:
            "頭頂戴著小小蝴蝶結、口袋裡永遠塞滿彩筆與貼紙的軟萌夢想家，喜歡把每件微小的幸福畫成日記。",
          charmDetail:
            "圓滾滾的淡黃輪廓與一雙略帶慵懶無辜的大眼睛，完美復刻 Rei 最具標誌性的「豆順伊」療癒神態。",
          paletteNote: "Celadon Mist 青瓷淺霧（#4E6B58 / #EEF3EE）"
        },
        atelierNotes: [
          {
            kicker: "ARCHIVE NOTE · 01",
            text: "Rei 擅長以「留白與邊框」構成的自拍美學與手帳風格，長年被全球年輕世代視為「千禧復古粉彩」的代表範本。"
          },
          {
            kicker: "ARCHIVE NOTE · 02",
            text: "從 2022 年《LOVE DIVE》〈ROYAL〉到 2026 年《Looks Can Kill》主打詞作，她證明了外籍成員同樣能精準駕馭韓語詩意。"
          },
          {
            kicker: "ARCHIVE NOTE · 03",
            text: "蝴蝶符號（Le Papillon）在她的造型與插畫中反覆出現，象徵她跨越海洋、從輕柔蛹期蛻變為自由展翅的五年旅程。"
          }
        ]
      },

      wonyoung: {
        id: "wonyoung",
        monographCode: "MONOGRAPH IV",
        zodiac: "處女座 · Virgo",
        symbol: "❦ Perle · 絲絨櫻桃",
        fanNickname: "Lucky Vicky / 櫻桃公主",
        metaDescription:
          "ATELIER IVE 五週年人物專誌 MONOGRAPH IV：張員瑛（JANG WONYOUNG）深度人物寫真、〈Mine〉〈OTT〉〈Blue Heart〉〈ATTITUDE〉〈BANG BANG〉全詞作與〈8〉Solo 典藏。",
        chord: [311.13, 392.0, 466.16, 587.33, 698.46],
        signatureQuote: {
          tc: "真正的優雅，是在任何意外轉彎的時刻依然相信宇宙正為你安排最美的風景——一切都會是最好的 Lucky Vicky。",
          en: "True elegance means trusting that every unexpected detour is arranging a lovelier view—everything happens in Lucky Vicky grace.",
          source: "ATELIER IVE · Lucky Vicky Chronicle"
        },
        quotes: [
          {
            tc: "比起迎合他人的眼光，我更想透過文字告訴大家：先把溫柔與肯定留給鏡子裡的自己。",
            en: "Rather than chasing outside approval, my lyrics begin with giving tenderness and certainty to the reflection in your mirror.",
            context: "詞作理念 · Lyric Philosophy"
          },
          {
            tc: "如果麵包只剩剛出爐的溫熱那一半，那剛好證明我是全世界最幸運的人。",
            en: "If the bakery only has warm, freshly baked bread left right when I walk in, clearly the universe is looking out for me.",
            context: "員瑛式思考 · Lucky Vicky"
          },
          {
            tc: "把這首歌的名字取作〈8〉，是希望這份像無限符號般綿延的光芒，永遠陪伴在 DIVE 身邊。",
            en: "I titled my solo '8' so that this light—echoing an endless infinity loop—stays effortlessly beside DIVE.",
            context: "二專獨唱 · REVIVE+ Era"
          }
        ],
        extendedBio: [
          "出生於首爾特別市的張員瑛，幾乎是以一己之力改寫了當代 K-pop 「天生偶像」的審美座標。從《ELEVEN》初綻的珍珠光澤，到《LOVE DIVE》那句令整個世代屏息的呢喃「숨 참고 Love Dive」，她不僅站在舞台中央，更在無數聚光燈與放大鏡下修煉出令世界折服的從容定力——優雅從來不是負擔，而是她與生俱來的呼吸韻律。",
          "在光芒萬丈的視覺焦點背後，張員瑛其實是 IVE 最勤奮而高產的文字創作者之一。自 2023 年首張正規專輯《I've IVE》起，她便獨立為〈Mine〉以及獻給 DIVE 的溫柔星頌〈Shine With Me〉填詞；隨後接連單獨操刀《I'VE MINE》〈OTT〉與《IVE SWITCH》〈Blue Heart〉，更在 2025 年《IVE EMPATHY》主打〈ATTITUDE〉與 2026 年締造第六次 PAK 的〈BANG BANG〉中參與歌詞創作，將內化已久的正面信念化為全球傳唱的時代金句。",
          "風靡全球的「Lucky Vicky（員瑛式思考）」哲學，看似輕盈俏皮，實則源自她對生活極度自律且溫柔的掌控。無論是配戴 BVLGARI 珠寶出席巴黎盛會、於二專《REVIVE+》獻唱象徵無限符號的個人曲〈8〉，抑或是五週年冬夜裡再次向台下遞出微笑，張員瑛始終用行動證明：最耀眼的光芒，永遠來自對自我毫無保留的珍愛。"
        ],
        styleNotes: [
          {
            label: "FASHION · 時尚美學",
            title: "BVLGARI 絲絨櫻桃與巴黎高訂珍珠輪廓",
            detail:
              "將天鵝絨蝴蝶結、微光珍珠與修身緞面禮服詮釋得如古典油畫般精緻，卻又不失少女靈動鮮甜。"
          },
          {
            label: "LYRICS · 詞作版圖",
            title: "橫跨六首代表作的細膩寫作者",
            detail:
              "從〈Mine〉〈Shine With Me〉〈OTT〉〈Blue Heart〉到雙主打〈ATTITUDE〉與〈BANG BANG〉，筆觸兼具少女心事與哲思亮度。"
          },
          {
            label: "MINDSET · 時代哲學",
            title: "席捲全球的「Lucky Vicky」樂觀思維",
            detail:
              "把微小遺憾轉化成正向驚喜的心智彈性，讓「員瑛式思考」成為跨越文化圈的療癒日常語言。"
          },
          {
            label: "STAGE · 中心氣場",
            title: "將每個手勢定格為雜誌封面的舞台張力",
            detail:
              "精確到指尖與髮絲的鏡頭感，在萬人演唱會與頒獎典禮交響編制裡散發渾然天成的中心魅力。"
          }
        ],
        milestones: [
          {
            year: "2022",
            eraId: "love-dive",
            title: "邱比特的鏡面宣言 · 橫掃年度歌曲大賞",
            detail:
              "以《LOVE DIVE》「숨 참고 Love Dive」引爆全球自愛美學熱潮，囊括 MAMA、MMA、GDA、AAA 年度歌曲大賞全制霸。"
          },
          {
            year: "2023",
            eraId: "ive-ive",
            title: "首張正規專開啟創作之路 · 〈Mine〉〈Shine With Me〉〈OTT〉",
            detail:
              "同年在《I've IVE》與《I'VE MINE》接連完成〈Mine〉、〈Shine With Me〉及〈OTT〉單獨作詞，將對 DIVE 的情意化為文字。"
          },
          {
            year: "2024",
            eraId: "ive-switch",
            title: "〈Blue Heart〉單獨填詞與東京巨蛋的櫻桃光海",
            detail:
              "於《IVE SWITCH》獨立寫下經典收錄曲〈Blue Heart〉，並於 Lollapalooza 芝加哥與東京巨蛋舞台綻放極致舞台表現。"
          },
          {
            year: "2025",
            eraId: "ive-empathy",
            title: "〈ATTITUDE〉將「Lucky Vicky」寫進主打歌",
            detail:
              "參與《IVE EMPATHY》雙主打〈ATTITUDE〉歌詞創作，把正面哲學譜成暢快旋律，隨隊登上巴黎與柏林 Lollapalooza。"
          },
          {
            year: "2026",
            eraId: "revive-plus",
            title: "〈BANG BANG〉締造第六次 PAK 與個人曲〈8〉",
            detail:
              "參與作詞的《REVIVE+》主打〈BANG BANG〉勇奪 PAK、MMA 年度歌曲與葛萊美提名，同時推出專屬 Solo 曲〈8〉。"
          }
        ],
        soloSpotlight: {
          title: "8",
          album: "REVIVE+ (2026)",
          eraId: "revive-plus",
          trackId: "attitude",
          moodTags: ["無限循環", "絲絨浪漫", "自信微光"],
          linerNote:
            "以橫臥即為無限符號「∞」的數字〈8〉命名，這首收錄於二專《REVIVE+》的個人作品彷彿一串在晨光裡折射出微光的絲絨珍珠。輕盈復古的節奏襯托著張員瑛甜潤而富於戲劇張力的聲線，把「自信自愛」寫成一場永不散場的浪漫舞會。",
          youtubeQuery: "IVE Jang Wonyoung 8 solo REVIVE+"
        },
        credits: [
          {
            song: "Shine With Me & Mine",
            eraId: "ive-ive",
            trackId: "i-am",
            roleBadge: "單獨作詞 · LYRICS",
            note: "於首張正規專輯《I've IVE》同時為〈Mine〉與獻給 DIVE 的〈Shine With Me〉獨立填詞，開展高產文字旅程。"
          },
          {
            song: "OTT",
            eraId: "ive-mine",
            trackId: "either-way",
            roleBadge: "單獨作詞 · LYRICS",
            note: "《I'VE MINE》人氣收錄曲，張員瑛單獨作詞，以輕快俏皮筆調描摹少女藏不住的心動瞬間。"
          },
          {
            song: "Blue Heart",
            eraId: "ive-switch",
            trackId: "heya",
            roleBadge: "單獨作詞 · LYRICS",
            note: "《IVE SWITCH》公認經典收錄曲，再次獨立操刀填詞，書寫不被外在喧囂動搖的純粹藍色心臟。"
          },
          {
            song: "ATTITUDE",
            eraId: "ive-empathy",
            trackId: "attitude",
            roleBadge: "主打作詞 · LYRICS",
            note: "將風靡全球的「Lucky Vicky」心態融入三輯雙主打歌詞，為聽眾注入明朗無敵的正面能量。"
          },
          {
            song: "BANG BANG & 8",
            eraId: "revive-plus",
            trackId: "bang-bang",
            roleBadge: "主打作詞 · SOLO",
            note: "參與《REVIVE+》主打〈BANG BANG〉作詞締造第六次 PAK 與 MMA 年度歌曲，並以〈8〉完成個人獨唱代表。"
          }
        ],
        featuredStages: [
          {
            stageId: "mma-daesang-trilogy",
            memberMoment:
              "在 MMA 與 MAMA 頒獎典禮高訂敘事舞台上，張員瑛從〈LOVE DIVE〉鏡面神話到〈BANG BANG〉王者巡禮，以宛如電影畫格的姿態定義每個大賞時刻。"
          },
          {
            stageId: "lolla-europe-2025",
            memberMoment:
              "2025 年盛夏的巴黎與柏林 Lollapalooza 主舞台上，她領銜唱響由自己參與作詞的〈ATTITUDE〉，在歐洲夕陽下與數萬名樂迷共舞出最明媚的夏日篇章。"
          }
        ],
        miniveLore: {
          code: "CHERRY",
          nameKr: "체리",
          species: "櫻桃小兔 · Cherry Bunny",
          personality:
            "永遠帶著晶亮眼神與絲絨櫻桃般甜美自信的優雅小兔，深信每個平凡清晨都能變成 Lucky Day。",
          charmDetail:
            "長長的粉色兔耳與宛如珠寶般點綴其中的櫻桃紅腮紅，一眼就能辨識出張員瑛獨一無二的公主氣韻。",
          paletteNote: "Velvet Cherry 絲絨櫻桃紅（#8F3242 / #F8EFEF）"
        },
        atelierNotes: [
          {
            kicker: "ARCHIVE NOTE · 01",
            text: "從 2023 年〈Mine〉〈Shine With Me〉〈OTT〉、2024 年〈Blue Heart〉，到 2025 年〈ATTITUDE〉與 2026 年〈BANG BANG〉，張員瑛已累積橫跨六首代表曲的詞作實績。"
          },
          {
            kicker: "ARCHIVE NOTE · 02",
            text: "「Lucky Vicky」由她的英文名字 Vicky 與樂觀思維結合而成，在 2024–2026 年間成為跨世代推崇的生活哲學。"
          },
          {
            kicker: "ARCHIVE NOTE · 03",
            text: "每次巡演尾聲唱起親筆寫給粉絲的〈Shine With Me〉時，她總習慣望向看台最遠處的應援星海，溫柔微笑著鞠躬致意。"
          }
        ]
      },

      liz: {
        id: "liz",
        monographCode: "MONOGRAPH V",
        zodiac: "天蠍座 · Scorpio",
        symbol: "♪ Mélodie · 濟州月光",
        fanNickname: "起司貓 / 濟州蜜嗓",
        metaDescription:
          "ATELIER IVE 五週年人物專誌 MONOGRAPH V：金志垣（LIZ）深度人物寫真、〈Either Way〉靈魂橋段、〈CRUMBS〉詞作、〈Unreal〉Solo 單曲與 MINIVE 角色 CHEEZ 典藏。",
        chord: [261.63, 329.63, 392.0, 493.88, 587.33],
        signatureQuote: {
          tc: "溫柔從來不是妥協，而是看遍世界的遼闊之後，依然選擇用最清澈真誠的聲音為你歌唱。",
          en: "Softness is never surrender; it is choosing to sing with crystal sincerity even after seeing how vast the world is.",
          source: "ATELIER IVE · Jeju Moonlight Notes"
        },
        quotes: [
          {
            tc: "從濟州島的海風走到首爾的舞台，只要手裡握著麥克風，心底就有一片不會熄滅的月光。",
            en: "From the sea breeze of Jeju to stages in Seoul, holding a microphone keeps a quiet moonlight glowing inside me.",
            context: "初心告白 · Origins"
          },
          {
            tc: "唱〈Either Way〉那一段橋段時，我總想著或許有人正透過耳機尋找一點安慰，所以每個氣音都必須誠實。",
            en: "When singing that bridge in 'Either Way', I think of someone seeking quiet comfort through earphones—every breath has to be true.",
            context: "主唱心境 · Vocal Craft"
          },
          {
            tc: "〈Unreal〉和參與填詞的〈CRUMBS〉，是我把這五年來最真實的心跳都封存起來的音樂禮物。",
            en: "'Unreal' and the lyrics I co-wrote for 'CRUMBS' are musical keepsakes sealing every honest heartbeat of these five years.",
            context: "五週年成長 · 2026 Chapter"
          }
        ],
        extendedBio: [
          "出生於韓國濟州特別自治道的金志垣（Liz），彷彿把海島上最純淨的日光與晚風都藏進了嗓音裡。2021 年《ELEVEN》最初幾小節一響起，那如琉璃般清透卻又泛著琥珀微暖的聲線便立刻抓住全世界的耳朵——無須過度炫技，僅僅是一個乾淨的起音，就足以讓旋律擁有了呼吸與靈魂。",
          "在團體作品的脈絡中，Liz 是無數高光橋段的靈魂所在。2023 年《I'VE MINE》先發主打〈Either Way〉裡，她以細膩到近乎透明的真假音轉換與深沉情感，撫慰了無數在夜裡感到孤單的聽眾；而在《I AM》與《REBEL HEART》的交響式高潮中，她與安俞真交錯推進的和聲，更構築出 IVE 獨有的華麗聽覺殿堂。",
          "到了五週年綻放的 2026 年，這位總在私下像「起司貓」般容易害羞卻笑點極低的濟州少女，以更加豐沛的藝術姿態登場：二專《REVIVE+》個人單曲〈Unreal〉將她宛如天籟的抒情與張力推向如夢似幻的高峰；十月五輯《Looks Can Kill》更與金秋天聯手為〈CRUMBS〉填詞，從被旋律守護的歌者，蛻變為用自己文字與歌聲擁抱 DIVE 的全能主唱。"
        ],
        styleNotes: [
          {
            label: "VOCAL · 天籟主唱",
            title: "濟州琥珀蜜般的清澈共鳴音色",
            detail:
              "兼具空氣感與厚實核心的罕見抒情女聲，特別擅長在柔和鋼琴伴奏與爆裂弦樂間自然滑行。"
          },
          {
            label: "PIANO & MUSIC · 感性樂器",
            title: "琴鍵觸感與〈Either Way〉的情感厚度",
            detail:
              "自幼學習鋼琴培養出的精準音感與呼吸節奏，使她在現場演出與抒情橋段裡擁有近乎完美的音準。"
          },
          {
            label: "LYRICS · 初試啼聲",
            title: "參與五輯〈CRUMBS〉詞作的溫柔筆觸",
            detail:
              "2026 年首度在《Looks Can Kill》參與〈CRUMBS〉作詞，將細膩敏銳的情感觀察具象化於字句之間。"
          },
          {
            label: "PERSONA · 私下反差",
            title: "愛笑又害羞、一開口便融化人心的起司貓",
            detail:
              "站在美妝品牌鏡頭前如洋娃娃般高貴典雅，回到成員身邊卻常因為小事開懷笑倒，充滿治癒魔力。"
          }
        ],
        milestones: [
          {
            year: "2021",
            eraId: "eleven",
            title: "〈ELEVEN〉驚豔開場 · 全網尋覓的濟州少女音色",
            detail:
              "2021 年 12 月隨《ELEVEN》出道即憑清澈高辨識度的開篇演唱席捲話題，迅速成為新世代主唱代表之一。"
          },
          {
            year: "2023",
            eraId: "ive-mine",
            title: "〈Either Way〉靈魂橋段與《I've IVE》和聲高峰",
            detail:
              "繼《I've IVE》勇奪年度專輯後，於《I'VE MINE》〈Either Way〉貢獻全曲最催淚橋段，展現極致情感渲染力。"
          },
          {
            year: "2024",
            eraId: "ive-mine",
            title: "台北雙夜大合唱與東京巨蛋的純淨歌聲",
            detail:
              "三月於台北站聽見全場萬人齊聲合唱〈Either Way〉與〈Shine With Me〉，九月在東京巨蛋與樂團共奏綻放主唱光芒。"
          },
          {
            year: "2025",
            eraId: "ive-empathy",
            title: "〈REBEL HEART〉共鳴之聲與歐洲雙城音樂節",
            detail:
              "在《IVE EMPATHY》〈REBEL HEART〉以飽滿穿透力的嗓音引領 11 冠榮耀，並隨隊在巴黎與柏林主舞台展現全開麥實力。"
          },
          {
            year: "2026",
            eraId: "revive-plus",
            title: "個人神曲〈Unreal〉與〈CRUMBS〉參與詞作",
            detail:
              "二月在《REVIVE+》推出夢幻主唱曲〈Unreal〉，十月於五輯《Looks Can Kill》攜手金秋天參與〈CRUMBS〉填詞。"
          }
        ],
        soloSpotlight: {
          title: "Unreal",
          album: "REVIVE+ (2026)",
          eraId: "revive-plus",
          trackId: "rebel-heart",
          moodTags: ["琉璃高音", "濟州月光", "如夢似幻"],
          linerNote:
            "〈Unreal〉是獻給所有曾被 Liz 歌聲治癒過的聽眾的一場月光夢境。前奏由宛若琴鍵落水的清脆和聲鋪陳，隨副歌層層展開如海浪般壯闊的情感弧線；她用近乎毫無雜質的高音與細膩尾音證明，最動人的音樂魔力，往往來自最純粹的赤子熱愛。",
          youtubeQuery: "IVE Liz Unreal solo REVIVE+"
        },
        credits: [
          {
            song: "CRUMBS",
            eraId: "looks-can-kill",
            trackId: "looks-can-kill",
            roleBadge: "共同作詞 · LYRICS",
            note: "五輯《Looks Can Kill》抒情代表作，Liz 與金秋天共同參與作詞，將深藏心底的細碎情感寫成溫柔餘韻。"
          },
          {
            song: "Unreal (Liz Solo)",
            eraId: "revive-plus",
            trackId: "rebel-heart",
            roleBadge: "SOLO 演繹 · SOLO",
            note: "二專《REVIVE+》專屬個人單曲，以夢幻般的編曲托起她最引以為傲的清亮抒情高音。"
          },
          {
            song: "Either Way",
            eraId: "ive-mine",
            trackId: "either-way",
            roleBadge: "靈魂橋段 · VOCAL",
            note: "以真摯到令人屏息的嗓音唱出被理解與接納的寬慰，成為 DIVE 最常單曲循環的深夜避風港。"
          },
          {
            song: "ELEVEN",
            eraId: "eleven",
            trackId: "eleven",
            roleBadge: "驚豔開場 · DEBUT",
            note: "2021 年寫下出道傳奇的序幕聲線，短短幾句便為整首歌定下高級神祕的聽覺基調。"
          },
          {
            song: "REBEL HEART",
            eraId: "ive-empathy",
            trackId: "rebel-heart",
            roleBadge: "主唱支柱 · VOCAL",
            note: "以高亢而溫暖的真音推開副歌大門，撐起 2025 年席捲全韓樂壇的共鳴浪潮。"
          }
        ],
        featuredStages: [
          {
            stageId: "taipei-arena-2024",
            memberMoment:
              "2024 年三月台北場安可與〈Either Way〉舞台上，當全場 18,000 名 DIVE 整齊跟唱起她的動人橋段時，Liz 眼底閃動著的溫柔微光成為林口兩夜最美記憶。"
          },
          {
            stageId: "revive-solo-showcase-2026",
            memberMoment:
              "在 2026 年 2 月《REVIVE+》發行紀念 Showcase 初舞台上，Liz 站立於光柱之中現場獻唱〈Unreal〉，清澈無瑕的高音讓全場媒體與 DIVE 屏息鼓掌。"
          }
        ],
        miniveLore: {
          code: "CHEEZ",
          nameKr: "치즈",
          species: "起司小貓 · Cheese Kitty",
          personality:
            "帶著一絲害羞氣息、只要聽見鋼琴旋律或吃到甜點就會立刻滿足瞇起眼睛的軟綿起司貓。",
          charmDetail:
            "圓圓的臉頰、溫暖奶油金毛色與微微上揚的酒窩笑意，神還原了 Liz 令粉絲融化的酒窩甜笑。",
          paletteNote: "Jeju Honey 濟州琥珀蜜（#9C6B3B / #F6F0E6）"
        },
        atelierNotes: [
          {
            kicker: "ARCHIVE NOTE · 01",
            text: "Liz 出身於四面環海的濟州島，許多樂評與 DIVE 總形容她的真音像濟州晴空下的琉璃海面般清澈透亮。"
          },
          {
            kicker: "ARCHIVE NOTE · 02",
            text: "除了令人驚豔的歌唱天賦，她在 2026 年不僅迎來美妝時尚代言的亮眼綻放，更藉〈CRUMBS〉跨出了作詞人的重要一步。"
          },
          {
            kicker: "ARCHIVE NOTE · 03",
            text: "從 2021 年初次站上音放舞台有些靦腆，到 2026 年在歐美音樂節與首爾 Showcase 放聲高歌，Liz 的每一步蛻變都令所有陪跑的 DIVE 驕傲不已。"
          }
        ]
      },

      leeseo: {
        id: "leeseo",
        monographCode: "MONOGRAPH VI",
        zodiac: "雙魚座 · Pisces",
        symbol: "✦ Étoile · 璀璨晨星",
        fanNickname: "黃金忙內 / 小老虎賢瑞",
        metaDescription:
          "ATELIER IVE 五週年人物專誌 MONOGRAPH VI：李賢瑞（LEESEO）深度人物寫真、五年成長蛻變編年、二專《REVIVE+》〈Super ICY〉Solo 單曲與 MINIVE 角色 ERANG-E 典藏。",
        chord: [329.63, 415.3, 493.88, 622.25, 739.99],
        signatureQuote: {
          tc: "十四歲起便在星光裡奔跑的我，想把每一次蛻變都變成閃閃發亮的證明——屬於新世代的序幕現在才正要展開。",
          en: "Running beneath starlight since fourteen, I want every transformation to shine—our brightest chapter is only just beginning.",
          source: "ATELIER IVE · Young Star Archive"
        },
        quotes: [
          {
            tc: "站在姊姊們身邊，讓我學會了什麼是從容與膽識；如今我也想成為能讓大家依靠的閃耀忙內。",
            en: "Standing beside my unnies taught me poise and courage; now I hope to shine as a maknae everyone can lean on.",
            context: "忙內成長 · Growing Up"
          },
          {
            tc: "只要音樂前奏一下，緊張就會瞬間不見——鏡頭對準我的那一秒，我只想徹底享受整個舞台。",
            en: "The moment the intro drops, all nerves disappear—when the lens finds me, I live completely for the stage.",
            context: "表情天才 · Stage Instinct"
          },
          {
            tc: "〈Super ICY〉裡既有酷颯犀利的節奏，也藏著我對未來的滿滿期待，希望大家看見更立體的李賢瑞。",
            en: "'Super ICY' carries crisp, fearless rhythm alongside my hopes for tomorrow—meet a bolder side of Leeseo.",
            context: "二專獨唱 · REVIVE+ Era"
          }
        ],
        extendedBio: [
          "2021 年冬天，年僅十四歲的李賢瑞（Leeseo）帶著清澈無畏的眸光踏入韓國樂壇，在首爾成長的她成為 IVE 最受矚目的能量忙內。最初站在聚光燈下，她是讓五位姊姊寵愛不已、總掛著燦爛笑容的「活力小虎」；然而從《ELEVEN》最初的亮相起，她便以驚人的舞台直覺展現出毫無怯場的早熟氣場。",
          "這五年的時間軸，幾乎完整記錄了一顆新星最璀璨的成長軌跡。從《LOVE DIVE》中一個眼神便定格全場的副歌焦點、經歷《I've IVE》與首次世界巡演長途征戰的體力與唱功淬鍊，直到《IVE SWITCH》與《IVE SECRET》裡游刃有餘地駕馭奇幻與冷豔暗號，李賢瑞的聲線變得越發飽滿且具爆發力，舞蹈線條亦在俐落與優雅之間取得了黃金比例。",
          "迎向五週年的 2026 年，十九歲的李賢瑞早已不再只是被保護在羽翼下的小妹，而是能獨當一面的新世代璀璨晨星。在二專《REVIVE+》個人單曲〈Super ICY〉中，她以俐落晶瑩的嗓音與極具電影感的表現力征服樂迷；在 Maje 時尚活動與五輯《Looks Can Kill》的「Girl Hero」概念裡，更讓人看見她無限延伸的未來版圖。"
        ],
        styleNotes: [
          {
            label: "FASHION · 時尚美學",
            title: "Maje 法式甜酷與摩登新世代輪廓",
            detail:
              "能完美消化粗花呢短裙、珍珠針織與法式俐落套裝，在青春明媚中散發出日益成熟的都會女孩風采。"
          },
          {
            label: "EXPRESSION · 表情管理",
            title: "天生鏡頭感與「結尾妖精」的極致控制",
            detail:
              "對特寫鏡頭有著本能般的敏銳嗅覺，能在短短一秒內透過微挑眉梢或笑意切換出多層次戲劇張力。"
          },
          {
            label: "GROWTH · 五年進化",
            title: "從 14 歲初登場到音色飽滿的全能忙內",
            detail:
              "歷經兩輪世界巡演與國際音樂節實戰洗禮，音域與氣息穩定度呈現飛躍式進階，現場表現力驚人。"
          },
          {
            label: "PERSONA · 私下反差",
            title: "撒嬌滿點又元氣十足的小老虎「賢瑞」",
            detail:
              "私下是團內的開心果與愛撒嬌小妹，總是活力滿滿地為待機室注入如杏桃暖陽般的朝氣。"
          }
        ],
        milestones: [
          {
            year: "2021",
            eraId: "eleven",
            title: "十四歲的初冬奇蹟 · 以黃金忙內之姿亮相",
            detail:
              "2021 年 12 月 1 日隨《ELEVEN》出道，以毫不怯場的眼神與高完成度表現力寫下 K-pop 史上令人驚豔的忙內初登場。"
          },
          {
            year: "2022",
            eraId: "love-dive",
            title: "《LOVE DIVE》副歌特寫定格世代記憶",
            detail:
              "憑《LOVE DIVE》標誌性的優雅手勢與深邃眼眸橫掃全網熱議，隨隊摘下 MAMA、MMA 等年度歌曲大賞。"
          },
          {
            year: "2024",
            eraId: "ive-switch",
            title: "《IVE SWITCH》百變神話與東京巨蛋的蛻變",
            detail:
              "在〈HEYA〉與〈Accendio〉大膽嘗試東方與奇幻變身，同年站上芝加哥 Lollapalooza 與東京巨蛋完成首輪巡演長征。"
          },
          {
            year: "2025",
            eraId: "ive-secret",
            title: "《IVE EMPATHY》共鳴躍進與〈XOXZ〉成熟綻放",
            detail:
              "從年初〈REBEL HEART〉的熱烈共鳴到盛夏〈XOXZ〉神祕午夜沙龍，展露出少女邁向成年的閃耀風采。"
          },
          {
            year: "2026",
            eraId: "revive-plus",
            title: "個人曲〈Super ICY〉與五輯《Looks Can Kill》五週年",
            detail:
              "在二專《REVIVE+》交出冷豔自信的 Solo 曲〈Super ICY〉，年底隨五輯《Looks Can Kill》迎來閃耀的出道五週年。"
          }
        ],
        soloSpotlight: {
          title: "Super ICY",
          album: "REVIVE+ (2026)",
          eraId: "revive-plus",
          trackId: "looks-can-kill",
          moodTags: ["晶瑩酷颯", "晨星綻放", "新生代氣場"],
          linerNote:
            "〈Super ICY〉是一顆在晨光下折射出多面火彩的晶瑩鑽石。合成器清脆冷冽的質感與李賢瑞愈發立體飽滿的聲線碰撞出令人上癮的律動感——既帶著「ICY」般的酷颯鋒芒，又保有屬於十九歲的炙熱心跳，宣告著 IVE 忙內已然成長為耀眼無雙的舞台焦點。",
          youtubeQuery: "IVE Leeseo Super ICY solo REVIVE+"
        },
        credits: [
          {
            song: "Super ICY (Leeseo Solo)",
            eraId: "revive-plus",
            trackId: "looks-can-kill",
            roleBadge: "SOLO 演繹 · SOLO",
            note: "收錄於二專《REVIVE+》，李賢瑞以亮眼節奏掌控與摩登聲色詮釋新世代女孩的晶瑩自信。"
          },
          {
            song: "Looks Can Kill",
            eraId: "looks-can-kill",
            trackId: "looks-can-kill",
            roleBadge: "GIRL HERO · 焦點特寫",
            note: "在五輯電影感主打裡展現極具穿透力的鏡頭表情與強大氣場，見證五年來的全面成熟。"
          },
          {
            song: "LOVE DIVE",
            eraId: "love-dive",
            trackId: "love-dive",
            roleBadge: "經典副歌 · SIGNATURE",
            note: "以精準細膩的眼神切換締造無數百萬點閱直拍，成為 IVE 自愛美學最鮮明的視覺印記。"
          },
          {
            song: "HEYA (해야)",
            eraId: "ive-switch",
            trackId: "heya",
            roleBadge: "領舞張力 · STAGE",
            note: "於東方太陽與神話視覺中大膽變身，揮灑出兼具力度與柔韌度的流暢舞姿。"
          },
          {
            song: "XOXZ",
            eraId: "ive-secret",
            trackId: "xoxz",
            roleBadge: "午夜沙龍 · VOCAL",
            note: "以更具厚度與韻味的中音域演繹神祕暗號，標誌著忙內聲線成熟蛻變的關鍵轉折。"
          }
        ],
        featuredStages: [
          {
            stageId: "revive-solo-showcase-2026",
            memberMoment:
              "2026 年 2 月於《REVIVE+》發行紀念 Showcase 獻上〈Super ICY〉首秀時，李賢瑞以無可挑剔的舞步控制與自信眼神掀起現場最熱烈歡呼。"
          },
          {
            stageId: "fifth-anniversary-2026",
            memberMoment:
              "在 2026 年 12 月 1 日五週年沙龍舞台上，從重溫〈ELEVEN〉到唱響〈Looks Can Kill〉，她與五位姊姊並肩而立的模樣完美詮釋了「五年星光」的成長詩意。"
          }
        ],
        miniveLore: {
          code: "ERANG-E",
          nameKr: "이랑이",
          species: "活力小虎 · Energetic Tiger",
          personality:
            "精力充沛、對世界永遠抱持好奇與善意的勇敢小虎，是帶給整個工坊無限笑聲與朝氣的小太陽。",
          charmDetail:
            "頭上帶著萌氣虎紋與充滿朝氣的星星亮眼，像極了李賢瑞在舞台上綻放閃耀表情時的燦爛能量。",
          paletteNote: "Apricot Coral 晨曦杏珊（#B55D47 / #F8F0EA）"
        },
        atelierNotes: [
          {
            kicker: "ARCHIVE NOTE · 01",
            text: "從 2021 年冬天十四歲出道，到 2026 年慶祝五週年，DIVE 見證了李賢瑞在兩輪世界巡演與九張百萬銷量專輯間令人驚嘆的成長加速度。"
          },
          {
            kicker: "ARCHIVE NOTE · 02",
            text: "雖然年紀最小，她在大型舞台上的冷靜度與鏡頭抓取能力卻經常讓資深導播與攝影師讚嘆「天生屬於聚光燈」。"
          },
          {
            kicker: "ARCHIVE NOTE · 03",
            text: "五位姊姊常在訪問中提到：只要賢瑞在待機室笑起來，所有的巡演疲憊都會瞬間被這位「活力小虎」治癒。"
          }
        ]
      }
    }
  };

  if (typeof window !== "undefined") window.ATELIER_MEMBER_PROFILES = MEMBER_PROFILES_DATA;
  if (typeof module !== "undefined" && module.exports) module.exports = MEMBER_PROFILES_DATA;
})();
