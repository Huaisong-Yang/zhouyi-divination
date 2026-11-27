"use strict";

const rules = typeof module !== "undefined" && module.exports
  ? require("./data.js")
  : { HEXAGRAMS, TRIGRAMS, KING_WEN, PALACES };
const guidance = typeof module !== "undefined" && module.exports
  ? require("./guidance.js")
  : { TRIGRAM_GUIDANCE, LIU_PALACE_READINGS, PAPER_HEXAGRAM_READINGS };

const TIME_ZONE = "Asia/Shanghai";
const BRANCHES = "子丑寅卯辰巳午未申酉戌亥";
const PLUM_TRIGRAMS = ["111", "110", "101", "100", "011", "010", "001", "000"];

function randomNumbers() {
  return Array.from({ length: 3 }, () => 1 + Math.floor(Math.random() * 99));
}

function readHexagram(lines) {
  if (lines.length !== 6 || Array.from(lines).some(line => line !== 0 && line !== 1)) {
    throw new RangeError("需要六条阴阳爻。");
  }
  const lowerIndex = rules.TRIGRAMS.findIndex(([key]) => key === lines.slice(0, 3).join(""));
  const upperIndex = rules.TRIGRAMS.findIndex(([key]) => key === lines.slice(3).join(""));
  const lower = rules.TRIGRAMS[lowerIndex];
  const upper = rules.TRIGRAMS[upperIndex];
  const number = rules.KING_WEN[lowerIndex][upperIndex];
  const [name, text, explanation] = rules.HEXAGRAMS[number - 1];
  return { number, name, text, explanation, lower, upper };
}

function readPalaces(numbers) {
  if (numbers.length !== 3 || Array.from(numbers).some(n => !Number.isSafeInteger(n) || n < 1)) {
    throw new RangeError("需要三个正整数。");
  }
  let position = 0;
  return numbers.map(n => {
    position = (position + (n - 1) % rules.PALACES.length) % rules.PALACES.length;
    return rules.PALACES[position];
  });
}

function readPlum(numbers) {
  const [first, second, third] = numbers;
  const upper = PLUM_TRIGRAMS[(first - 1) % 8];
  const lower = PLUM_TRIGRAMS[(second - 1) % 8];
  const moving = (third - 1) % 6;
  const original = (lower + upper).split("").map(Number);
  const changed = original.slice();
  changed[moving] = 1 - changed[moving];
  return { base: readHexagram(original), changed: readHexagram(changed), moving };
}

function currentLunarTime(date = new Date()) {
  const lunar = new Intl.DateTimeFormat("en-u-ca-chinese", {
    timeZone: TIME_ZONE, month: "numeric", day: "numeric",
  });
  if (lunar.resolvedOptions().calendar !== "chinese") throw new Error("浏览器不支持农历。");
  const parts = Object.fromEntries(lunar.formatToParts(date).map(({ type, value }) => [type, value]));
  // 英文数字格式以 6bis 一类的写法标记闰月；闰月沿用同名月份的数。
  const lunarMonth = /^(\d{1,2})(bis)?$/.exec(parts.month);
  const month = lunarMonth ? Number(lunarMonth[1]) : NaN;
  const day = Number(parts.day);
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE, hour: "numeric", hourCycle: "h23",
  }).formatToParts(date).find(part => part.type === "hour")?.value);
  if (!Number.isInteger(month) || month < 1 || month > 12 ||
      !Number.isInteger(day) || day < 1 || day > 30 ||
      !Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error("无法读取当前农历日期或时辰。");
  }
  // 23:00–00:59 均为子时；农历日期按北京时间 00:00 换日。
  const branchIndex = Math.floor((hour + 1) / 2) % 12;
  return { numbers: [month, day, branchIndex + 1], branch: BRANCHES[branchIndex], leap: Boolean(lunarMonth[2]) };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { readHexagram, readPalaces, readPlum, currentLunarTime };
}

if (typeof document !== "undefined") init();

function init() {
  const $ = id => document.getElementById(id);
  const tabs = ["zhou", "liu", "cover", "paper"].map(id => $(`tab-${id}`));
  const names = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
  const labels = { random: ["第一数", "第二数", "第三数"], time: ["农历月", "农历日", "时辰序数"] };
  const numberSources = ["time", "numbers", "random"];
  const sourceLabels = { numbers: "手输三数", random: "随机三数", time: "时辰起课" };
  const castLabels = { time: "按当前时辰起课", numbers: "按三数起课", random: "随机起课" };

  function openTab(tab, focus = false) {
    for (const button of tabs) {
      const active = button === tab;
      button.setAttribute("aria-selected", active);
      button.tabIndex = active ? 0 : -1;
      $(button.getAttribute("aria-controls")).hidden = !active;
    }
    if (focus) tab.focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => openTab(tab));
    tab.addEventListener("keydown", event => {
      const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      openTab(tabs[next], true);
    });
  });

  function blank(mark, title, message) {
    return `<div class="empty"><span class="emblem" aria-hidden="true">${mark}</span><h3>${title}</h3><p>${message}</p></div>`;
  }

  function tiles(labels, values = []) {
    return labels.map((label, i) =>
      `<div class="input-tile"><small>${label}</small><b>${values[i] ?? "—"}</b></div>`).join("");
  }

  function resultList(entries) {
    return `<ol class="steps">${entries.map(([label, title, text, detail, expanded]) =>
      `<li>${label ? `<span class="sub">${label} · </span>` : ""}<strong>${title}</strong><p>${text}</p>${detail ? `<p>${detail}</p>` : ""}${expanded ?? ""}</li>`).join("")}</ol>`;
  }

  function disclosure(title, content) {
    return `<details class="result-detail"><summary>${title}</summary>${content}</details>`;
  }

  function palaceCounting(palaces, numbers, i) {
    return `以${i === 0 ? "大安" : palaces[i - 1][0]}作一，顺数 ${numbers[i]}，落在${palaces[i][0]}。`;
  }

  function numberNote(source) {
    if (source === "numbers") return "请填三个 1–9999 的整数，数字可以重复。";
    if (source === "time") return "点击时按北京时间取农历月、日与时辰。午夜换日，闰月按同名月份计数。";
    return "每次独立抽取三个 1–99 的整数，数字可以重复。";
  }

  function setupNumberForm(prefix, getSource, onCast) {
    const manual = $(`${prefix}-manual`);
    const output = $(`${prefix}-inputs`);
    const form = $(`${prefix}-form`);
    manual.innerHTML = labels.random.map(label =>
      `<label class="input-tile"><span>${label}</span><input type="number" inputmode="numeric" min="1" max="9999" step="1" required aria-describedby="${prefix}-note"></label>`).join("");
    const fields = [...manual.querySelectorAll("input")];

    form.addEventListener("submit", event => {
      event.preventDefault();
      const source = getSource();
      if (source === "numbers") {
        if (!form.reportValidity()) return;
        onCast(source, { numbers: fields.map(field => field.valueAsNumber) });
      } else if (source === "time") {
        let result;
        try {
          result = currentLunarTime();
        } catch {
          result = { error: true };
        }
        onCast(source, result);
      } else {
        onCast(source, { numbers: randomNumbers() });
      }
    });

    return (source, current) => {
      const isManual = source === "numbers";
      manual.hidden = !isManual;
      fields.forEach(field => { field.disabled = !isManual; });
      output.hidden = isManual;
      const values = source === "time" ? lunarTiles(current) : current?.numbers ?? [];
      const fieldsLabels = source === "time" ? labels.time : labels.random;
      output.innerHTML = isManual ? "" : tiles(fieldsLabels, values);
    };
  }

  function lunarTiles(current) {
    if (!current?.numbers) return [];
    const [month, day, branch] = current.numbers;
    return [current.leap ? `闰${month}` : month, day, `${current.branch}时 · ${branch}`];
  }

  function palette(a, b) {
    return [["下卦", a], ["上卦", b]].map(([label, trigram]) => {
      const [, name, image] = trigram;
      return [label, `${name} · ${image}`, guidance.TRIGRAM_GUIDANCE[trigram[0]][2]];
    });
  }

  function hexagramResult({ number, name, text, explanation, lower, upper }) {
    const pattern = upper === lower ? `${upper[1]}为${upper[2]}` : `${upper[2]}${lower[2]}${name}`;
    const lowerGuide = guidance.TRIGRAM_GUIDANCE[lower[0]];
    const followUp = lower === upper
      ? [["上下同卦", `${lower[1]} · ${lower[2]}`, lowerGuide[2]]]
      : palette(lower, upper);
    return `<p class="eyebrow">本卦 · 第 ${number} 卦</p><div class="result-content">
      <h3>${name}卦</h3><p class="sub">${pattern} · 上${upper[1]}下${lower[1]}</p>
      <blockquote><small>《周易》卦辞</small><br>${text}</blockquote>
      <p><strong>白话解读：</strong>${explanation}</p>
      <p class="eyebrow result-label">上下卦给出的行动提示</p>
      ${resultList(followUp)}</div>`;
  }

  function setupSix(prefix, renderResult) {
    const lines = [];
    const el = id => $(`${prefix}${id}`);
    const draw = el("draw");
    const reset = el("reset");
    function renderLines() {
      el("progress").textContent = `${lines.length} / 6`;
      el("lines").innerHTML = names.map((label, i) => {
        const state = lines[i];
        const type = state === undefined ? "pending" : state ? "yang" : "yin";
        return `<li><span>${label}</span><span class="stroke ${type}" aria-hidden="true"><b></b>${state === 0 ? "<b></b>" : ""}</span><span>${state === undefined ? "待起" : state ? "阳爻" : "阴爻"}</span></li>`;
      }).reverse().join("");
      const complete = lines.length === 6;
      draw.disabled = complete;
      draw.innerHTML = complete ? "六爻已成" : '一键起卦 <span aria-hidden="true">→</span>';
      reset.disabled = !lines.length;
    }
    draw.addEventListener("click", () => {
      if (lines.length >= 6) return;
      lines.push(...Array.from({ length: 6 }, () => Math.floor(Math.random() * 2)));
      el("announcement").textContent = "六爻已生成，共六爻。";
      renderLines();
      renderResult(readHexagram(lines));
      reset.focus();
    });
    reset.addEventListener("click", () => {
      lines.length = 0;
      el("announcement").textContent = "已清空，可以重新起卦。";
      renderLines();
      renderResult(null);
      draw.focus();
    });
    renderLines();
  }

  function renderHexagram(hexagram) {
    $("zhou-result").innerHTML = !hexagram
      ? `<p class="eyebrow">卦象解读</p>${blank("易", "等待成卦", "六爻齐备后，这里会显示本卦、卦辞与白话解读。")}`
      : hexagramResult(hexagram);
  }

  const casts = Object.create(null);
  const liuModes = setupModes("mode", numberSources, renderLiu);
  const renderLiuForm = setupNumberForm("liu", liuModes.current, (source, result) => {
    casts[source] = result;
    liuModes.update();
  });

  function renderLiu(mode) {
    const current = casts[mode];
    $("cast").innerHTML = `${castLabels[mode]} <span aria-hidden="true">→</span>`;
    $("liu-note").textContent = numberNote(mode);
    renderLiuForm(mode, current);
    const heading = `<p class="eyebrow">三宫解读</p>`;
    if (current?.error) {
      $("liu-result").innerHTML = heading + blank("壬", "无法取得农历", "请使用支持农历的新版浏览器，或切换到随机数起课。");
    } else if (!current) {
      $("liu-result").innerHTML = heading + blank("壬", "等待起课", "起课后，这里会依次显示三宫与各自的含义。");
    } else {
      const palaces = readPalaces(current.numbers);
      const roles = [["天", "时机"], ["地", "眼前条件"], ["人", "人心与互动"]];
      const reading = palace => guidance.LIU_PALACE_READINGS[rules.PALACES.indexOf(palace)];
      const entries = palaces.map((palace, i) => {
        const [role, aspect] = roles[i];
        const detail = disclosure(`看${role}宫怎么数`, `<p>${palaceCounting(palaces, current.numbers, i)}</p>`);
        return [`${role} · ${aspect}`, palace[0], reading(palace)[i + 1], "", detail];
      });
      const finalPalace = palaces[2];
      $("liu-result").innerHTML = `<p class="eyebrow">整体解读 · 以末宫为主</p><div class="result-content">
        <h3>${finalPalace[0]}</h3><p class="sub">${sourceLabels[mode]} · 第三宫</p><p>${reading(finalPalace)[0]}</p>
        <p class="eyebrow result-label">再看天、地、人</p>${resultList(entries)}</div>`;
    }
  }

  setupSix("", renderHexagram);
  renderHexagram(null);
  liuModes.update();

  function setupModes(prefix, choices, render) {
    let active = choices[0];
    for (const choice of choices) {
      $(`${prefix}-${choice}`).addEventListener("click", () => {
        if (active === choice) return;
        active = choice;
        update();
      });
    }
    function update() {
      for (const choice of choices) {
        $(`${prefix}-${choice}`).setAttribute("aria-pressed", active === choice);
      }
      render(active);
    }
    return { update, current: () => active };
  }

  function renderCover(numbers) {
    $("cover-inputs").innerHTML = tiles(["上卦数", "下卦数", "动爻数"], numbers ?? []);
    const heading = '<p class="eyebrow">射覆线索</p>';
    if (!numbers) {
      $("cover-result").innerHTML = heading + blank("覆", "等待取象", "想定一件物品后起卦，这里会显示线索和候选。");
      return;
    }

    const { base, changed, moving } = readPlum(numbers);
    const title = `${base.name}卦 → ${changed.name}卦`;
    const summary = `本卦上${base.upper[1]}下${base.lower[1]} · ${names[moving]}动`;
    const changedTrigram = moving < 3 ? changed.lower : changed.upper;
    const clues = [["本卦上卦", base.upper], ["本卦下卦", base.lower], ["变卦新象", changedTrigram]]
      .map(([label, [key, name]]) => [label, name, guidance.TRIGRAM_GUIDANCE[key]]);
    const unique = new Map();
    for (const [label, name, [hint, objects]] of clues) {
      if (unique.has(name)) {
        unique.get(name)[0] += ` / ${label}`;
      } else {
        unique.set(name, [label, name, hint, `<span class="candidates">${objects.map(item => `<span>${item}</span>`).join("")}</span>`]);
      }
    }
    $("cover-result").innerHTML = heading + `<div class="result-content"><h3>${title}</h3><p class="sub">${summary}</p>
      ${resultList([...unique.values()])}<p class="sub result-foot">可以先对照特征，再看候选；不必强行把物品套进结果。</p></div>`;
  }

  $("cover-cast").addEventListener("click", () => renderCover(randomNumbers()));
  renderCover(null);

  function renderPaperHexagram(hexagram) {
    if (!hexagram) {
      $("paper-result").innerHTML = `<p class="eyebrow">稿件悄悄话</p>${blank("稿", "等你起一卦", "给辛苦写稿的自己，捎一句轻松的话。")}`;
      return;
    }
    const { number, name, text } = hexagram;
    $("paper-result").innerHTML = `<div class="result-content">
      <h3>${name}卦</h3><blockquote><small>《周易》卦辞</small><br>${text}</blockquote>
      <p><strong>这卦在说什么？</strong>${guidance.PAPER_HEXAGRAM_READINGS[number - 1]}</p></div>`;
  }

  setupSix("paper-", renderPaperHexagram);
  renderPaperHexagram(null);
}
