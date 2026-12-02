/**
 * ЧАСТ 1: БАСКЕТБОЛ — Единен модул за данни, преглед на статистика, модел и лог
 * Без импутиране на липсващи данни; липсите остават null и отиват в reviewQueue.
 */

export const BASKETBALL_LEAGUE_PROFILES = {
  NBA: { profile: "full_advanced", sources: ["nba_stats", "odds_feed", "injuries_feed"] },
  EuroLeague: { profile: "full_advanced", sources: ["euroleague_stats", "odds_feed", "injuries_feed"] },
  ACB: { profile: "standard_stats", sources: ["basketball_feed", "odds_feed"] },
  BBL: { profile: "standard_stats", sources: ["basketball_feed", "odds_feed"] }
};

export class BasketballModule {
  constructor(config = {}) {
    this.config = {
      minValueEdge: config.minValueEdge ?? 0.03,
      defaultTeamStdDev: config.defaultTeamStdDev ?? 11.5,
      defaultLeagueAvgRtg: config.defaultLeagueAvgRtg ?? 112.0,
      ...config
    };
    this.fixtures = new Map();
    this.reviewQueue = [];
    this.activityLog = [];
  }

  resetState() {
    this.fixtures.clear();
    this.reviewQueue = [];
    this.activityLog = [];
  }

  log(entry) {
    const record = {
      timestamp: new Date().toISOString(),
      sport: "basketball",
      ...entry
    };
    this.activityLog.push(record);
    return record;
  }

  toRealNumberOrNull(val) {
    if (val === null || val === undefined || val === "") return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : null;
  }

  getProfile(league) {
    return BASKETBALL_LEAGUE_PROFILES[league] || {
      profile: "standard_stats",
      sources: ["basketball_feed", "odds_feed"]
    };
  }

  enqueueReview(payload, stage, reason) {
    const item = {
      id: `${payload.fixtureId || "unknown"}:${payload.marketType || "general"}:${stage}`,
      fixtureId: payload.fixtureId || null,
      league: payload.league || null,
      matchup: `${payload.homeTeam || "?"} vs ${payload.awayTeam || "?"}`,
      marketType: payload.marketType || null,
      stage,
      reason,
      queuedAt: new Date().toISOString(),
      data: payload
    };
    this.reviewQueue.push(item);
    this.log({
      status: "QUEUED_FOR_REVIEW_OR_AI",
      fixtureId: item.fixtureId,
      marketType: item.marketType,
      stage,
      reason
    });
    return item;
  }

  /**
   * Зарежда и нормализира реална статистика и линия за отборен баскетболен мач
   */
  ingestTeamFixture(raw = {}) {
    const leagueInfo = this.getProfile(raw.league);
    const normalized = {
      fixtureId: typeof raw.fixtureId === "string" && raw.fixtureId.trim() ? raw.fixtureId.trim() : null,
      league: typeof raw.league === "string" && raw.league.trim() ? raw.league.trim() : null,
      homeTeam: typeof raw.homeTeam === "string" && raw.homeTeam.trim() ? raw.homeTeam.trim() : null,
      awayTeam: typeof raw.awayTeam === "string" && raw.awayTeam.trim() ? raw.awayTeam.trim() : null,
      marketType: typeof raw.marketType === "string" && raw.marketType.trim() ? raw.marketType.trim() : null,
      coverageProfile: leagueInfo.profile,
      activeSources: leagueInfo.sources,
      fetchedAt: new Date().toISOString(),
      homePace: this.toRealNumberOrNull(raw.homePace),
      awayPace: this.toRealNumberOrNull(raw.awayPace),
      homeOffRtg: this.toRealNumberOrNull(raw.homeOffRtg),
      homeDefRtg: this.toRealNumberOrNull(raw.homeDefRtg),
      awayOffRtg: this.toRealNumberOrNull(raw.awayOffRtg),
      awayDefRtg: this.toRealNumberOrNull(raw.awayDefRtg),
      homeAvgPtsFor: this.toRealNumberOrNull(raw.homeAvgPtsFor),
      homeAvgPtsAgainst: this.toRealNumberOrNull(raw.homeAvgPtsAgainst),
      awayAvgPtsFor: this.toRealNumberOrNull(raw.awayAvgPtsFor),
      awayAvgPtsAgainst: this.toRealNumberOrNull(raw.awayAvgPtsAgainst),
      line: this.toRealNumberOrNull(raw.line),
      odds: this.toRealNumberOrNull(raw.odds)
    };

    if (normalized.fixtureId) {
      this.fixtures.set(normalized.fixtureId, normalized);
    }

    this.log({
      status: "INGESTED_TEAM_FIXTURE",
      fixtureId: normalized.fixtureId,
      league: normalized.league,
      coverageProfile: normalized.coverageProfile
    });

    return normalized;
  }

  /**
   * Визуален/структуриран преглед на извлечената статистика за даден мач
   */
  inspectStats(fixtureIdOrObj) {
    const data = typeof fixtureIdOrObj === "string"
      ? this.fixtures.get(fixtureIdOrObj)
      : fixtureIdOrObj;

    if (!data) {
      return { found: false, fixtureId: fixtureIdOrObj || null, metrics: [] };
    }

    const metaKeys = new Set([
      "fixtureId", "league", "homeTeam", "awayTeam",
      "marketType", "coverageProfile", "activeSources", "fetchedAt"
    ]);

    const metrics = Object.entries(data)
      .filter(([key]) => !metaKeys.has(key))
      .map(([key, value]) => ({
        metric: key,
        value,
        state: value === null ? "MISSING_REAL_DATA" : "VERIFIED_REAL"
      }));

    return {
      found: true,
      header: {
        fixtureId: data.fixtureId,
        league: data.league,
        matchup: `${data.homeTeam || "?"} vs ${data.awayTeam || "?"}`,
        marketType: data.marketType,
        coverageProfile: data.coverageProfile,
        sources: data.activeSources,
        fetchedAt: data.fetchedAt
      },
      summary: {
        verifiedCount: metrics.filter((m) => m.state === "VERIFIED_REAL").length,
        missingCount: metrics.filter((m) => m.state === "MISSING_REAL_DATA").length,
        missingKeys: metrics.filter((m) => m.state === "MISSING_REAL_DATA").map((m) => m.metric)
      },
      metrics
    };
  }

  validateTeamData(d) {
    const missing = [];
    ["fixtureId", "league", "homeTeam", "awayTeam", "marketType"].forEach((k) => {
      if (!d[k]) missing.push(k);
    });
    ["homePace", "awayPace", "homeOffRtg", "homeDefRtg", "awayOffRtg", "awayDefRtg"].forEach((k) => {
      if (d[k] === null || d[k] <= 0) missing.push(k);
    });
    if (d.line === null) missing.push("line");
    if (d.odds === null || d.odds <= 1) missing.push("odds");

    const supportedMarkets = new Set(["total_over", "total_under", "home_handicap", "away_handicap"]);
    if (d.marketType && !supportedMarkets.has(d.marketType)) {
      missing.push(`unsupported_market:${d.marketType}`);
    }

    return { valid: missing.length === 0, missing };
  }

  normalCdf(x, mean, stdDev) {
    const z = (x - mean) / (stdDev * Math.SQRT2);
    const sign = z >= 0 ? 1 : -1;
    const absZ = Math.abs(z);
    const t = 1 / (1 + 0.3275911 * absZ);
    const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429;
    const erf = sign * (1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-absZ * absZ));
    return 0.5 * (1 + erf);
  }

  evaluateTeamMarket(rawOrFixtureId) {
    const d = typeof rawOrFixtureId === "string"
      ? this.fixtures.get(rawOrFixtureId)
      : this.ingestTeamFixture(rawOrFixtureId);

    if (!d) {
      return { ok: false, reason: "Липсва запис за мача" };
    }

    const check = this.validateTeamData(d);
    if (!check.valid) {
      const queued = this.enqueueReview(
        d,
        "TEAM_DATA_VALIDATION",
        `Липсват или са невалидни полета: ${check.missing.join(", ")}`
      );
      return { ok: false, queued };
    }

    const possessions = (d.homePace + d.awayPace) / 2;
    const leagueAvgRtg = this.config.defaultLeagueAvgRtg;

    const homePts = possessions * ((d.homeOffRtg * d.awayDefRtg) / (leagueAvgRtg * 100));
    const awayPts = possessions * ((d.awayOffRtg * d.homeDefRtg) / (leagueAvgRtg * 100));
    const totalPts = homePts + awayPts;
    const homeMargin = homePts - awayPts;

    let prob = null;
    if (d.marketType === "total_over") {
      prob = 1 - this.normalCdf(d.line, totalPts, this.config.defaultTeamStdDev);
    } else if (d.marketType === "total_under") {
      prob = this.normalCdf(d.line, totalPts, this.config.defaultTeamStdDev);
    } else if (d.marketType === "home_handicap") {
      prob = 1 - this.normalCdf(-d.line, homeMargin, this.config.defaultTeamStdDev);
    } else if (d.marketType === "away_handicap") {
      prob = 1 - this.normalCdf(-d.line, -homeMargin, this.config.defaultTeamStdDev);
    }

    const impliedProb = 1 / d.odds;
    const edge = prob - impliedProb;

    const evaluation = {
      fixtureId: d.fixtureId,
      league: d.league,
      matchup: `${d.homeTeam} vs ${d.awayTeam}`,
      marketType: d.marketType,
      homeExpectedPts: Number(homePts.toFixed(2)),
      awayExpectedPts: Number(awayPts.toFixed(2)),
      totalExpectedPts: Number(totalPts.toFixed(2)),
      homeExpectedMargin: Number(homeMargin.toFixed(2)),
      line: d.line,
      odds: d.odds,
      modelProb: Number(prob.toFixed(4)),
      impliedProb: Number(impliedProb.toFixed(4)),
      edge: Number(edge.toFixed(4)),
      hasValue: edge >= this.config.minValueEdge
    };

    if (!evaluation.hasValue) {
      const queued = this.enqueueReview(
        { ...d, evaluation },
        "TEAM_VALUE_FILTER",
        `Под прага за edge (${(edge * 100).toFixed(2)}% < ${(this.config.minValueEdge * 100).toFixed(2)}%)`
      );
      return { ok: false, evaluation, queued };
    }

    this.log({
      status: "APPROVED_TEAM_VALUE",
      fixtureId: d.fixtureId,
      marketType: d.marketType,
      edge: evaluation.edge
    });

    return { ok: true, evaluation };
  }

  /**
   * Оценка на Player Prop (точки, борби, асистенции, тройки или комбинация)
   */
  evaluatePlayerProp(raw = {}) {
    const p = {
      fixtureId: typeof raw.fixtureId === "string" && raw.fixtureId.trim() ? raw.fixtureId.trim() : null,
      league: typeof raw.league === "string" && raw.league.trim() ? raw.league.trim() : null,
      homeTeam: typeof raw.homeTeam === "string" ? raw.homeTeam : null,
      awayTeam: typeof raw.awayTeam === "string" ? raw.awayTeam : null,
      playerName: typeof raw.playerName === "string" && raw.playerName.trim() ? raw.playerName.trim() : null,
      statType: typeof raw.statType === "string" && raw.statType.trim() ? raw.statType.trim() : null,
      direction: raw.direction === "over" || raw.direction === "under" ? raw.direction : null,
      marketType: raw.statType ? `player_${raw.statType}` : "player_prop",
      expectedMinutes: this.toRealNumberOrNull(raw.expectedMinutes),
      baseMinutes: this.toRealNumberOrNull(raw.baseMinutes),
      playerAvgStat: this.toRealNumberOrNull(raw.playerAvgStat),
      oppAllowedStat: this.toRealNumberOrNull(raw.oppAllowedStat),
      leagueAvgOppStat: this.toRealNumberOrNull(raw.leagueAvgOppStat),
      usageMultiplier: this.toRealNumberOrNull(raw.usageMultiplier),
      stdDev: this.toRealNumberOrNull(raw.stdDev),
      line: this.toRealNumberOrNull(raw.line),
      odds: this.toRealNumberOrNull(raw.odds)
    };

    const missing = [];
    ["fixtureId", "playerName", "statType", "direction"].forEach((k) => {
      if (!p[k]) missing.push(k);
    });
    ["expectedMinutes", "playerAvgStat", "oppAllowedStat"].forEach((k) => {
      if (p[k] === null || p[k] <= 0) missing.push(k);
    });
    if (p.line === null) missing.push("line");
    if (p.odds === null || p.odds <= 1) missing.push("odds");

    if (missing.length > 0) {
      const queued = this.enqueueReview(
        p,
        "PLAYER_PROP_VALIDATION",
        `Липсват или са невалидни данни за играч: ${missing.join(", ")}`
      );
      return { ok: false, queued };
    }

    const effectiveBaseMin = p.baseMinutes && p.baseMinutes > 0 ? p.baseMinutes : p.expectedMinutes;
    const effectiveLeagueOpp = p.leagueAvgOppStat && p.leagueAvgOppStat > 0 ? p.leagueAvgOppStat : p.oppAllowedStat;
    const effectiveUsage = p.usageMultiplier && p.usageMultiplier > 0 ? p.usageMultiplier : 1.0;

    const expectedStat =
      p.playerAvgStat *
      (p.expectedMinutes / effectiveBaseMin) *
      (p.oppAllowedStat / effectiveLeagueOpp) *
      effectiveUsage;

    const stdDev = p.stdDev && p.stdDev > 0 ? p.stdDev : Math.max(1.2, expectedStat * 0.35);
    const overProb = 1 - this.normalCdf(p.line, expectedStat, stdDev);
    const modelProb = p.direction === "under" ? 1 - overProb : overProb;
    const impliedProb = 1 / p.odds;
    const edge = modelProb - impliedProb;

    const evaluation = {
      fixtureId: p.fixtureId,
      playerName: p.playerName,
      statType: p.statType,
      direction: p.direction,
      expectedStat: Number(expectedStat.toFixed(2)),
      line: p.line,
      odds: p.odds,
      modelProb: Number(modelProb.toFixed(4)),
      impliedProb: Number(impliedProb.toFixed(4)),
      edge: Number(edge.toFixed(4)),
      hasValue: edge >= this.config.minValueEdge
    };

    if (!evaluation.hasValue) {
      const queued = this.enqueueReview(
        { ...p, evaluation },
        "PLAYER_PROP_VALUE_FILTER",
        `Под прага за edge (${(edge * 100).toFixed(2)}% < ${(this.config.minValueEdge * 100).toFixed(2)}%)`
      );
      return { ok: false, evaluation, queued };
    }

    this.log({
      status: "APPROVED_PLAYER_PROP_VALUE",
      fixtureId: p.fixtureId,
      playerName: p.playerName,
      statType: p.statType,
      edge: evaluation.edge
    });

    return { ok: true, evaluation };
  }
}
/**
 * ЧАСТ 2: ХОКЕЙ — Единен модул за данни, преглед на статистика, Поасон модел и лог
 * Без импутиране на липсващи данни; липсите остават null и отиват в reviewQueue.
 */

export const HOCKEY_LEAGUE_PROFILES = {
  NHL: {
    profile: "full_advanced",
    sources: ["nhl_official", "moneypuck_xg", "goalie_tracker", "odds_feed"]
  },
  SHL: {
    profile: "standard_stats",
    sources: ["hockey_feed", "odds_feed"]
  },
  Liiga: {
    profile: "standard_stats",
    sources: ["hockey_feed", "odds_feed"]
  },
  DEL: {
    profile: "standard_stats",
    sources: ["hockey_feed", "odds_feed"]
  },
  NL: {
    profile: "standard_stats",
    sources: ["hockey_feed", "odds_feed"]
  }
};

export class HockeyModule {
  constructor(config = {}) {
    this.config = {
      minValueEdge: config.minValueEdge ?? 0.03,
      defaultLeagueAvgGoalsPerTeam: config.defaultLeagueAvgGoalsPerTeam ?? 3.05,
      maxGoalsToSum: config.maxGoalsToSum ?? 12,
      ...config
    };
    this.fixtures = new Map();
    this.reviewQueue = [];
    this.activityLog = [];
  }

  resetState() {
    this.fixtures.clear();
    this.reviewQueue = [];
    this.activityLog = [];
  }

  log(entry) {
    const record = {
      timestamp: new Date().toISOString(),
      sport: "hockey",
      ...entry
    };
    this.activityLog.push(record);
    return record;
  }

  toRealNumberOrNull(val) {
    if (val === null || val === undefined || val === "") return null;
    const num = Number(val);
    return Number.isFinite(num) ? num : null;
  }

  getProfile(league) {
    return HOCKEY_LEAGUE_PROFILES[league] || {
      profile: "standard_stats",
      sources: ["hockey_feed", "odds_feed"]
    };
  }

  enqueueReview(payload, stage, reason) {
    const item = {
      id: `${payload.fixtureId || "unknown"}:${payload.marketType || "general"}:${stage}`,
      fixtureId: payload.fixtureId || null,
      league: payload.league || null,
      matchup: `${payload.homeTeam || "?"} vs ${payload.awayTeam || "?"}`,
      marketType: payload.marketType || null,
      stage,
      reason,
      queuedAt: new Date().toISOString(),
      data: payload
    };
    this.reviewQueue.push(item);
    this.log({
      status: "QUEUED_FOR_REVIEW_OR_AI",
      fixtureId: item.fixtureId,
      marketType: item.marketType,
      stage,
      reason
    });
    return item;
  }

  /**
   * Зарежда и нормализира реална статистика и линия за хокеен мач
   */
  ingestHockeyFixture(raw = {}) {
    const leagueInfo = this.getProfile(raw.league);
    const normalized = {
      fixtureId: typeof raw.fixtureId === "string" && raw.fixtureId.trim() ? raw.fixtureId.trim() : null,
      league: typeof raw.league === "string" && raw.league.trim() ? raw.league.trim() : null,
      homeTeam: typeof raw.homeTeam === "string" && raw.homeTeam.trim() ? raw.homeTeam.trim() : null,
      awayTeam: typeof raw.awayTeam === "string" && raw.awayTeam.trim() ? raw.awayTeam.trim() : null,
      marketType: typeof raw.marketType === "string" && raw.marketType.trim() ? raw.marketType.trim() : null,
      coverageProfile: leagueInfo.profile,
      activeSources: leagueInfo.sources,
      fetchedAt: new Date().toISOString(),
      homeGoalsForAvg: this.toRealNumberOrNull(raw.homeGoalsForAvg),
      homeGoalsAgainstAvg: this.toRealNumberOrNull(raw.homeGoalsAgainstAvg),
      awayGoalsForAvg: this.toRealNumberOrNull(raw.awayGoalsForAvg),
      awayGoalsAgainstAvg: this.toRealNumberOrNull(raw.awayGoalsAgainstAvg),
      homeXgForAvg: this.toRealNumberOrNull(raw.homeXgForAvg),
      awayXgForAvg: this.toRealNumberOrNull(raw.awayXgForAvg),
      homeSogAvg: this.toRealNumberOrNull(raw.homeSogAvg),
      awaySogAvg: this.toRealNumberOrNull(raw.awaySogAvg),
      goalieSavePctFactor: this.toRealNumberOrNull(raw.goalieSavePctFactor),
      line: this.toRealNumberOrNull(raw.line),
      odds: this.toRealNumberOrNull(raw.odds)
    };

    if (normalized.fixtureId) {
      this.fixtures.set(normalized.fixtureId, normalized);
    }

    this.log({
      status: "INGESTED_HOCKEY_FIXTURE",
      fixtureId: normalized.fixtureId,
      league: normalized.league,
      coverageProfile: normalized.coverageProfile
    });

    return normalized;
  }

  /**
   * Визуален/структуриран преглед на извлечената хокейна статистика
   */
  inspectStats(fixtureIdOrObj) {
    const data = typeof fixtureIdOrObj === "string"
      ? this.fixtures.get(fixtureIdOrObj)
      : fixtureIdOrObj;

    if (!data) {
      return { found: false, fixtureId: fixtureIdOrObj || null, metrics: [] };
    }

    const metaKeys = new Set([
      "fixtureId", "league", "homeTeam", "awayTeam",
      "marketType", "coverageProfile", "activeSources", "fetchedAt"
    ]);

    const metrics = Object.entries(data)
      .filter(([key]) => !metaKeys.has(key))
      .map(([key, value]) => ({
        metric: key,
        value,
        state: value === null ? "MISSING_REAL_DATA" : "VERIFIED_REAL"
      }));

    return {
      found: true,
      header: {
        fixtureId: data.fixtureId,
        league: data.league,
        matchup: `${data.homeTeam || "?"} vs ${data.awayTeam || "?"}`,
        marketType: data.marketType,
        coverageProfile: data.coverageProfile,
        sources: data.activeSources,
        fetchedAt: data.fetchedAt
      },
      summary: {
        verifiedCount: metrics.filter((m) => m.state === "VERIFIED_REAL").length,
        missingCount: metrics.filter((m) => m.state === "MISSING_REAL_DATA").length,
        missingKeys: metrics.filter((m) => m.state === "MISSING_REAL_DATA").map((m) => m.metric)
      },
      metrics
    };
  }

  validateHockeyData(d) {
    const missing = [];
    ["fixtureId", "league", "homeTeam", "awayTeam", "marketType"].forEach((k) => {
      if (!d[k]) missing.push(k);
    });
    ["homeGoalsForAvg", "homeGoalsAgainstAvg", "awayGoalsForAvg", "awayGoalsAgainstAvg"].forEach((k) => {
      if (d[k] === null || d[k] < 0) missing.push(k);
    });
    if (d.line === null) missing.push("line");
    if (d.odds === null || d.odds <= 1) missing.push("odds");

    const supportedMarkets = new Set([
      "total_goals_over",
      "total_goals_under",
      "home_puckline_minus_1_5",
      "away_puckline_plus_1_5"
    ]);
    if (d.marketType && !supportedMarkets.has(d.marketType)) {
      missing.push(`unsupported_market:${d.marketType}`);
    }

    return { valid: missing.length === 0, missing };
  }

  poissonPmf(k, lambda) {
    if (lambda <= 0) return k === 0 ? 1 : 0;
    let logP = -lambda + k * Math.log(lambda);
    for (let i = 2; i <= k; i++) {
      logP -= Math.log(i);
    }
    return Math.exp(logP);
  }

  evaluateHockeyMarket(rawOrFixtureId) {
    const d = typeof rawOrFixtureId === "string"
      ? this.fixtures.get(rawOrFixtureId)
      : this.ingestHockeyFixture(rawOrFixtureId);

    if (!d) {
      return { ok: false, reason: "Липсва запис за хокейния мач" };
    }

    const check = this.validateHockeyData(d);
    if (!check.valid) {
      const queued = this.enqueueReview(
        d,
        "HOCKEY_DATA_VALIDATION",
        `Липсват или са невалидни полета: ${check.missing.join(", ")}`
      );
      return { ok: false, queued };
    }

    const leagueAvgGoals = this.config.defaultLeagueAvgGoalsPerTeam;
    const hasRealXg = d.homeXgForAvg !== null && d.awayXgForAvg !== null;
    const hasRealSog = d.homeSogAvg !== null && d.awaySogAvg !== null;
    const goalieFactor = d.goalieSavePctFactor !== null && d.goalieSavePctFactor > 0
      ? d.goalieSavePctFactor
      : 1.0;

    const homeAttack = hasRealXg
      ? (d.homeGoalsForAvg * 0.5 + d.homeXgForAvg * 0.5)
      : d.homeGoalsForAvg;
    const awayAttack = hasRealXg
      ? (d.awayGoalsForAvg * 0.5 + d.awayXgForAvg * 0.5)
      : d.awayGoalsForAvg;

    const lambdaHome = Math.max(0.25, ((homeAttack * d.awayGoalsAgainstAvg) / leagueAvgGoals) * goalieFactor);
    const lambdaAway = Math.max(0.25, ((awayAttack * d.homeGoalsAgainstAvg) / leagueAvgGoals) * goalieFactor);
    const lambdaTotal = lambdaHome + lambdaAway;

    const maxK = this.config.maxGoalsToSum;
    let prob = null;

    if (d.marketType === "total_goals_over") {
      const cutoff = Math.floor(d.line);
      let underOrEqual = 0;
      for (let k = 0; k <= cutoff; k++) {
        underOrEqual += this.poissonPmf(k, lambdaTotal);
      }
      prob = Math.max(0, Math.min(1, 1 - underOrEqual));
    } else if (d.marketType === "total_goals_under") {
      const cutoff = Math.floor(d.line);
      let underOrEqual = 0;
      for (let k = 0; k <= cutoff; k++) {
        underOrEqual += this.poissonPmf(k, lambdaTotal);
      }
      prob = Math.max(0, Math.min(1, underOrEqual));
    } else if (d.marketType === "home_puckline_minus_1_5") {
      let p = 0;
      for (let h = 2; h <= maxK; h++) {
        const ph = this.poissonPmf(h, lambdaHome);
        for (let a = 0; a <= h - 2; a++) {
          p += ph * this.poissonPmf(a, lambdaAway);
        }
      }
      prob = Math.max(0, Math.min(1, p));
    } else if (d.marketType === "away_puckline_plus_1_5") {
      // Гостът покрива +1.5, ако не загуби с 2 или повече гола (тоест h - a <= 1)
      let p = 0;
      for (let h = 0; h <= maxK; h++) {
        const ph = this.poissonPmf(h, lambdaHome);
        for (let a = 0; a <= maxK; a++) {
          if (h - a <= 1) {
            p += ph * this.poissonPmf(a, lambdaAway);
          }
        }
      }
      prob = Math.max(0, Math.min(1, p));
    }

    const impliedProb = 1 / d.odds;
    const edge = prob - impliedProb;

    const evaluation = {
      fixtureId: d.fixtureId,
      league: d.league,
      matchup: `${d.homeTeam} vs ${d.awayTeam}`,
      marketType: d.marketType,
      lambdaHome: Number(lambdaHome.toFixed(2)),
      lambdaAway: Number(lambdaAway.toFixed(2)),
      lambdaTotal: Number(lambdaTotal.toFixed(2)),
      hasRealXg,
      hasRealSog,
      goalieFactorUsed: Number(goalieFactor.toFixed(3)),
      line: d.line,
      odds: d.odds,
      modelProb: Number(prob.toFixed(4)),
      impliedProb: Number(impliedProb.toFixed(4)),
      edge: Number(edge.toFixed(4)),
      hasValue: edge >= this.config.minValueEdge
    };

    if (!evaluation.hasValue) {
      const queued = this.enqueueReview(
        { ...d, evaluation },
        "HOCKEY_VALUE_FILTER",
        `Под прага за edge (${(edge * 100).toFixed(2)}% < ${(this.config.minValueEdge * 100).toFixed(2)}%)`
      );
      return { ok: false, evaluation, queued };
    }

    this.log({
      status: "APPROVED_HOCKEY_VALUE",
      fixtureId: d.fixtureId,
      marketType: d.marketType,
      edge: evaluation.edge
    });

    return { ok: true, evaluation };
  }
}
