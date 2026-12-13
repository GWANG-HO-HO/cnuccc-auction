import {
  auth,
  db,
  HOST,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  setPersistence,
  browserSessionPersistence,
  ref,
  onValue,
  set,
  runTransaction,
} from "./firebase.js";
import { arr, normalize, createRoom, advance } from "./core.js";
import { minBid } from "./engine.js";
const $ = (id) => document.getElementById(id),
  app = $("app"),
  role = new URLSearchParams(location.search).get("role") || "home";
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fmt = (x) => Number(x || 0).toLocaleString("ko-KR");
const lotno = (i) => String(i + 1).padStart(2, "0");
let user,
  room,
  pub,
  connected = false,
  offset = 0,
  loaded = false,
  unsubs = [],
  busy = false,
  queued = false,
  pending = false,
  requestValue = null,
  chosenLots = null,
  draft = {
    names: "1팀\n2팀\n3팀\n4팀",
    budget: 10000,
    start: 500,
    increment: 500,
  },
  notice = "",
  toastTimer,
  manual = "",
  joinCode = "",
  lastReceipt = "",
  localAction = 0;
const now = () => Date.now() + offset,
  host = () => role === "admin" && user?.uid === HOST,
  path = ref(db, "auction");
function toast(s) {
  $("toast").className = "toast";
  $("toast").textContent = s;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("toast").textContent = "";
    $("toast").className = "";
  }, 3500);
}
function error(e) {
  return e?.message || String(e);
}
function status() {
  $("status").innerHTML =
    `<span class="pill"><i class="dot ${connected ? "" : "off"}"></i>${connected ? "실시간 연결" : "연결 대기"}</span>${user && role === "admin" ? '<button data-action="logout">로그아웃</button>' : ""}`;
}
function link(r) {
  return new URL("?role=" + r, location.href).href;
}
function name(s, id) {
  return s?.teams?.find((t) => t.id === id)?.name || "—";
}
function panel(title, body) {
  return `<section class="section"><h2 style="margin-bottom:12px">${title}</h2>${body}</section>`;
}
function button(t, a, cls = "", disabled = false) {
  return `<button class="${cls}" data-action="${a}" ${disabled ? "disabled" : ""}>${t}</button>`;
}
function teams(s, me) {
  return panel(
    "팀별 잔액",
    s.teams
      .map(
        (t) =>
          `<div class="teamrow ${t.id === me ? "me" : ""}"><span>${esc(t.name)} ${t.id === me ? '<span class="tag">우리 팀</span>' : ""}</span><b class="money">${fmt(t.balance)}</b><div class="bar"><i style="width:${Math.max(0, Math.min(100, (100 * t.balance) / s.budget))}%"></i></div></div>`,
      )
      .join(""),
  );
}
function results(s) {
  return panel(
    "낙찰 결과",
    s.results.length
      ? s.results
          .map(
            (r) =>
              `<div class="resultrow"><div class="eyebrow">LOT ${lotno(r.index)}</div><b>${esc(s.lots?.[r.index]?.prize)}</b><div class="row spread"><span>${r.teamId ? esc(name(s, r.teamId)) : "유찰"}</span><b>${r.teamId ? fmt(r.amount) + " CCC" : "—"}</b></div></div>`,
          )
          .join("")
      : '<p class="empty">낙찰 결과가 여기에 표시됩니다.</p>',
  );
}
function events(s) {
  return panel(
    "최근 진행 기록",
    s.events
      .slice(0, 8)
      .map(
        (e) =>
          `<div class="event"><span>${esc(e.text)}</span><time>${new Date(e.at).toLocaleTimeString("ko-KR", { hour12: false })}</time></div>`,
      )
      .join("") || '<p class="sub">아직 기록이 없습니다.</p>',
  );
}
function hero(title, desc, tag = "2026 YEAR-END · CNUCCC") {
  return `<div class="lot"><div class="eyebrow">${tag}</div><h1>${title}</h1><p>${desc}</p></div>`;
}
function home() {
  return `<div class="landing"><div class="hero"><div class="eyebrow">2026 CNUCCC · YEAR-END EVENT</div><h1>BLIND<br>AUCTION</h1><p>가치는 알 수 없으나, 은혜는 측량할 수 없습니다.</p></div><div class="section stack"><button class="gold" data-action="go-team">참가자 입장 →<br><small>팀 코드로 실시간 경매 참여</small></button><button class="outline" data-action="go-screen">빔프로젝터 화면 →</button><button class="primary" data-action="go-admin">진행자 로그인 →</button></div><div class="footer">낙찰은 자유의지, 환불은 불가합니다.</div></div>`;
}
function login() {
  return `<div class="landing">${hero("진행자 로그인", "Firebase에서 생성한 진행자 계정으로 로그인하세요.", "HOST CONTROL")}<form id="login" class="section formgrid"><label>이메일<input type="email" name="email" required autocomplete="username"></label><label>비밀번호<input type="password" name="password" required autocomplete="current-password"></label><button class="primary" type="submit">로그인</button><a class="mutedlink" href="./">← 역할 선택</a></form></div>`;
}
function setup() {
  return `<div class="landing">${hero("경매 준비", "상품권 파일을 불러온 뒤 팀과 예산을 설정하세요.", "HOST SETUP")}<form id="setup" class="section formgrid"><label>상품권 원본 JSON (host-only 폴더)<input id="lotfile" type="file" accept=".json,application/json"></label><p class="sub" id="fileinfo">${chosenLots ? "상품 " + chosenLots.length + "개 불러옴" : "상품권_5종.json을 선택하세요."}</p><label>팀 이름 (한 줄에 한 팀)<textarea name="names" required>${esc(draft.names)}</textarea></label><div class="fields"><label>팀별 예산<input name="budget" type="number" min="1" max="1000000" value="${draft.budget}" required></label><label>시작가<input name="start" type="number" min="1" value="${draft.start}" required></label><label>입찰 단위<input name="increment" type="number" min="1" value="${draft.increment}" required></label></div><button class="primary" type="submit" ${busy || !connected ? "disabled" : ""}>경매방 생성</button><p class="sub">기본 상품은 5개이며 팀 코드는 자동 발급됩니다.</p></form></div>`;
}
function hostLobby(s) {
  return (
    panel(
      "참가자 입장 정보",
      `<div class="stack"><div class="row"><input aria-label="참가자 링크" readonly value="${esc(link("team"))}">${button("링크 복사", "copy-team", "outline")}</div><div class="row"><input aria-label="송출 링크" readonly value="${esc(link("screen"))}">${button("복사", "copy-screen", "outline")}</div></div><p class="sub" style="margin-top:12px">팀별 코드는 해당 팀에게만 전달하세요. 한 팀에서 여러 휴대폰으로 접속할 수 있습니다.</p>${s.teams.map((t) => `<div class="teamrow"><span>${esc(t.name)} <span class="sub">${Object.values(room.private.members || {}).filter((id) => id === t.id).length}명 등록</span></span><b class="codevalue">${esc(room.private.pins[t.id])}</b></div>`).join("")}<div class="actions">${button("첫 경매 시작", "start", "gold", busy || !connected)}${button("경매 설정 초기화", "reset", "danger", busy || !connected)}</div>`,
    ) +
    panel(
      "진행자 전용 · 상품 순서",
      s.lots
        .map(
          (l, i) =>
            `<div class="teamrow"><span>LOT ${lotno(i)}</span><b>${esc(l.prize)}</b></div>`,
        )
        .join(""),
    )
  );
}
function join(s) {
  return `<div class="landing">${hero("팀 코드 입력", "진행자에게 받은 팀별 입장 코드로 접속하세요.", "TEAM CHECK-IN")}<form id="join" class="section formgrid"><label>팀 입장 코드<input name="code" value="${esc(joinCode)}" required maxlength="16" minlength="4" autocomplete="off" placeholder="6자리 코드"></label><button type="submit" class="gold" ${pending || !connected ? "disabled" : ""}>${pending ? "진행자 승인 대기…" : "입장하기"}</button><p class="sub">${esc(notice || "진행자 화면이 연결되어 있어야 입장이 처리됩니다.")}</p></form>${s ? teams(s) : ""}</div>`;
}
function hintPanel(s, l, isHost) {
  return panel(
    `상품 힌트 <span class="sub">${s.hints} / 3</span>`,
    `<div class="stack">${[0, 1, 2].map((i) => `<div class="hint ${i < s.hints ? "" : isHost ? "private" : "lock"}"><span class="num">HINT ${i + 1}</span><span>${i < s.hints ? esc(l.hints?.[i]) : isHost ? "미공개 · " + esc(l.hints?.[i]) : "아직 공개되지 않았습니다."}</span></div>`).join("")}</div>${isHost ? `<div style="margin-top:12px">${button("다음 힌트 공개", "hint", "primary", busy || s.hints >= 3 || !connected)}</div>` : ""}`,
  );
}
function prices(s, me, isHost) {
  const high = s.bids.at(-1),
    min = minBid(s),
    t = s.teams.find((x) => x.id === me),
    can =
      !!t &&
      high?.teamId !== me &&
      t.balance >= min &&
      connected &&
      !pending &&
      (!s.deadline || now() < s.deadline);
  return panel(
    "현재 최고 입찰가",
    `<div class="row spread"><div class="big">${fmt(high?.amount)} <span style="font-size:16px;letter-spacing:0">CCC</span></div><span id="timer" class="timer"></span></div><p class="current" style="margin:8px 0 16px">${high ? esc(name(s, high.teamId)) + " 최고 입찰 중" : "아직 입찰이 없습니다."}</p><div class="row spread"><span class="sub">최소 입찰가</span><b>${fmt(min)} CCC</b></div>${
      isHost
        ? `<div class="actions">${button("10초 마감 시작", "countdown", "gold", busy || !!s.deadline || !connected)}${button(high ? "즉시 낙찰" : "유찰 처리", "close", "danger", busy || !connected)}${button("직전 입찰 취소", "undo", "outline", busy || !high || !connected)}${button("마감 취소", "cancelCountdown", "outline", busy || !s.deadline || !connected)}</div><form id="manual" style="margin-top:15px"><label>현장 구두 입찰 등록</label><select name="team">${s.teams.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select><div class="bidinput"><input name="amount" type="number" value="${min}" min="${min}" required><button ${busy || !connected ? "disabled" : ""}>등록</button></div></form>`
        : role === "team"
          ? `<div class="notice" style="margin:12px 0">우리 팀 잔액 <b>${fmt(t?.balance)}</b> · ${pending ? "입찰 처리 대기 중" : high?.teamId === me ? "우리 팀 최고 입찰 중" : can ? "입찰할 금액을 선택하세요." : "지금은 입찰할 수 없습니다."}</div><div class="quick">${[
              0, 1, 2,
            ]
              .map((i) => {
                const n = min + i * s.increment;
                return button(
                  fmt(n),
                  "bid-" + n,
                  i === 0 ? "gold" : "outline",
                  !can || n > t?.balance,
                );
              })
              .join(
                "",
              )}</div><form id="bid" class="bidinput"><input name="amount" type="number" inputmode="numeric" placeholder="직접 입력" value="${esc(manual)}" min="${min}" required ${!can ? "disabled" : ""}><button class="primary" ${!can ? "disabled" : ""}>입찰하기</button></form><p class="sub">${esc(notice)}</p>`
          : ""
    }`,
  );
}
function render() {
  status();
  if (role === "home") {
    app.innerHTML = home();
    return;
  }
  if (role === "admin" && !host()) {
    app.innerHTML = login();
    return;
  }
  if (!loaded) {
    app.innerHTML = hero(
      "연결 중…",
      "Firebase에서 경매 정보를 가져오고 있습니다.",
    );
    return;
  }
  const isHost = host(),
    s = isHost ? normalize(room?.private?.state) : pub;
  const me = pub?.receipts?.[user?.uid]?.teamId;
  if (!s) {
    app.innerHTML = isHost
      ? setup()
      : hero(
          "경매방 준비 중",
          "진행자가 경매방을 생성하면 자동으로 화면이 전환됩니다.",
        );
    return;
  }
  if (role === "team" && !me) {
    app.innerHTML = join(s);
    return;
  }
  const title = isHost
    ? "진행자 대시보드"
    : role === "team"
      ? esc(name(s, me)) + " 대시보드"
      : "2026 충남대 CCC 블라인드 옥션";
  let left = "";
  if (s.phase === "lobby") {
    left =
      hero(
        "경매 시작 대기",
        "가치는 알 수 없으나, 은혜는 측량할 수 없습니다.",
        "WAITING ROOM",
      ) +
      (isHost
        ? hostLobby(s)
        : panel(
            "경매 규칙",
            `팀 예산 ${fmt(s.budget)} CCC · 시작가 ${fmt(s.start)} · 입찰 단위 ${fmt(s.increment)}<p class="sub">낙찰 때만 예산이 차감됩니다.</p>`,
          ));
  } else if (s.phase === "bidding") {
    const l = s.lots[s.index];
    left =
      hero(esc(l.title), esc(l.intro), `LOT ${lotno(s.index)} / 05 · LIVE`) +
      prices(s, me, isHost) +
      hintPanel(s, l, isHost) +
      (isHost
        ? `<section class="section hostsecret"><div class="eyebrow">MC ONLY · 화면 공유 금지</div><h2 style="margin:8px 0">${esc(l.prize)}</h2><p>${esc(l.punch)}</p><p class="sub">${esc(l.terms)}</p></section>`
        : "");
  } else if (s.phase === "sold") {
    const r = s.results.at(-1),
      l = s.lots[s.index];
    left =
      `<div class="reveal"><div class="eyebrow">LOT ${lotno(s.index)} · THE REVEAL</div><div class="winner">${r.teamId ? esc(name(s, r.teamId)) + " 낙찰 · " + fmt(r.amount) + " CCC" : "유찰"}</div><h1>${esc(l.prize)}</h1><p>${esc(l.terms)}</p><div class="punch">${esc(l.punch)}</div></div>` +
      (isHost
        ? button(
            s.index === 4 ? "경매 종료" : "다음 상품 열기",
            "next",
            "primary",
            busy || !connected,
          )
        : '<div class="notice">다음 상품 공개를 기다려 주세요.</div>');
  } else {
    left =
      hero(
        "낙찰은 자유의지,<br>환불은 불가합니다.",
        "경매가 종료되었습니다.",
        "AUCTION COMPLETE",
      ) +
      results(s) +
      (isHost
        ? `<div class="actions">${button("결과 복사", "copy-results", "primary")}${button("새 경매 준비", "reset", "danger", busy || !connected)}</div>`
        : "");
  }
  app.innerHTML = `<div class="topline"><div><div class="eyebrow">${isHost ? "HOST CONTROL" : role === "team" ? "TEAM DASHBOARD" : "LIVE SCREEN"}</div><h2>${title}</h2></div><span class="pill">${s.phase === "lobby" ? "대기 중" : s.phase === "finished" ? "종료" : "진행 중"}</span></div>${isHost && s.phase !== "lobby" && s.phase !== "finished" ? `<div class="row" style="justify-content:flex-end;margin-bottom:10px">${button("테스트/경매 초기화", "reset", "danger small", busy || !connected)}</div>` : ""}${s.index >= 0 ? `<div class="steps">${[0, 1, 2, 3, 4].map((i) => `<div class="step ${i < s.index ? "done" : i === s.index ? "now" : ""}"></div>`).join("")}</div>` : ""}<div class="grid"><div>${left}</div><div>${teams(s, me)}${s.phase !== "finished" ? results(s) : ""}${role !== "screen" ? events(s) : ""}</div></div><div class="footer">CNU CCC · CCC머니는 행사 전용 가상 화폐입니다.</div>`;
  updateTimer();
}
function updateTimer() {
  const t = $("timer"),
    s = host() ? room?.private?.state : pub;
  if (t)
    t.textContent = s?.deadline
      ? Math.max(0, Math.ceil((s.deadline - now()) / 1000)) + "초"
      : "";
}
async function process(command) {
  if (!host() || !connected || !room?.private?.state) return;
  if (busy) {
    if (!command) queued = true;
    return;
  }
  busy = true;
  try {
    const result = await runTransaction(
      path,
      (r) => advance(r, now(), command),
      { applyLocally: false },
    );
    if (command) {
      const c = result.snapshot.val()?.private?.command;
      if (c?.id === command.id && !c.ok) toast(c.message);
    }
  } catch (e) {
    toast("처리 실패: " + error(e));
  } finally {
    busy = false;
    render();
    if (queued) {
      queued = false;
      setTimeout(() => process(), 0);
    }
  }
}
function work() {
  if (!host() || !connected || !room?.private?.state) return;
  const s = room.private.state;
  if (
    Object.keys(room.joinRequests || {}).length ||
    Object.keys(room.bidRequests || {}).length ||
    (s.phase === "bidding" && s.deadline && now() >= s.deadline)
  )
    process();
}
function command(action, payload) {
  if (busy || !connected) {
    toast("이전 요청 처리 중입니다. 잠시 후 다시 눌러주세요.");
    return;
  }
  process({ action, payload, id: Date.now() + "-" + ++localAction });
}
function listen(u) {
  unsubs.forEach((f) => f());
  unsubs = [];
  room = null;
  pub = null;
  loaded = false;
  pending = false;
  requestValue = null;
  notice = "";
  lastReceipt = "";
  user = u;
  render();
  if (!u || role === "home") return;
  if (host()) {
    unsubs.push(
      onValue(
        path,
        (s) => {
          room = s.val();
          pub = room?.public || null;
          loaded = true;
          render();
          work();
        },
        (e) => toast(error(e)),
      ),
    );
  } else if (role !== "admin") {
    unsubs.push(
      onValue(
        ref(db, "auction/public"),
        (s) => {
          pub = s.val();
          if (pub) {
            for (const k of ["teams", "bids", "results", "events"])
              pub[k] = arr(pub[k]);
            const r = pub.receipts?.[u.uid];
            const key = JSON.stringify(r || {});
            if (r && key !== lastReceipt) {
              notice = r.message;
              lastReceipt = key;
              if (role === "team") toast(notice);
            }
          }
          loaded = true;
          render();
        },
        (e) => toast(error(e)),
      ),
    );
    if (role === "team") {
      for (const k of ["joinRequests", "bidRequests"])
        unsubs.push(
          onValue(
            ref(db, `auction/${k}/${u.uid}`),
            (s) => {
              if (!requestValue) requestValue = {};
              requestValue[k] = s.exists();
              pending = Object.values(requestValue).some(Boolean);
              render();
            },
            (e) => toast(error(e)),
          ),
        );
    }
  }
}
async function request(k, data) {
  if (pending || !connected || !user) return;
  pending = true;
  notice = "요청을 전송했습니다. 진행자 처리 대기 중…";
  render();
  try {
    await set(ref(db, `auction/${k}/${user.uid}`), data);
  } catch (e) {
    pending = false;
    notice = "요청 실패: " + error(e);
    toast(notice);
    render();
  }
}
function bid(amount) {
  if (!pub || pending) return;
  const me = pub.receipts?.[user.uid]?.teamId,
    t = pub.teams.find((x) => x.id === me),
    min = minBid(pub);
  if (
    pub.phase !== "bidding" ||
    !t ||
    pub.bids.at(-1)?.teamId === me ||
    !Number.isSafeInteger(amount) ||
    amount < min ||
    amount > t.balance ||
    (amount - pub.start) % pub.increment ||
    (pub.deadline && now() >= pub.deadline)
  ) {
    toast("입찰 금액 또는 현재 상태를 확인하세요.");
    return;
  }
  if (confirm(fmt(amount) + " CCC머니로 입찰할까요?")) {
    manual = "";
    request("bidRequests", { amount, round: pub.round });
  }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("복사했습니다.");
  } catch {
    prompt("아래 내용을 복사하세요.", text);
  }
}
function captureDraft(f) {
  draft = {
    names: f.names.value,
    budget: Number(f.budget.value),
    start: Number(f.start.value),
    increment: Number(f.increment.value),
  };
}
document.addEventListener("input", (e) => {
  if (e.target.form?.id === "setup") captureDraft(e.target.form);
  if (e.target.form?.id === "bid") manual = e.target.value;
  if (e.target.form?.id === "join") joinCode = e.target.value;
});
document.addEventListener("change", async (e) => {
  if (e.target.id === "lotfile") {
    try {
      chosenLots = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(chosenLots) || chosenLots.length !== 5)
        throw Error("상품 5개가 들어 있는 JSON이 필요합니다.");
      $("fileinfo").textContent = "상품 5개 불러오기 완료";
    } catch (e) {
      chosenLots = null;
      toast(error(e));
    }
  }
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    if (f.id === "login") {
      const d = new FormData(f);
      const result = await signInWithEmailAndPassword(
        auth,
        d.get("email"),
        d.get("password"),
      );
      if (result.user.uid !== HOST) {
        await signOut(auth);
        throw Error("진행자 권한이 없는 계정입니다.");
      }
    } else if (f.id === "setup") {
      if (!chosenLots) throw Error("상품권 JSON 파일을 먼저 불러오세요.");
      captureDraft(f);
      const names = draft.names
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean);
      if (draft.budget > 1000000)
        throw Error("예산은 100만 이하로 설정하세요.");
      const pins = {};
      const used = new Set();
      for (let i = 0; i < names.length; i++) {
        let code;
        do {
          code = String(
            100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000),
          );
        } while (used.has(code));
        used.add(code);
        pins["t" + (i + 1)] = code;
      }
      const cfg = { ...draft, names, lots: chosenLots };
      const initial = createRoom(cfg, pins, now());
      busy = true;
      try {
        const r = await runTransaction(
          path,
          (old) => {
            if (old?.private?.state) return undefined;
            const round = Math.max(now(), (old?.generation || 0) + 1);
            return {
              ...initial,
              private: {
                ...initial.private,
                state: { ...initial.private.state, round },
              },
              public: { ...initial.public, round },
            };
          },
          { applyLocally: false },
        );
        if (!r.committed) throw Error("이미 경매방이 있습니다.");
        toast("경매방 생성 완료");
      } finally {
        busy = false;
        render();
      }
    } else if (f.id === "join") {
      joinCode = f.code.value.trim();
      await request("joinRequests", { code: joinCode });
    } else if (f.id === "bid") {
      bid(Number(f.amount.value));
    } else if (f.id === "manual") {
      command("bid", { teamId: f.team.value, amount: Number(f.amount.value) });
    }
  } catch (e) {
    toast(error(e));
  }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-action]");
  if (!b) return;
  const a = b.dataset.action;
  if (a.startsWith("go-")) {
    location.href = link(a.slice(3));
    return;
  }
  if (a === "logout") {
    await signOut(auth);
    location.href = "./";
    return;
  }
  if (a.startsWith("bid-")) {
    bid(Number(a.slice(4)));
    return;
  }
  if (a === "copy-team" || a === "copy-screen") {
    copy(link(a.slice(5)));
    return;
  }
  if (a === "copy-results") {
    const s = room.private.state;
    copy(
      s.results
        .map(
          (r) =>
            `LOT ${lotno(r.index)} ${s.lots[r.index].prize} / ${r.teamId ? name(s, r.teamId) + " " + fmt(r.amount) : "유찰"}`,
        )
        .join("\n") +
        "\n\n" +
        s.teams.map((t) => t.name + " " + fmt(t.balance)).join("\n"),
    );
    return;
  }
  if (!host()) return;
  if (a === "reset") {
    if (!confirm("모든 경매 기록과 팀 등록을 초기화할까요?")) return;
    if (busy || !connected) return;
    busy = true;
    try {
      await runTransaction(
        path,
        (r) => ({
          generation: Math.max(now(), (r?.private?.state?.round || 0) + 1),
        }),
        { applyLocally: false },
      );
      chosenLots = null;
      toast("초기화 완료");
    } catch (e) {
      toast(error(e));
    } finally {
      busy = false;
      render();
    }
    return;
  }
  if (a === "close" && !confirm("현재 입찰 상태로 상품을 확정하고 공개할까요?"))
    return;
  if (a === "start" && !confirm("첫 상품 경매를 시작할까요?")) return;
  command(a);
});
if (role === "screen") document.body.classList.add("screen");
try {
  await setPersistence(auth, browserSessionPersistence);
  onValue(ref(db, ".info/connected"), (s) => {
    connected = !!s.val();
    status();
    render();
    work();
  });
  onValue(ref(db, ".info/serverTimeOffset"), (s) => {
    offset = s.val() || 0;
  });
  onAuthStateChanged(auth, async (u) => {
    if (!u && ["team", "screen"].includes(role)) {
      try {
        await signInAnonymously(auth);
      } catch (e) {
        app.innerHTML = hero("접속 실패", esc(error(e)));
      }
      return;
    }
    listen(u);
  });
} catch (e) {
  app.innerHTML = hero("Firebase 초기화 실패", esc(error(e)));
}
setInterval(() => {
  updateTimer();
  work();
}, 250);
