export class SniperSportAdapter {
  constructor({ basketballModule, hockeyModule, sharedReviewQueue = [], sharedLog = [] }) {
    this.basketball = basketballModule || null;
    this.hockey = hockeyModule || null;
    this.reviewQueue = sharedReviewQueue;
    this.activityLog = sharedLog;
  }

  normalizeSport(rawSport) {
    const s = String(rawSport || "").trim().toLowerCase();
    if (s === "basketball" || s === "bball" || s === "basket") return "basketball";
    if (s === "hockey" || s === "ice_hockey" || s === "nhl") return "hockey";
    return s || "unknown";
  }

  syncQueues(sourceModule, sport) {
    if (!sourceModule) return;

    if (Array.isArray(sourceModule.reviewQueue)) {
      for (const item of sourceModule.reviewQueue) {
        const exists = this.reviewQueue.some(
          (existing) =>
            existing.fixtureId === item.fixtureId &&
            existing.marketType === item.marketType &&
            existing.reason === item.reason
        );
        if (!exists) {
          this.reviewQueue.push({ ...item, sport });
        }
      }
    }

    if (Array.isArray(sourceModule.activityLog)) {
      for (const entry of sourceModule.activityLog) {
        const exists = this.activityLog.some(
          (existing) =>
            existing.timestamp === entry.timestamp &&
            existing.fixtureId === entry.fixtureId &&
            existing.status === entry.status
        );
        if (!exists) {
          this.activityLog.push({ ...entry, sport });
        }
      }
    }
  }

  evaluateFixture(rawFixture) {
    const sport = this.normalizeSport(rawFixture?.sport);

    if (sport === "basketball") {
      if (!this.basketball) {
        const missingMod = {
          ok: false,
          sport,
          fixtureId: rawFixture?.fixtureId ?? null,
          reason: "BasketballModule не е инициализиран"
        };
        this.reviewQueue.push(missingMod);
        return missingMod;
      }

      const marketType = rawFixture?.marketType || "total_over";
      const result = String(marketType).startsWith("player_points_")
        ? this.basketball.evaluatePlayerProp(rawFixture)
        : this.basketball.evaluateTeamMarket(rawFixture);

      this.syncQueues(this.basketball, "basketball");
      return { sport, ...result };
    }

    if (sport === "hockey") {
      if (!this.hockey) {
        const missingMod = {
          ok: false,
          sport,
          fixtureId: rawFixture?.fixtureId ?? null,
          reason: "HockeyModule не е инициализиран"
        };
        this.reviewQueue.push(missingMod);
        return missingMod;
      }

      const result = this.hockey.evaluateHockeyMarket(rawFixture);
      this.syncQueues(this.hockey, "hockey");
      return { sport, ...result };
    }

    const unsupported = {
      ok: false,
      sport,
      fixtureId: rawFixture?.fixtureId ?? null,
      reason: `Неподдържан спорт в адаптера: ${sport}`
    };
    this.reviewQueue.push(unsupported);
    return unsupported;
  }

  evaluateBatch(fixtures = []) {
    if (!Array.isArray(fixtures)) return [];
    return fixtures.map((fx) => this.evaluateFixture(fx));
  }
}
