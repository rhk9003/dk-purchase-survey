/*
 * 題目集中在這裡。改選項文字：改完推上 GitHub 就好。
 * 新增或刪除「題目」：id 也要同步改 gas/Code.gs 最上面的 QUESTIONS，並重新部署。
 *
 * type    single 單選｜multi 複選｜scale 分數｜text 開放題
 * showIf  符合條件才出現；選項的 when 也是同樣用法
 * only    選了這個選項，就不能同時選其他選項
 */
(function () {
  "use strict";

  var ONLINE = ["DK 官網或 APP", "蝦皮", "MOMO"];
  var COUNTER = ["DK 門市", "百貨專櫃"];
  var NOT_WORN = "還沒穿過";
  var NEVER_HEARD = "沒聽過 DK 空氣鞋";

  function online(a) { return ONLINE.indexOf(a.channel) !== -1; }
  function counter(a) { return COUNTER.indexOf(a.channel) !== -1; }
  function worn(a) { return !!a.worn && a.worn !== NOT_WORN; }
  function unworn(a) { return a.worn === NOT_WORN; }
  function heard(a) { return !!(a.air_known && a.air_known.length) && a.air_known.indexOf(NEVER_HEARD) === -1; }
  function boughtAir(a) { return ["是主要原因", "有加分", "沒有影響"].indexOf(a.air_effect) !== -1; }

  window.DK_SURVEY = {
    version: "2026-12-16.3",
    // 網址 ?ch= 可以先幫客人選好通路，例如 ?ch=store
    channelCodes: { store: "DK 門市", counter: "百貨專櫃", web: "DK 官網或 APP", shopee: "蝦皮", momo: "MOMO" },

    sections: [
      { id: "buy", title: "這次的購買" },
      { id: "wear", title: "穿起來的感覺", note: "如果買了不只一雙，請以最近買的那雙回答。" },
      { id: "air", title: "DK 空氣鞋" },
      { id: "last", title: "最後幾題" }
    ],

    questions: [
      // ── 這次的購買 ──
      { id: "channel", section: "buy", type: "single", title: "這次的鞋子在哪裡買的？",
        options: ["DK 門市", "百貨專櫃", "DK 官網或 APP", "蝦皮", "MOMO", "其他通路"] },

      { id: "source", section: "buy", type: "multi", title: "您是從哪裡知道這雙鞋的？", hint: "可複選",
        options: ["經過門市或專櫃看到", "收到簡訊", "門市來電通知", "FB／IG 廣告", "LINE 官方帳號", "APP 推播", "Google 搜尋", "逛官網或購物平台看到", "親友推薦", "本來就穿 DK", "其他"] },

      { id: "reason", section: "buy", type: "multi", max: 2, title: "選這雙鞋的主要原因是？", hint: "最多選 2 項",
        options: ["穿起來舒適", "款式好看", "優惠活動或折價券", { text: "電商限定色", when: online }, "信任 DK 品牌", "鞋款的特殊功能", "親友推薦"] },

      { id: "size_by", section: "buy", type: "single", title: "下單時，您主要靠什麼決定尺寸？", showIf: online,
        options: ["平常穿的號碼", "商品頁的尺寸表", "之前在門市試穿過", "詢問客服", "憑感覺"] },

      { id: "delivery", section: "buy", type: "single", title: "到貨時間和您的預期相比？", showIf: online,
        options: ["比預期快", "差不多", "比預期慢"] },

      { id: "service", section: "buy", type: "scale", min: 1, max: 5, title: "現場人員的試穿和解說，您滿意嗎？", showIf: counter,
        low: "很不滿意", high: "很滿意" },

      // ── 穿起來的感覺 ──
      { id: "worn", section: "wear", type: "single", title: "新鞋穿出門了嗎？",
        options: [NOT_WORN, "穿過 1～2 次", "穿過 3 次以上"],
        tip: { when: unworn, title: "新鞋別一直收在鞋櫃，記得拿出來穿！",
               text: "您可以先繼續填，也可以穿幾天再回來，填好的答案會留在這支手機上。" } },

      { id: "fit", section: "wear", type: "single", title: "尺寸合適嗎？",
        options: ["剛好", "偏大，約半號", "偏大，一號以上", "偏小，約半號", "偏小，一號以上", { text: "還沒試穿，不確定", when: unworn }] },

      { id: "comfort", section: "wear", type: "scale", min: 1, max: 5, title: "穿起來舒適嗎？", showIf: worn,
        low: "很不舒適", high: "很舒適" },

      { id: "returned", section: "wear", type: "single", title: "這次有退換貨嗎？",
        options: ["沒有", "有換貨", "有退貨"] },

      { id: "return_issue", section: "wear", type: "multi", title: "退換貨時，主要卡在哪裡？", hint: "可複選",
        showIf: function (a) { return a.returned === "有換貨" || a.returned === "有退貨"; },
        options: [
          { text: "線上申請不會操作", when: online },
          { text: "找不到填換貨尺寸的地方", when: online },
          { text: "多雙鞋無法只退一雙", when: online },
          { text: "等待收件太久", when: online },
          { text: "換貨寄回太慢", when: online },
          { text: "現場沒有我要的尺寸", when: counter },
          "不清楚流程", "其他", { text: "都很順利", only: true }] },

      // ── DK 空氣鞋 ──
      { id: "air_known", section: "air", type: "multi", shuffle: true, title: "您知道 DK 空氣鞋有哪些特色？", hint: "可複選",
        options: [
          "走路踩踏時，鞋底幫浦把空氣帶入鞋內循環，防悶透氣",
          "踩踏壓縮氣囊、抬腳時回彈助推，走路省力",
          "輕量發泡鞋底吸震減壓，減輕足部壓力",
          "特殊排水紋路快速導出積水，雨天行走更安心",
          { text: "聽過空氣鞋，但不清楚特色", only: true, last: true },
          { text: NEVER_HEARD, only: true, last: true }] },

      { id: "air_effect", section: "air", type: "single", title: "空氣鞋的功能，對您這次購買有影響嗎？", showIf: heard,
        options: ["是主要原因", "有加分", "沒有影響", "我買的不是空氣鞋", "不確定是不是空氣鞋"] },

      { id: "air_felt", section: "air", type: "multi", title: "穿的時候，您感受到哪些？", hint: "可複選",
        showIf: function (a) { return heard(a) && boughtAir(a) && worn(a); },
        options: ["減壓緩震，久走不累", "鞋內透氣不悶熱", "走路有回彈、比較省力", "雨天止滑", { text: "沒有特別感覺", only: true }] },

      // ── 最後幾題 ──
      { id: "again", section: "last", type: "scale", min: 0, max: 10, title: "下次買鞋，您有多大意願再選 DK？",
        low: "0 不會", high: "10 一定會" },

      { id: "age", section: "last", type: "single", title: "您的年齡層是？",
        options: ["未滿 20 歲", "20～29 歲", "30～39 歲", "40～49 歲", "50～59 歲", "60 歲以上"] },

      { id: "advice", section: "last", type: "text", optional: true, maxLength: 500, title: "有什麼建議想告訴我們嗎？", hint: "選填" },

      { id: "staff_note", section: "last", type: "text", optional: true, maxLength: 500, showIf: counter,
        title: "有什麼話想對門市銷售人員說嗎？", hint: "選填，可寫下門市和人員名字" }
    ]
  };
}());
