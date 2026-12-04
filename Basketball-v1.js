/**
 * SniperSport — Модули за Баскетбол и Хокей
 * Без импутиране на липсващи данни; липсите остават null и отиват в reviewQueue.
 */

export const BASKETBALL_LEAGUE_PROFILES = {
  NBA: {
    profile: "full_advanced",
    sources: ["nba_stats", "odds_feed", "injuries_feed"]
  },
  EuroLeague: {
    profile: "standard_stats",
    sources: ["euroleague_feed", "odds_feed"]
  },
  ACB: {
    profile: "standard_stats",
    sources: ["acb_feed", "odds_feed"]
  }
};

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

function toRealNumberOrNull(val) {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalCdf(x, mean = 0, stdDev = 1) {
  if (!Number.isFinite(stdDev) || stdDev <= 0) return null;
  const z = (x - mean) / (stdDev * Math.SQRT2);
  const sign = z >= 0 ? 1 : -1;
  const absZ = Math.abs(z);
  const t = 1 / (1 + 0.3275911 * absZ);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const erf =
    1 -
    (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t) *
      Math.exp(-absZ * absZ);
  return 0.5 * (1 + sign * erf);
}

function poissonPmf(k, lambda) {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let logP = -lambda + k * Math.log(lambda);
  for (let i = 2; i <= k; i++) {
    logP -= Math.log(i);
  }
  return Math.exp(logP);
}

export class BasketballModule {
  constructor(config = {}) {
    this.config = {
      minValueEdge: config.minValueEdge ?? 0.03,
      defaultTotalStdDev: config.defaultTotalStdDev ?? 13.5,
      defaultSpreadStdDev: config.defaultSpreadStdDev ?? 11.5,
      defaultPropStdDev: config.defaultPropStdDev ?? 5.5,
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
      homePace: toRealNumberOrNull(raw.homePace),
      awayPace: toRealNumberOrNull(raw.awayPace),
      homeOffRtg: toRealNumberOrNull(raw.homeOffRtg),
      homeDefRtg: toRealNumberOrNull(raw.homeDefRtg),
      awayOffRtg: toRealNumberOrNull(raw.awayOffRtg),
      awayDefRtg: toRealNumberOrNull(raw.awayDefRtg),
      playerAvgPoints: toRealNumberOrNull(raw.playerAvgPoints),
      playerMinutesAvg: toRealNumberOrNull(raw.playerMinutesAvg),
      line: toRealNumberOrNull(raw.line),
      odds: toRealNumberOrNull(raw.odds)
    };

    if (normalized.fixtureId) {
      this.fixtures.set(normalized.fixtureId, normalized);
    }

    this.log({
      status: "INGESTED_BASKETBALL_FIXTURE",
      fixtureId: normalized.fixtureId,
      league: normalized.league,
      coverageProfile: normalized.coverageProfile
    });

    return normalized;
  }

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

    const supported = new Set(["total_over", "total_under", "home_spread", "away_spread"]);
    if (d.marketType && !supported.has(d.marketType)) {
      missing.push(`unsupported_market:${d.marketType}`);
    }

    return { valid: missing.length === 0, missing };
  }

  evaluateTeamMarket(rawOrFixtureId) {
    const d = typeof rawOrFixtureId === "string"
      ? this.fixtures.get(rawOrFixtureId)
      : this.ingestTeamFixture(rawOrFixtureId);

    if (!d) {
      return { ok: false, reason: "Липсва запис за баскетболния мач" };
    }

    const check = this.validateTeamData(d);
    if (!check.valid) {
      const queued = this.enqueueReview(
        d,
        "BASKETBALL_DATA_VALIDATION",
        `Липсват или са невалидни полета: ${check.missing.join(", ")}`
      );
      return { ok: false, queued };
    }

    const expectedPossessions = (d.homePace + d.awayPace) / 2;
    const homeExpectedPts = expectedPossessions * ((d.homeOffRtg * d.awayDefRtg) / 10000);
    const awayExpectedPts = expectedPossessions * ((d.awayOffRtg * d.homeDefRtg) / 10000);
    const totalExpectedPts = homeExpectedPts + awayExpectedPts;
    const marginExpected = homeExpectedPts - awayExpectedPts;

    let prob = null;
    let projection = null;
    let stdDev = null;

    if (d.marketType === "total_over") {
      projection = totalExpectedPts;
      stdDev = this.config.defaultTotalStdDev;
      prob = 1 - normalCdf(d.line, projection, stdDev);
    } else if (d.marketType === "total_under") {
      projection = totalExpectedPts;
      stdDev = this.config.defaultTotalStdDev;
      prob = normalCdf(d.line, projection, stdDev);
    } else if (d.marketType === "home_spread") {
      projection = marginExpected;
      stdDev = this.config.defaultSpreadStdDev;
      prob = 1 - normalCdf(-d.line, projection, stdDev);
    } else if (d.marketType === "away_spread") {
      projection = -marginExpected;
      stdDev = this.config.defaultSpreadStdDev;
      prob = 1 - normalCdf(-d.line, projection, stdDev);
    }

    prob = Math.max(0, Math.min(1, prob));
    const impliedProb = 1 / d.odds;
    const edge = prob - impliedProb;

    const evaluation = {
      fixtureId: d.fixtureId,
      league: d.league,
      matchup: `${d.homeTeam} vs ${d.awayTeam}`,
      marketType: d.marketType,
      expectedPossessions: Number(expectedPossessions.toFixed(2)),
      homeExpectedPts: Number(homeExpectedPts.toFixed(2)),
      awayExpectedPts: Number(awayExpectedPts.toFixed(2)),
      projection: Number(projection.toFixed(2)),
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
        "BASKETBALL_VALUE_FILTER",
        `Под прага за edge (${(edge * 100).toFixed(2)}% < ${(this.config.minValueEdge * 100).toFixed(2)}%)`
      );
      return { ok: false, evaluation, queued };
    }

    this.log({
      status: "APPROVED_BASKETBALL_VALUE",
      fixtureId: d.fixtureId,
      marketType: d.marketType,
      edge: evaluation.edge
    });

    return { ok: true, evaluation };
  }

  evaluatePlayerProp(rawOrFixtureId) {
    const d = typeof rawOrFixtureId === "string"
      ? this.fixtures.get(rawOrFixtureId)
      : this.ingestTeamFixture(rawOrFixtureId);

    if (!d) {
      return { ok: false, reason: "Липсва запис за играча/мача" };
    }

    const missing = [];
    if (!d.fixtureId) missing.push("fixtureId");
    if (!d.marketType) missing.push("marketType");
    if (d.playerAvgPoints === null || d.playerAvgPoints < 0) missing.push("playerAvgPoints");
    if (d.playerMinutesAvg === null || d.playerMinutesAvg <= 0) missing.push("playerMinutesAvg");
    if (d.line === null) missing.push("line");
    if (d.odds === null || d.odds <= 1) missing.push("odds");

    if (missing.length > 0) {
      const queued = this.enqueueReview(
        d,
        "PLAYER_PROP_DATA_VALIDATION",
        `Липсват или са невалидни полета за проп: ${missing.join(", ")}`
      );
      return { ok: false, queued };
    }

    const projection = d.playerAvgPoints;
    const stdDev = this.config.defaultPropStdDev;
    const prob =
      d.marketType === "player_points_under"
        ? normalCdf(d.line, projection, stdDev)
        : 1 - normalCdf(d.line, projection, stdDev);

    const impliedProb = 1 / d.odds;
    const edge = prob - impliedProb;

    const evaluation = {
      fixtureId: d.fixtureId,
      matchup: `${d.homeTeam || "?"} vs ${d.awayTeam || "?"}`,
      marketType: d.marketType,
      projection: Number(projection.toFixed(2)),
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
        "PLAYER_PROP_VALUE_FILTER",
        `Под прага за edge (${(edge * 100).toFixed(2)}% < ${(this.config.minValueEdge * 100).toFixed(2)}%)`
      );
      return { ok: false, evaluation, queued };
    }

    this.log({
      status: "APPROVED_PLAYER_PROP_VALUE",
      fixtureId: d.fixtureId,
      marketType: d.marketType,
      edge: evaluation.edge
    });

    return { ok: true, evaluation };
  }
}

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
      homeGoalsForAvg: toRealNumberOrNull(raw.homeGoalsForAvg),
      homeGoalsAgainstAvg: toRealNumberOrNull(raw.homeGoalsAgainstAvg),
      awayGoalsForAvg: toRealNumberOrNull(raw.awayGoalsForAvg),
      awayGoalsAgainstAvg: toRealNumberOrNull(raw.awayGoalsAgainstAvg),
      homeXgForAvg: toRealNumberOrNull(raw.homeXgForAvg),
      awayXgForAvg: toRealNumberOrNull(raw.awayXgForAvg),
      homeSogAvg: toRealNumberOrNull(raw.homeSogAvg),
      awaySogAvg: toRealNumberOrNull(raw.awaySogAvg),
      goalieSavePctFactor: toRealNumberOrNull(raw.goalieSavePctFactor),
      line: toRealNumberOrNull(raw.line),
      odds: toRealNumberOrNull(raw.odds)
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
      ? d.homeGoalsForAvg * 0.5 + d.homeXgForAvg * 0.5
      : d.homeGoalsForAvg;
    const awayAttack = hasRealXg
      ? d.awayGoalsForAvg * 0.5 + d.awayXgForAvg * 0.5
      : d.awayGoalsForAvg;

    const lambdaHome = Math.max(
      0.25,
      ((homeAttack * d.awayGoalsAgainstAvg) / leagueAvgGoals) * goalieFactor
    );
    const lambdaAway = Math.max(
      0.25,
      ((awayAttack * d.homeGoalsAgainstAvg) / leagueAvgGoals) * goalieFactor
    );
    const lambdaTotal = lambdaHome + lambdaAway;

    const maxK = this.config.maxGoalsToSum;
    let prob = null;

    if (d.marketType === "total_goals_over") {
      const cutoff = Math.floor(d.line);
      let underOrEqual = 0;
      for (let k = 0; k <= cutoff; k++) {
        underOrEqual += poissonPmf(k, lambdaTotal);
      }
      prob = Math.max(0, Math.min(1, 1 - underOrEqual));
    } else if (d.marketType === "total_goals_under") {
      const cutoff = Math.floor(d.line);
      let underOrEqual = 0;
      for (let k = 0; k <= cutoff; k++) {
        underOrEqual += poissonPmf(k, lambdaTotal);
      }
      prob = Math.max(0, Math.min(1, underOrEqual));
    } else if (d.marketType === "home_puckline_minus_1_5") {
      let p = 0;
      for (let h = 2; h <= maxK; h++) {
        const ph = poissonPmf(h, lambdaHome);
        for (let a = 0; a <= h - 2; a++) {
          p += ph * poissonPmf(a, lambdaAway);
        }
      }
      prob = Math.max(0, Math.min(1, p));
    } else if (d.marketType === "away_puckline_plus_1_5") {
      let p = 0;
      for (let h = 0; h <= maxK; h++) {
        const ph = poissonPmf(h, lambdaHome);
        for (let a = 0; a <= maxK; a++) {
          if (h - a <= 1) {
            p += ph * poissonPmf(a, lambdaAway);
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
