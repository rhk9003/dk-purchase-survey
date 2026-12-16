(function () {
  "use strict";

  var SURVEY = window.DK_SURVEY;
  var CFG = window.DK_SURVEY_CONFIG;
  var ENDPOINT = (CFG.endpoint || "").trim();
  var PREVIEW = !ENDPOINT;
  var DRAFT_KEY = "dk-purchase-survey.draft";
  var COUPON_KEY = "dk-purchase-survey.coupon";
  var LAST = SURVEY.sections.length - 1;

  var params = new URLSearchParams(location.search);
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- 本機暫存（失敗也能正常填寫） ---------- */

  function read(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 無痕模式等 */ } }
  function remove(key) { try { localStorage.removeItem(key); } catch (e) { /* 同上 */ } }

  var draft = read(DRAFT_KEY);
  if (!draft || draft.version !== SURVEY.version) draft = null;
  var state = draft || newState("");
  state.source = (params.get("src") || state.source).slice(0, 40);
  var preset = SURVEY.channelCodes[params.get("ch")];
  if (preset && !state.answers.channel) state.answers.channel = preset;

  var sizes = CFG.sockSizes;   // 目前能選的襪子尺寸
  var views = {};        // 題目 id → { q, root, error, options, tip }
  var busy = false;

  function newState(source) {
    return { version: SURVEY.version, id: uuid(), answers: {}, size: "", step: 0, source: source };
  }
  function saveDraft() { write(DRAFT_KEY, state); }

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    var b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    return Array.prototype.map.call(b, function (x, i) {
      return ([4, 6, 8, 10].indexOf(i) !== -1 ? "-" : "") + ("0" + x.toString(16)).slice(-2);
    }).join("");
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") node.textContent = attrs[k]; else node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { node.appendChild(c); });
    return node;
  }

  function show(name) {
    ["intro", "closed", "form", "done"].forEach(function (s) { $("screen-" + s).hidden = s !== name; });
    window.scrollTo(0, 0);
    var title = $("screen-" + name).querySelector("h1");
    if (title) title.focus({ preventScroll: true });
  }

  function setStatus(id, message, kind) {
    $(id).textContent = message || "";
    $(id).dataset.kind = kind || "";
  }

  /* ---------- 連線 ---------- */

  function call(payload) {
    if (PREVIEW) return previewCall(payload);
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 40000);
    var request = { method: "GET", credentials: "omit", signal: controller.signal };
    if (payload) {
      request.method = "POST";
      request.headers = { "Content-Type": "text/plain;charset=utf-8" };
      request.body = JSON.stringify(payload);
    }
    return fetch(ENDPOINT, request)
      .then(function (r) { return r.json(); })
      .catch(function () { throw new Error("連線不穩，還沒收到確認。請再按一次，不會重複計算。"); })
      .then(function (data) {
        if (!data.ok) throw new Error(data.message || "系統忙碌，請稍後再試一次。");
        return data;
      })
      .finally(function () { clearTimeout(timer); });
  }

  /** 預覽模式：不連線，回傳範例券。 */
  function previewCall(payload) {
    return Promise.resolve(payload ? { coupon: { size: payload.size, value: "範例" + payload.size } } : { open: true, sizes: sizes });
  }

  /* ---------- 題目 ---------- */

  function optionOf(raw) { return typeof raw === "string" ? { text: raw } : raw; }
  function questionsOf(step) { return SURVEY.questions.filter(function (q) { return q.section === SURVEY.sections[step].id; }); }

  /**
   * 目前看得到的題目與選項的答案。改選通路後，舊分支的答案不會算進來。
   * before：只算到這一題之前。
   */
  function cleanAnswers(before) {
    var out = {};
    SURVEY.questions.some(function (q) {
      if (q.id === before) return true;
      if (q.showIf && !q.showIf(out)) return false;
      var value = state.answers[q.id];
      if (q.options) {
        var allowed = q.options.map(optionOf).filter(function (o) { return !o.when || o.when(out); }).map(function (o) { return o.text; });
        if (q.type === "multi") value = (value || []).filter(function (v) { return allowed.indexOf(v) !== -1; });
        else if (allowed.indexOf(value) === -1) value = "";
      }
      if (value && value.length) out[q.id] = value;
      return false;
    });
    return out;
  }

  function shuffled(options) {
    var head = options.filter(function (o) { return !o.last; });
    for (var i = head.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = head[i]; head[i] = head[j]; head[j] = t;
    }
    return head.concat(options.filter(function (o) { return o.last; }));
  }

  function buildQuestion(q) {
    var isText = q.type === "text";
    var isScale = q.type === "scale";
    var view = views[q.id] = { q: q, options: [] };
    var title = el(isText ? "label" : "legend", { "class": "q-title", text: q.title });
    if (q.hint) title.appendChild(el("span", { "class": "q-hint", text: q.hint }));
    view.error = el("p", { "class": "q-error", role: "alert" });
    view.root = el(isText ? "div" : "fieldset", { "class": "question", id: "q-" + q.id }, [title, view.error]);

    if (isText) {
      var area = el("textarea", { id: "in-" + q.id, maxlength: q.maxLength });
      title.setAttribute("for", area.id);
      area.value = state.answers[q.id] || "";
      area.addEventListener("input", function () { state.answers[q.id] = area.value.trim(); saveDraft(); });
      view.root.appendChild(area);
      return view.root;
    }

    var options = (q.options || []).map(optionOf);
    if (isScale) for (var n = q.min; n <= q.max; n++) options.push({ text: String(n) });
    if (q.shuffle) options = shuffled(options);

    var box = el("div", { "class": isScale ? "scores" + (options.length > 5 ? " is-wide" : "") : "options" });
    options.forEach(function (o) {
      var input = el("input", { type: q.type === "multi" ? "checkbox" : "radio", name: q.id, value: o.text });
      var label = el("label", { "class": isScale ? "score" : "option" }, [input, el("span", { text: o.text })]);
      input.addEventListener("change", function () { pick(view, o, input.checked); });
      view.options.push({ o: o, input: input, label: label });
      box.appendChild(label);
    });
    view.root.appendChild(box);
    if (isScale) view.root.appendChild(el("div", { "class": "score-ends" }, [el("span", { text: q.low }), el("span", { text: q.high })]));
    if (q.tip) {
      view.tip = el("div", { "class": "tip", role: "status" }, [el("strong", { text: q.tip.title }), el("span", { text: q.tip.text })]);
      view.root.appendChild(view.tip);
    }
    return view.root;
  }

  function pick(view, option, on) {
    var id = view.q.id;
    if (view.q.type !== "multi") state.answers[id] = option.text;
    else {
      var onlyTexts = view.options.filter(function (x) { return x.o.only; }).map(function (x) { return x.o.text; });
      var list = (state.answers[id] || []).filter(function (v) { return v !== option.text; });
      if (on) {
        list = option.only ? [] : list.filter(function (v) { return onlyTexts.indexOf(v) === -1; });
        list.push(option.text);
      }
      state.answers[id] = list;
    }
    view.error.textContent = "";
    saveDraft();
    refresh();
  }

  /** 依目前答案更新哪些題目、選項、提醒要出現。 */
  function refresh() {
    var now = cleanAnswers();
    SURVEY.questions.forEach(function (q) {
      var view = views[q.id];
      var before = cleanAnswers(q.id);
      var value = now[q.id];
      var full = q.max && q.type === "multi" && (value || []).length >= q.max;
      view.root.hidden = !!q.showIf && !q.showIf(before);
      view.options.forEach(function (x) {
        x.label.hidden = !!x.o.when && !x.o.when(before);
        x.input.checked = Array.isArray(value) ? value.indexOf(x.o.text) !== -1 : value === x.o.text;
        x.input.disabled = !!full && !x.input.checked;
      });
      if (view.tip) view.tip.hidden = !q.tip.when(now);
    });
  }

  function buildForm() {
    SURVEY.sections.forEach(function (s, i) {
      var box = el("div", { id: "section-" + i });
      if (s.note) box.appendChild(el("p", { "class": "section-note", text: s.note }));
      questionsOf(i).forEach(function (q) { box.appendChild(buildQuestion(q)); });
      $("sections").appendChild(box);
    });
    CFG.sockSizes.forEach(function (size) {
      var input = el("input", { type: "radio", name: "sock-size", value: size });
      input.addEventListener("change", function () { state.size = size; $("size-error").textContent = ""; saveDraft(); });
      $("sizes").appendChild(el("label", { "class": "size" }, [input, el("span", {}, [el("b", { text: size }), el("i", { text: "號" })])]));
    });
  }

  /** 依目前有券的尺寸更新領券區；都沒有券時只收問卷。 */
  function refreshClaim() {
    var any = sizes.length > 0;
    var last = state.step === LAST;
    if (sizes.indexOf(state.size) === -1) state.size = "";
    $("sizes").querySelectorAll("input").forEach(function (input) {
      input.parentNode.hidden = sizes.indexOf(input.value) === -1;
      input.checked = input.value === state.size;
    });
    $("gift-line").hidden = !any;
    $("gift-sizes").textContent = sizes.map(function (size) { return size + " 號"; }).join("、") + (sizes.length > 1 ? "任選" : "");
    $("claim").hidden = !last || !any;
    $("next").textContent = !last ? "下一步" : any ? "送出並領券" : "送出問卷";
  }

  function showStep(step) {
    state.step = Math.max(0, Math.min(step, LAST));
    saveDraft();
    SURVEY.sections.forEach(function (s, i) { $("section-" + i).hidden = i !== state.step; });
    $("progress-text").replaceChildren(
      el("small", { text: "第 " + (state.step + 1) + " 部分，共 " + (LAST + 1) + " 部分" }),
      document.createTextNode(SURVEY.sections[state.step].title));
    $("progress-fill").style.width = (state.step + 1) / (LAST + 1) * 100 + "%";
    setStatus("submit-status", "");
    refresh();
    refreshClaim();
    show("form");
  }

  /** 檢查某一部分的必填題，有漏就捲到第一題。 */
  function checkStep(step) {
    var answers = cleanAnswers();
    var missing = questionsOf(step).filter(function (q) {
      var miss = !q.optional && (!q.showIf || q.showIf(answers)) && answers[q.id] === undefined;
      views[q.id].error.textContent = miss ? "請回答這一題" : "";
      return miss;
    });
    if (!missing.length) return true;
    var root = views[missing[0].id].root;
    root.scrollIntoView({ block: "start" });
    var first = root.querySelector("input:not(:disabled)");
    if (first) first.focus({ preventScroll: true });
    return false;
  }

  /* ---------- 送出 ---------- */

  function setBusy(on) {
    busy = on;
    $("next").disabled = $("back").disabled = on;
  }

  function submit() {
    if (busy) return;
    // 回上一步改通路後可能多出新題目，送出前每一部分都再檢查一次
    for (var i = 0; i <= LAST; i++) {
      if (!checkStep(i)) {
        if (i !== state.step) { showStep(i); checkStep(i); }
        return;
      }
    }
    if (sizes.length && !state.size) {
      $("size-error").textContent = "請選擇襪子尺寸";
      $("claim").scrollIntoView({ block: "start" });
      return;
    }
    setBusy(true);
    setStatus("submit-status", "正在送出，請稍候");
    call({
      action: "submit", submissionId: state.id, version: SURVEY.version, source: state.source,
      answers: cleanAnswers(), size: state.size, website: $("website").value
    }).then(function (result) {
      remove(DRAFT_KEY);
      state = newState(state.source);
      if (result.coupon) write(COUPON_KEY, result.coupon);
      showDone(result.coupon);
    }).catch(function (error) {
      setStatus("submit-status", error.message, "error");
      $("submit-status").focus();
      call(null).then(applyStatus).catch(function () { /* 狀態讀不到就維持原樣 */ });
    }).finally(function () { setBusy(false); });
  }

  /* ---------- 兌換券 ---------- */

  /** coupon.value 是 91 領券連結或優惠碼，來自試算表「設定」分頁。 */
  function showDone(coupon) {
    $("ticket").hidden = !coupon;
    if (coupon) {
      var isLink = /^https:\/\//i.test(coupon.value);
      $("t-size").textContent = coupon.size;
      $("coupon-link").hidden = !isLink;
      $("coupon-code").hidden = $("coupon-copy").hidden = isLink;
      if (isLink) { $("coupon-link").href = coupon.value; $("coupon-link").textContent = "領取 " + coupon.size + " 號兌換券"; }
      else $("coupon-code").textContent = coupon.value;
      setStatus("ticket-status", "");
    }
    show("done");
  }

  function copyCode() {
    var ok = function () { setStatus("ticket-status", "已複製優惠碼", "ok"); };
    var fail = function () { setStatus("ticket-status", "這個瀏覽器不能自動複製，請長按優惠碼複製。", "error"); };
    if (navigator.clipboard) navigator.clipboard.writeText($("coupon-code").textContent).then(ok, fail); else fail();
  }

  /* ---------- 開始 ---------- */

  function applyStatus(status) {
    sizes = CFG.sockSizes.filter(function (size) { return status.sizes.indexOf(size) !== -1; });
    refreshClaim();
    if (!status.open && $("screen-done").hidden) show("closed");
  }

  buildForm();
  refresh();
  refreshClaim();
  $("preview-bar").hidden = !PREVIEW;
  $("air-link").href = CFG.airShoesUrl;
  if (CFG.videoUrl) { $("video-link").href = CFG.videoUrl; $("video-link").hidden = false; }
  if (draft && draft.step > 0) $("start").textContent = "繼續填寫";

  var mine = read(COUPON_KEY);
  $("open-mine").hidden = !mine;
  $("open-mine").addEventListener("click", function () { showDone(mine); });
  $("start").addEventListener("click", function () { showStep(state.step); });
  $("back").addEventListener("click", function () { if (state.step) showStep(state.step - 1); else show("intro"); });
  $("screen-form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (state.step === LAST) submit();
    else if (checkStep(state.step)) showStep(state.step + 1);
  });
  $("coupon-copy").addEventListener("click", copyCode);

  show("intro");
  call(null).then(applyStatus).catch(function () { /* 讀不到狀態就照常開放，送出時伺服器會再檢查 */ });
}());
