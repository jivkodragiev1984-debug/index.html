<!DOCTYPE html>
<html lang="bg">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>SniperSport — Баскетбол и Хокей (Тест)</title>
  <style>
    :root {
      --bg: #0f141c;
      --panel: #171f2b;
      --panel-2: #1e293b;
      --text: #e6edf3;
      --muted: #9fb0c3;
      --accent: #38bdf8;
      --ok: #22c55e;
      --warn: #f59e0b;
      --bad: #ef4444;
      --border: #2b394d;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      padding: 16px;
    }

    .app {
      max-width: 980px;
      margin: 0 auto;
    }

    .topbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px 16px;
      margin-bottom: 14px;
    }

    .title {
      font-size: 18px;
      font-weight: 700;
    }

    .sub {
      font-size: 12px;
      color: var(--muted);
    }

    .tabs {
      display: flex;
      gap: 8px;
    }

    button {
      background: var(--panel-2);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 8px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    button.active {
      background: var(--accent);
      color: #07131d;
      border-color: var(--accent);
    }

    button.primary {
      background: #16a34a;
      border-color: #16a34a;
      color: #fff;
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 12px;
      margin-bottom: 14px;
    }

    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 14px;
      margin-bottom: 14px;
    }

    .card h3 {
      margin: 0 0 10px 0;
      font-size: 15px;
    }

    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
    }

    .ok { background: rgba(34, 197, 94, 0.16); color: #86efac; }
    .warn { background: rgba(245, 158, 11, 0.16); color: #fcd34d; }
    .bad { background: rgba(239, 68, 68, 0.16); color: #fca5a5; }

    pre {
      margin: 0;
      padding: 12px;
      background: #0b0f16;
      border: 1px solid var(--border);
      border-radius: 8px;
      font-size: 12px;
      line-height: 1.45;
      overflow-x: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }
  </style>
</head>
<body>
  <div class="app">
    <div class="topbar">
      <div>
        <div class="title">SniperSport — Баскетбол &amp; Хокей</div>
        <div class="sub">Бранч: <strong>Basketball</strong> · Файл: <strong>Basketball-v1.js</strong> · Без импутиране на липси</div>
      </div>
      <div class="tabs">
        <button id="tab-basketball" class="active" type="button">Баскетбол</button>
        <button id="tab-hockey" type="button">Хокей</button>
        <button id="btn-rerun" class="primary" type="button">Пусни тест отново</button>
      </div>
    </div>

    <div id="status-banner" class="card">
      <h3>Статус на проверката</h3>
      <div id="status-text" class="sub">Зареждане на модулите...</div>
    </div>

    <div class="grid">
      <div class="card">
        <h3>Оценка на пазара</h3>
        <pre id="out-eval">Изчакване...</pre>
      </div>
      <div class="card">
        <h3>inspectStats (VERIFIED / MISSING)</h3>
        <pre id="out-stats">Изчакване...</pre>
      </div>
    </div>

    <div class="grid">
      <div class="card">
        <h3>reviewQueue</h3>
        <pre id="out-queue">Изчакване...</pre>
      </div>
      <div class="card">
        <h3>activityLog</h3>
        <pre id="out-log">Изчакване...</pre>
      </div>
    </div>
  </div>

  <script type="module">
    const MODULE_URL =
      "https://raw.githubusercontent.com/jivkodragiev1984-debug/SniperSport/Basketball/Basketball-v1.js?ts=" +
      Date.now();

    let activeSport = "basketball";
    let stateData = null;

    const statusText = document.getElementById("status-text");
    const outEval = document.getElementById("out-eval");
    const outStats = document.getElementById("out-stats");
    const outQueue = document.getElementById("out-queue");
    const outLog = document.getElementById("out-log");

    const tabBball = document.getElementById("tab-basketball");
    const tabHockey = document.getElementById("tab-hockey");
    const btnRerun = document.getElementById("btn-rerun");

    function render() {
      if (!stateData) return;

      tabBball.classList.toggle("active", activeSport === "basketball");
      tabHockey.classList.toggle("active", activeSport === "hockey");

      const current = stateData[activeSport];
      if (!current) {
        statusText.innerHTML = `<span class="badge warn">ЛИПСВА МОДУЛ</span> Класът за ${activeSport} не е намерен в Basketball-v1.js.`;
        outEval.textContent = "Няма данни";
        outStats.textContent = "Няма данни";
        outQueue.textContent = "Няма данни";
        outLog.textContent = "Няма данни";
        return;
      }

      statusText.innerHTML =
        `<span class="badge ok">ЗАРЕДЕНО</span> Активен спорт: <strong>${activeSport.toUpperCase()}</strong> · ` +
        `В reviewQueue: <strong>${current.reviewQueue.length}</strong> · Записи в лога: <strong>${current.activityLog.length}</strong>`;

      outEval.textContent = JSON.stringify(current.evaluations, null, 2);
      outStats.textContent = JSON.stringify(current.stats, null, 2);
      outQueue.textContent = JSON.stringify(current.reviewQueue, null, 2);
      outLog.textContent = JSON.stringify(current.activityLog, null, 2);
    }

    async function runTests() {
      statusText.textContent = "Изпълнение на тестовете...";
      try {
        const mod = await import(MODULE_URL);

        let basketballResult = null;
        if (typeof mod.BasketballModule === "function") {
          const bball = new mod.BasketballModule({ minValueEdge: 0.03 });

          const bValid = bball.evaluateTeamMarket({
            fixtureId: "bball-1",
            league: "NBA",
            homeTeam: "Boston Celtics",
            awayTeam: "Miami Heat",
            marketType: "total_over",
            homePace: 99.5,
            awayPace: 97.2,
            homeOffRtg: 118.4,
            homeDefRtg: 110.2,
            awayOffRtg: 113.1,
            awayDefRtg: 112.8,
            line: 218.5,
            odds: 1.95
          });

          const bMissing = bball.evaluateTeamMarket({
            fixtureId: "bball-2",
            league: "ACB",
            homeTeam: "Real Madrid",
            awayTeam: "Barcelona",
            marketType: "total_over",
            homePace: null,
            awayPace: "",
            homeOffRtg: 115.0,
            homeDefRtg: null,
            awayOffRtg: 114.0,
            awayDefRtg: 109.0,
            line: 162.5,
            odds: 1.90
          });

          basketballResult = {
            evaluations: { valid: bValid, missing: bMissing },
            stats: {
              bball1: bball.inspectStats("bball-1"),
              bball2: bball.inspectStats("bball-2")
            },
            reviewQueue: bball.reviewQueue,
            activityLog: bball.activityLog
          };
        }

        let hockeyResult = null;
        if (typeof mod.HockeyModule === "function") {
          const hockey = new mod.HockeyModule({ minValueEdge: 0.03 });

          const hValid = hockey.evaluateHockeyMarket({
            fixtureId: "hockey-1",
            league: "NHL",
            homeTeam: "Toronto Maple Leafs",
            awayTeam: "Montreal Canadiens",
            marketType: "total_goals_over",
            homeGoalsForAvg: 3.45,
            homeGoalsAgainstAvg: 2.85,
            awayGoalsForAvg: 2.95,
            awayGoalsAgainstAvg: 3.30,
            homeXgForAvg: 3.38,
            awayXgForAvg: 2.88,
            homeSogAvg: null,
            awaySogAvg: null,
            goalieSavePctFactor: null,
            line: 5.5,
            odds: 1.92
          });

          const hMissing = hockey.evaluateHockeyMarket({
            fixtureId: "hockey-2",
            league: "SHL",
            homeTeam: "Färjestad",
            awayTeam: "Skellefteå",
            marketType: "total_goals_over",
            homeGoalsForAvg: 3.10,
            homeGoalsAgainstAvg: null,
            awayGoalsForAvg: 2.75,
            awayGoalsAgainstAvg: 2.90,
            line: 5.5,
            odds: 1.88
          });

          hockeyResult = {
            evaluations: { valid: hValid, missing: hMissing },
            stats: {
              hockey1: hockey.inspectStats("hockey-1"),
              hockey2: hockey.inspectStats("hockey-2")
            },
            reviewQueue: hockey.reviewQueue,
            activityLog: hockey.activityLog
          };
        }

        stateData = {
          basketball: basketballResult,
          hockey: hockeyResult
        };

        render();
      } catch (err) {
        statusText.innerHTML = `<span class="badge bad">ГРЕШКА</span> ${err.message}`;
        outEval.textContent = err.stack || String(err);
      }
    }

    tabBball.addEventListener("click", () => {
      activeSport = "basketball";
      render();
    });

    tabHockey.addEventListener("click", () => {
      activeSport = "hockey";
      render();
    });

    btnRerun.addEventListener("click", runTests);

    runTests();
  </script>
</body>
</html>
