const GLib = imports.gi.GLib;
const Soup = imports.gi.Soup;

const Config = imports.misc.config;
const [major] = Config.PACKAGE_VERSION.split(".");
const SHELL_VER = Number.parseInt(major);
const HTTP_OK = SHELL_VER <= 42 ? Soup.KnownStatusCode.OK : Soup.Status.OK;

function warn(message) {
  console.warn(message);
}

const STATUS = {
  TBD: "0",
  SCHEDULED: "1",
  IN_PROGRESS: "2",
  FINAL: "3",
  FORFEIT: "4",
  CANCELLED: "5",
  POSTPONED: "6",
  DELAYED: "7",
  SUSPENDED: "8",
  FORFEIT_HOME: "9",
  FORFEIT_AWAY: "10",
  RAIN_DELAY: "17",
  BEGIN_PERIOD: "21",
  END_PERIOD: "22",
  HALFTIME: "23",
  OVERTIME: "24",
  FIRST_HALF: "25",
  SECOND_HALF: "26",
  ABANDONED: "27",
  FULLTIME: "28",
  RESCHEDULED: "29",
  START_LIST: "30",
  INTERMEDIATE: "31",
  UNOFFICIAL: "32",
  MEDAL_OFFICIAL: "33",
  GROUPINGS_OFFICIAL: "34",
  PLAY_COMPELTE: "35",
  OFFICIAL_EVENT_SHORTENED: "36",
  CORRECTED_RESULT: "37",
  RETIRED: "38",
  BYE: "39",
  WALKOVER: "40",
  VOID: "41",
  PRELIMINARY: "42",
  GOLDEN_TIME: "43",
  SHOOTOUT: "44",
  FINAL_SCORE_AFTER_EXTRA_TIME: "45",
  FINAL_SCORE_AFTER_GOLDEN_GOAL: "46",
  FINAL_SCORE_AFTER_PENALTIES: "47",
  END_EXTRA_TIME: "48",
  EXTRA_TIME_HALF_TIME: "49",
  FIXTURE_NO_LIVE_COVERAGE: "50",
  FINAL_SCORE_ABANDONED: "51",
};

const TSN_STATUS = {
  IN_PROGRESS: 2,
  PERIOD_OVER: 3,
  FINAL: 4,
  POSTPONED: 5,
  DELAYED: 6,
  SUSPENDED: 7,
  CANCELLED: 9,
};

const F1_NEXT_WINDOW_MS = 48 * 60 * 60 * 1000;

const F1_SESSION_TYPES = {
  FP1: { name: "FP1", limit: 5 },
  FP2: { name: "FP2", limit: 5 },
  FP3: { name: "FP3", limit: 5 },
  Qual: { name: "Qualifying", limit: 10 },
  SS: { name: "Sprint Qualifying", limit: 10 },
  SR: { name: "Sprint", limit: 10 },
  Race: { name: "Race", limit: 10 },
};

var ColosseumClient = class ColosseumClient {
  constructor(constants, settings, cancellable) {
    this._cancellable = cancellable;
    this.session = new Soup.Session();
    this.session.user_agent = constants.USER_AGENT;
    this.session.timeout = 30;
    this.dateFmt = new Intl.DateTimeFormat("en", {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
      timeZone: "Etc/UTC",
    });

    let locale = new Intl.DateTimeFormat();
    this.timeFmt = new Intl.DateTimeFormat(
      locale.resolvedOptions().locale === "en-US" ? "en-US" : "en-GB",
      {
        hour: "numeric",
        minute: "numeric",
      },
    );

    this.dayFmt = new Intl.DateTimeFormat(
      locale.resolvedOptions().locale,
      {
        weekday: "short",
      },
    );

    this.BASE_API_URL = "https://site.api.espn.com/apis/site/v2/sports/";
    this.BASE_TSN_API_URL =
      "https://next-gen.sports.bellmedia.ca/v2/schedule/sports/";
    this.API_URLS = {
      "ATP": [this.BASE_API_URL + "tennis/atp/scoreboard"],
      BRA1: [this.BASE_API_URL + "soccer/bra.1/scoreboard"],
      Bund: [this.BASE_API_URL + "soccer/ger.1/scoreboard"],
      Bund2: [this.BASE_API_URL + "soccer/ger.2/scoreboard"],
      "CONCACAF Gold Cup": [
        this.BASE_API_URL + "soccer/concacaf.gold/scoreboard",
        this.BASE_API_URL + "soccer/concacaf.gold_qual/scoreboard",
      ],
      "Copa America": [
        this.BASE_API_URL + "soccer/conmebol.america/scoreboard",
      ],
      "CONMEBOL Libertadores": [
        this.BASE_API_URL + "soccer/conmebol.libertadores/scoreboard",
      ],
      "Copa do Brasil": [
        this.BASE_API_URL + "soccer/bra.copa_do_brazil/scoreboard",
      ],
      "English League Championship": [
        this.BASE_API_URL + "soccer/eng.2/scoreboard",
      ],
      "English League One": [this.BASE_API_URL + "soccer/eng.3/scoreboard"],
      EPL: [this.BASE_API_URL + "soccer/eng.1/scoreboard"],
      ISR: [this.BASE_API_URL + "soccer/isr.1/scoreboard"],
      "FA Cup": [this.BASE_API_URL + "soccer/eng.fa/scoreboard"],
      "FIFA World Cup": [this.BASE_API_URL + "soccer/fifa.world/scoreboard"],
      LaLiga: [this.BASE_API_URL + "soccer/esp.1/scoreboard"],
      "Leagues Cup": [
        this.BASE_API_URL + "soccer/concacaf.leagues.cup/scoreboard",
      ],
      "Ligue 1": [this.BASE_API_URL + "soccer/fra.1/scoreboard"],
      MLB: [this.BASE_API_URL + "baseball/mlb/scoreboard"],
      MLS: [this.BASE_API_URL + "soccer/usa.1/scoreboard"],
      NBA: [this.BASE_API_URL + "basketball/nba/scoreboard"],
      NCAAF: [this.BASE_API_URL + "football/college-football/scoreboard"],
      NCAAM: [
        this.BASE_API_URL + "basketball/mens-college-basketball/scoreboard",
      ],
      NCAAW: [
        this.BASE_API_URL + "basketball/womens-college-basketball/scoreboard",
      ],
      NFL: [this.BASE_API_URL + "football/nfl/scoreboard"],
      NHL: [this.BASE_API_URL + "hockey/nhl/scoreboard"],
      F1: [this.BASE_API_URL + "racing/f1/scoreboard"],
      "Serie A": [this.BASE_API_URL + "soccer/ita.1/scoreboard"],
      UCL: [this.BASE_API_URL + "soccer/uefa.champions/scoreboard"],
      "UEFA Champions League": [
        this.BASE_API_URL + "soccer/uefa.champions/scoreboard",
        this.BASE_API_URL + "soccer/uefa.champions_qual/scoreboard",
      ],
      "UEFA Europa Conference League": [
        this.BASE_API_URL + "soccer/uefa.europa.conf/scoreboard",
        this.BASE_API_URL + "soccer/uefa.europa.conf_qual/scoreboard",
      ],
      "UEFA Europa League": [
        this.BASE_API_URL + "soccer/uefa.europa/scoreboard",
        this.BASE_API_URL + "soccer/uefa.europa_qual/scoreboard",
      ],
      "UEFA European Championship": [
        this.BASE_API_URL + "soccer/uefa.euro/scoreboard",
        this.BASE_API_URL + "soccer/uefa.euroq/scoreboard",
      ],
      "UEFA Women's Champions League": [
        this.BASE_API_URL + "soccer/uefa.wchampions/scoreboard",
      ],
      WNBA: [this.BASE_API_URL + "basketball/wnba/scoreboard"],
      "WTA": [this.BASE_API_URL + "tennis/wta/scoreboard"],
    };
    this.TSN_API_URLS = {
      PWHL: this.BASE_TSN_API_URL + "hockey/leagues/pwhl",
    };

    this._CONSTANTS = constants;
    this._leagues = Object.keys(this._CONSTANTS.PREF_LEAGUES);
    this._tournaments = Object.keys(this._CONSTANTS.PREF_TOURNAMENTS);
    this._settings = settings;

    if (SHELL_VER >= 43) {
      this._decoder = new TextDecoder();
    }
  }

  getLeagueScoreboard(league, scoreboardDate, cacheBuster) {
    if (!this.API_URLS[league] && !this.TSN_API_URLS[league]) {
      warn(`colosseum: no API URL configured for league "${league}"`);
      return Promise.resolve([]);
    }

    let date = scoreboardDate ? this.getDate(scoreboardDate) : null;
    let urls;
    if (this._isPwhl(league)) {
      let dateISO = this.getDateISO(scoreboardDate);
      urls = [
        `${this.TSN_API_URLS[league]}?brand=tsn` +
          `&grouping=${dateISO}&lang=en&nbDaysOrWeeksToShow=1` +
          `&_=${cacheBuster}`,
      ];
    } else {
      urls = this.API_URLS[league].map(
        (l) =>
          `${l}?limit=1000${date ? `&dates=${date}` : ""}&${cacheBuster}`,
      );
    }

    let requests = [];

    for (let i = 0; i < urls.length; i++) {
      let message = Soup.Message.new("GET", urls[i]);

      if (!message) {
        warn(`colosseum: failed to build request for URL "${urls[i]}"`);
        continue;
      }

      message.request_headers.replace(
        "Accept",
        "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      );
      message.request_headers.replace("Accept-Language", "en-US,en;q=0.5");

      requests.push(
        new Promise((resolve) => {
          if (SHELL_VER <= 42) {
            this.session.queue_message(message, () => {
              try {
                if (message.status_code === HTTP_OK) {
                  resolve(JSON.parse(message.response_body.data));
                } else {
                  warn(
                    `colosseum: request to "${urls[i]}" failed with status ${message.status_code}`,
                  );
                  resolve([]);
                }
              } catch (e) {
                warn(`colosseum: request to "${urls[i]}" failed: ${e}`);
                resolve([]);
              }
            });
          } else {
            this.session.send_and_read_async(
              message,
              GLib.PRIORITY_DEFAULT,
              this._cancellable,
              function (session, res) {
                try {
                  let data = session.send_and_read_finish(res);

                  if (
                    !data ||
                    message.status_code !== HTTP_OK
                  ) {
                    warn(
                      `colosseum: request to "${urls[i]}" failed with status ${message.status_code}`,
                    );
                    resolve([]);
                    return;
                  }

                  resolve(JSON.parse(this._decoder.decode(data.toArray())));
                } catch (e) {
                  warn(`colosseum: request to "${urls[i]}" failed: ${e}`);
                  resolve([]);
                }
              }.bind(this),
            );
          }
        }),
      );
    }

    return Promise.all(requests);
  }

  async getScores() {
    let events = [];

    let leagues = this.getEnabledLeagues();
    let tournaments = this.getEnabledTournaments();
    let followOnlyMode = this.isFollowOnlyEnabled();

    for (let i = 0; i < leagues.length; i++) {
      let l = {
        league: leagues[i],
        games: [],
        following: [],
      };

      let followedTeams = this.getFollowedTeams(leagues[i]);
      let scoreboardDate = this.getScoreboardDate(l.league);

      let data = await this.getLeagueScoreboard(
        l.league,
        scoreboardDate,
        scoreboardDate.getTime(),
      );

      let scoreboardEvents = this.getScoreboardEvents(
        l.league,
        data,
        scoreboardDate,
      );

      if (this._CONSTANTS.isF1League(l.league)) {
        let sessions = [];

        for (let k = 0; k < scoreboardEvents.length; k++) {
          sessions = sessions.concat(
            this.parseF1Event(scoreboardEvents[k]),
          );
        }

        if (!sessions.length) {
          let upcoming = await this.getLeagueScoreboard(
            l.league,
            null,
            scoreboardDate.getTime(),
          );
          let next = this.getF1NextSession(l.league, upcoming);

          if (next) {
            sessions.push(next);
          }
        }

        l.games = l.games.concat(sessions);
      } else {
        let parsedEvents = [];

        for (let k = 0; k < scoreboardEvents.length; k++) {
          let e = this._isPwhl(l.league)
            ? this.parsePwhlEvent(scoreboardEvents[k])
            : this.parseEvent(scoreboardEvents[k]);

          if (e) {
            parsedEvents.push(e);
          }
        }

        for (let m = 0; m < parsedEvents.length; m++) {
          let e = parsedEvents[m];

          let isFollowedTeam = [e.home.id, e.away.id].some(
            (t) => followedTeams.indexOf(t) >= 0,
          );

          if (followOnlyMode) {
            if (isFollowedTeam) l.games.push(e);
          } else {
            l.games.push(e);
          }

          if (isFollowedTeam && e.live) {
            let homeName = this._isPwhl(l.league)
              ? e.home.teamShort || e.home.teamAbbr
              : e.home.teamAbbr;
            let awayName = this._isPwhl(l.league)
              ? e.away.teamShort || e.away.teamAbbr
              : e.away.teamAbbr;

            l.following.push(
              `${homeName}  ${e.home.score} - ${e.away.score}  ${awayName} [${e.meta}]`,
            );
          }
        }
      }

      l.games = this.sortGamesByLive(l.games, l.league);

      if (l.games.length) {
        events.push(l);
      }
    }

    for (let i = 0; i < tournaments.length; i++) {
      let l = {
        league: tournaments[i],
        games: [],
        following: [],
      };

      let scoreboardDate = this.getScoreboardDate(l.league);
      let date = this.getDate(scoreboardDate);

      let data = await this.getLeagueScoreboard(
        l.league,
        scoreboardDate,
        scoreboardDate.getTime(),
      );

      for (let j = 0; j < data.length; j++) {
        let events = data[j] && data[j].events ? data[j].events : [];

        for (let k = 0; k < events.length; k++) {
          if (this._isTennis(l.league)) {
            // tennis scoreboards return whole tournaments; flatten to matches
            let matches = this.parseTennisEvent(
              events[k],
              date,
              l.league === "ATP" ? "mens-singles" : "womens-singles",
            );
            for (let m = 0; m < matches.length; m++) {
              l.games.push(matches[m]);
            }
          } else {
            let e = this.parseEvent(events[k]);

            if (e) {
              l.games.push(e);
            }
          }
        }
      }

      l.games = this.sortGamesByLive(l.games, l.league);

      if (l.games.length) {
        events.push(l);
      }
    }

    return events;
  }

  getDate(date) {
    let parts = this.dateFmt.format(date).split("/");
    return parts[2] + parts[0] + parts[1];
  }

  getDateISO(date) {
    let parts = this.dateFmt.format(date).split("/");
    return parts[2] + "-" + parts[0] + "-" + parts[1];
  }

  _usesCurrentUtcDate(league) {
    return this._CONSTANTS.isF1League(league) || this._isTennis(league);
  }

  getScoreboardDate(league) {
    let date = new Date();

    if (this._usesCurrentUtcDate(league)) {
      return date;
    }

    // Keep the previous day's slate visible for late North American games.
    if (date.getUTCHours() < 7) {
      date.setUTCDate(date.getUTCDate() - 1);
    }

    return date;
  }

  getScoreboardEvents(league, data, scoreboardDate) {
    let events = [];

    for (let i = 0; i < data.length; i++) {
      if (this._isPwhl(league)) {
        let dateISO = this.getDateISO(scoreboardDate);
        // `grouping` is not an exact-date filter: when the requested day has
        // no games TSN returns the next scheduled date. Match the response key
        // exactly so future games are not shown on today's scoreboard.
        let day = data[i] && data[i][dateISO] ? data[i][dateISO] : [];

        for (let j = 0; j < day.length; j++) {
          if (day[j] && day[j].event) {
            events.push(day[j]);
          }
        }
      } else {
        let scoreboardEvents = data[i] && data[i].events ? data[i].events : [];
        events = events.concat(scoreboardEvents);
      }
    }

    return events;
  }

  sortGamesByLive(games, league) {
    if (this._CONSTANTS.isF1League(league)) {
      return this.sortF1Sessions(games);
    }

    let live = [];
    let rest = [];

    for (let i = 0; i < games.length; i++) {
      if (games[i].live) {
        live.push(games[i]);
      } else {
        rest.push(games[i]);
      }
    }

    // live games first, everything else in the original (ESPN) order
    return live.concat(rest);
  }

  sortF1Sessions(sessions) {
    let live = [];
    let upcoming = [];
    let complete = [];

    for (let i = 0; i < sessions.length; i++) {
      if (sessions[i].live) {
        live.push(sessions[i]);
      } else if (sessions[i].isComplete) {
        complete.push(sessions[i]);
      } else {
        upcoming.push(sessions[i]);
      }
    }

    upcoming.sort((a, b) => new Date(a.date) - new Date(b.date));
    complete.sort((a, b) => new Date(b.date) - new Date(a.date));

    if (!live.length && !complete.length && upcoming.length) {
      upcoming[0].next = true;
      return [upcoming[0]];
    }

    let visible = live;

    if (complete.length) {
      visible.push(complete[0]);
    }

    visible = visible.concat(upcoming.slice(0, 1));

    for (let i = 0; i < visible.length; i++) {
      let session = visible[i];
      let limit = this._f1DriverLimit(session);

      if (session.drivers.length > limit) {
        session.drivers = session.drivers.slice(0, limit);
      }
    }

    return visible;
  }

  _f1DriverLimit(session) {
    if (session.live) {
      return session.drivers.length;
    }

    let type = F1_SESSION_TYPES[session.sessionAbbr];
    return type ? type.limit : 10;
  }

  // On non-race days the date-filtered F1 scoreboard is empty. ESPN returns
  // the next race when the date filter is omitted. Surface it only once the
  // event's first session is within 48 hours, as a single "Next: ..." entry.
  getF1NextSession(league, data) {
    let events = this.getScoreboardEvents(league, data, null);
    let now = Date.now();
    let horizon = now + F1_NEXT_WINDOW_MS;

    for (let i = 0; i < events.length; i++) {
      let sessions = this.parseF1Event(events[i]);

      if (!sessions.length) {
        continue;
      }

      let firstStart = Infinity;

      for (let j = 0; j < sessions.length; j++) {
        let start = sessions[j].date
          ? new Date(sessions[j].date).getTime()
          : NaN;

        if (!isNaN(start) && start < firstStart) {
          firstStart = start;
        }
      }

      if (
        !isFinite(firstStart) ||
        firstStart <= now ||
        firstStart > horizon
      ) {
        continue;
      }

      let next = null;
      let nextStart = Infinity;

      for (let j = 0; j < sessions.length; j++) {
        let start = sessions[j].date
          ? new Date(sessions[j].date).getTime()
          : NaN;

        if (!isNaN(start) && start > now && start < nextStart) {
          next = sessions[j];
          nextStart = start;
        }
      }

      if (next) {
        next.next = true;
        return next;
      }
    }

    return null;
  }

  _formatEventTime(dateStr) {
    let date = dateStr ? new Date(dateStr) : null;

    if (!date || isNaN(date.getTime())) {
      return null;
    }

    return this.timeFmt.format(date);
  }

  _formatF1SessionTime(dateStr) {
    let date = dateStr ? new Date(dateStr) : null;

    if (!date || isNaN(date.getTime())) {
      return null;
    }

    return `${this.dayFmt.format(date)} ${this.timeFmt.format(date)}`;
  }

  parseEvent(evt) {
    if (
      !evt ||
      !evt.status ||
      !evt.status.type ||
      !evt.competitions ||
      !evt.competitions[0] ||
      !evt.competitions[0].competitors
    ) {
      return null;
    }

    let home = evt.competitions[0].competitors.find(
      (c) => c.homeAway === "home",
    );
    let away = evt.competitions[0].competitors.find(
      (c) => c.homeAway === "away",
    );

    if (!home || !away) {
      return null;
    }

    // Two-legged ties (Copa do Brasil, Libertadores, UCL playoffs) carry a
    // `leg` marker. Surface it so a first-leg score is not read as the final
    // result. Kept to `n/of` because `.meta` is a fixed 90px popup column.
    let leg = evt.competitions[0].leg;
    let totalLegs = evt.competitions[0].series
      ? evt.competitions[0].series.totalCompetitions
      : null;

    // Shootout scores only exist when the tie was decided on penalties.
    let shootout = home.shootoutScore != null && away.shootoutScore != null;

    let event = {};

    let gameLink = (evt.links || []).filter(
      (l) => l.text === "Gamecast" || l.text === "Summary",
    )[0];

    event.live = false;
    event.link = gameLink ? gameLink.href : null;
    event.isComplete = evt.status.type.completed;
    event.home = {};
    event.home.id = home.id;
    event.home.team = home.team.shortDisplayName;
    event.home.teamAbbr = home.team.abbreviation;
    event.home.score = home.score;
    event.home.isWinner = "winner" in home ? home.winner : false;
    event.home.isLoser =
      "winner" in home ? (home.winner === false ? true : false) : false;

    event.away = {};
    event.away.id = away.id;
    event.away.team = away.team.shortDisplayName;
    event.away.teamAbbr = away.team.abbreviation;
    event.away.score = away.score;
    event.away.isWinner = "winner" in away ? away.winner : false;
    event.away.isLoser =
      "winner" in away ? (away.winner === false ? true : false) : false;

    if (
      evt.status.type.id === STATUS.SCHEDULED ||
      evt.status.type.id === STATUS.DELAYED ||
      evt.status.type.id === STATUS.RAIN_DELAY
    ) {
      event.home.score = "";
      event.away.score = "";
      event.meta =
        this._formatEventTime(evt.date) || evt.status.type.shortDetail || "";
    } else if (
      evt.status.type.id === STATUS.FINAL ||
      evt.status.type.id === STATUS.FINAL_SCORE_ABANDONED ||
      evt.status.type.id === STATUS.FINAL_SCORE_AFTER_PENALTIES ||
      evt.status.type.id === STATUS.FINAL_SCORE_AFTER_EXTRA_TIME ||
      evt.status.type.id === STATUS.FINAL_SCORE_AFTER_GOLDEN_GOAL ||
      evt.status.type.id === STATUS.WALKOVER
    ) {
      // A flat "Final" hid how the tie ended. ESPN's shortDetail already
      // says `AET` / `FT-Pens` / `Final`, so use it; it omits the shootout
      // scoreline though, which is the part worth showing.
      if (shootout) {
        event.meta = `Pens ${home.shootoutScore}-${away.shootoutScore}`;
      } else {
        event.meta = evt.status.type.shortDetail || "Final";
      }
    } else if (
      evt.status.type.id === STATUS.IN_PROGRESS ||
      evt.status.type.id === STATUS.BEGIN_PERIOD ||
      evt.status.type.id === STATUS.END_PERIOD ||
      evt.status.type.id === STATUS.HALFTIME ||
      evt.status.type.id === STATUS.OVERTIME ||
      evt.status.type.id === STATUS.FIRST_HALF ||
      evt.status.type.id === STATUS.SECOND_HALF ||
      evt.status.type.id === STATUS.SHOOTOUT ||
      evt.status.type.id === STATUS.GOLDEN_TIME ||
      evt.status.type.id === STATUS.INTERMEDIATE ||
      evt.status.type.id === STATUS.EXTRA_TIME_HALF_TIME ||
      evt.status.type.id === STATUS.FIXTURE_NO_LIVE_COVERAGE
    ) {
      event.live = true;
      event.meta = evt.status.type.shortDetail || "";
    } else if (evt.status.type.id === STATUS.POSTPONED) {
      event.isComplete = true;
      event.meta = "Post";
    } else if (evt.status.type.id === STATUS.SUSPENDED) {
      event.isComplete = true;
      event.meta = "Susp";
    } else {
      event.home.score = event.isComplete ? home.score : "";
      event.away.score = event.isComplete ? away.score : "";
      event.meta = evt.status.type.shortDetail || "";
    }

    // Skipped when a shootout decided it: `Pens 12-11 · 2/2` overflows the
    // 90px `.meta` column, and the scoreline is the more useful of the two.
    if (leg && leg.value && !shootout) {
      let marker = totalLegs ? `${leg.value}/${totalLegs}` : `leg ${leg.value}`;

      event.meta = event.meta ? `${event.meta} · ${marker}` : marker;
    }

    return event;
  }

  _formatTsnDate(dateStr) {
    if (!dateStr) {
      return null;
    }

    if (/Z$|[+-]\d\d:?\d\d$/.test(dateStr)) {
      return dateStr;
    }

    return dateStr + "Z";
  }

  _parsePwhlCompetitor(competitor, isDecided) {
    let location = competitor.location || "";
    let name = competitor.name || "";
    let team = "";
    let teamShort = "";
    let teams =
      this._CONSTANTS && this._CONSTANTS.SPORTS
        ? this._CONSTANTS.SPORTS.PWHL || []
        : [];

    for (let i = 0; i < teams.length; i++) {
      if (String(teams[i].id) === String(competitor.competitorId)) {
        team = teams[i].name;
        teamShort = teams[i].short || "";
        break;
      }
    }

    if (!team) {
      team =
        location && name && name !== location
          ? `${location} ${name}`
          : location || name || "TBD";
    }

    if (!teamShort) {
      teamShort = name && name !== location ? name : team;
    }

    return {
      id: String(competitor.competitorId),
      team: team,
      teamShort: teamShort,
      teamAbbr: competitor.shortName || "",
      score: competitor.score == null ? "" : String(competitor.score),
      isWinner: isDecided && competitor.hasWon === true,
      isLoser: isDecided && competitor.hasWon === false,
    };
  }

  parsePwhlEvent(item) {
    let evt = item && item.event ? item.event : item;

    if (!evt || !evt.top || !evt.bottom) {
      return null;
    }

    let eventId = item && item.event ? item.eventId : null;
    let link = null;
    if (evt.seoIdentifier && eventId != null) {
      link = `https://www.tsn.ca/pwhl/event/${evt.seoIdentifier}/${eventId}/`;
    }

    let statusId = evt.statusId;
    let statusText = (evt.status || "").toLowerCase();
    let isFinal =
      statusId === TSN_STATUS.FINAL || statusText.indexOf("final") >= 0;
    let isLive =
      statusId === TSN_STATUS.IN_PROGRESS ||
      statusId === TSN_STATUS.PERIOD_OVER;
    let isPostponed =
      statusId === TSN_STATUS.POSTPONED ||
      statusText.indexOf("postponed") >= 0;
    let isCancelled =
      statusId === TSN_STATUS.CANCELLED || statusText.indexOf("cancel") >= 0;
    let isSuspended =
      statusId === TSN_STATUS.SUSPENDED ||
      statusText.indexOf("suspend") >= 0;
    let isDelayed =
      statusId === TSN_STATUS.DELAYED || statusText.indexOf("delay") >= 0;

    // TSN's top/bottom order is just its listing order; the payload does not
    // reliably identify home/away. Keep top as the first rendered row.
    let home = this._parsePwhlCompetitor(evt.top, isFinal);
    let away = this._parsePwhlCompetitor(evt.bottom, isFinal);

    if (!isFinal && !isLive) {
      home.score = "";
      away.score = "";
    }

    let meta;
    if (isFinal) {
      meta = "Final";
    } else if (isLive) {
      // TSN puts the period/clock in formattedTime while a game is live.
      meta = evt.formattedTime || evt.status || "";
    } else if (isPostponed) {
      meta = "Post";
    } else if (isCancelled) {
      meta = "Canceled";
    } else if (isSuspended) {
      meta = "Susp";
    } else if (isDelayed) {
      meta = "Delayed";
    } else if (evt.noTimeSet) {
      meta = "TBD";
    } else {
      meta =
        this._formatEventTime(this._formatTsnDate(evt.dateGMT)) ||
        evt.formattedTime ||
        evt.status ||
        "";
    }

    return {
      live: isLive,
      link: link,
      isComplete: isFinal || isPostponed || isCancelled || isSuspended,
      home: home,
      away: away,
      meta: meta,
    };
  }

  _getF1SessionName(abbr) {
    let type = F1_SESSION_TYPES[abbr];
    return type ? type.name : abbr || "Session";
  }

  // Formula 1 returns one event per race weekend, with each session (practice,
  // qualifying, sprint, race) nested under `competitions[]`. Flatten those into
  // session-oriented "games" so each session can render as a driver list.
  parseF1Event(evt) {
    if (!evt || !evt.competitions) {
      return [];
    }

    let link = null;
    let links = evt.links || [];

    for (let i = 0; i < links.length; i++) {
      let rel = links[i].rel || [];

      if (rel.indexOf("summary") >= 0) {
        link = links[i].href;
        break;
      }
    }

    if (!link && links.length) {
      link = links[0].href;
    }

    let sessions = [];

    for (let i = 0; i < evt.competitions.length; i++) {
      let comp = evt.competitions[i];
      let status = comp.status && comp.status.type ? comp.status.type : {};
      let isLive = status.state === "in";
      let isComplete = status.completed === true || status.state === "post";
      let meta;

      if (isLive) {
        meta = status.shortDetail || status.detail || "Live";
      } else if (isComplete) {
        meta = "Final";
      } else {
        meta =
          comp.timeValid === false
            ? "TBD"
            : this._formatF1SessionTime(comp.date) || "TBD";
      }

      let drivers = [];
      let competitors = comp.competitors || [];

      for (let j = 0; j < competitors.length; j++) {
        let c = competitors[j];
        let athlete = c.athlete || {};
        drivers.push({
          id: String(c.id),
          position: c.order || j + 1,
          name:
            athlete.shortName ||
            athlete.displayName ||
            athlete.fullName ||
            "TBD",
          winner: c.winner === true,
        });
      }

      drivers.sort((a, b) => a.position - b.position);

      sessions.push({
        type: "f1",
        live: isLive,
        isComplete: isComplete,
        link: link,
        eventName: evt.shortName || evt.name || "Formula 1",
        circuit:
          evt.circuit && evt.circuit.fullName ? evt.circuit.fullName : "",
        session: this._getF1SessionName(
          comp.type && comp.type.abbreviation,
        ),
        sessionAbbr:
          comp.type && comp.type.abbreviation
            ? comp.type.abbreviation
            : "",
        date: comp.date || evt.date,
        meta: meta,
        drivers: drivers,
      });
    }

    return sessions;
  }

  _isTennis(league) {
    return league === "ATP" || league === "WTA";
  }

  _isPwhl(league) {
    return league === "PWHL";
  }

  // Tennis scoreboards return whole tournaments (an `event` = tournament) with
  // all of their matches nested under `groupings[].competitions[]`. Flatten
  // those into individual "games" so they render like any other league.
  parseTennisEvent(evt, queryDate, drawSlug) {
    let link = null;

    for (let i = 0; i < (evt.links || []).length; i++) {
      if (
        evt.links[i].rel &&
        evt.links[i].rel.indexOf("summary") >= 0
      ) {
        link = evt.links[i].href;
        break;
      }
    }

    let games = [];

    for (let i = 0; i < (evt.groupings || []).length; i++) {
      let competitions = evt.groupings[i].competitions || [];

      for (let j = 0; j < competitions.length; j++) {
        // A grand slam event carries every draw (men's/women's singles and
        // doubles) regardless of tour slug, so keep only the requested draw.
        if (competitions[j].type && competitions[j].type.slug !== drawSlug) {
          continue;
        }

        let match = this.parseTennisMatch(competitions[j], link, queryDate);
        if (match) {
          games.push(match);
        }
      }
    }

    return games;
  }

  parseTennisMatch(comp, link, queryDate) {
    if (
      !comp ||
      !comp.status ||
      !comp.status.type ||
      !comp.competitors ||
      comp.competitors.length < 2
    ) {
      return null;
    }

    let status = comp.status.type;
    let isLive = status.id === STATUS.IN_PROGRESS;

    // An entire tournament's draw is returned for the week, so only keep
    // matches that are live right now or scheduled/finished on the queried
    // day. Canceled matches fall through to the other statuses below.
    if (!isLive) {
      let date =
        (comp.date || "").slice(0, 4) +
        (comp.date || "").slice(5, 7) +
        (comp.date || "").slice(8, 10);

      if (date !== queryDate) {
        return null;
      }
    }

    let competitors = comp.competitors;
    let home = competitors.find((c) => c.homeAway === "home");
    let away = competitors.find((c) => c.homeAway === "away");

    if (!home) {
      home = competitors[0];
    }
    if (!away) {
      away = competitors[competitors.length - 1];
    }

    let setsWon = (competitor) => {
      let sets = 0;
      for (let i = 0; i < (competitor.linescores || []).length; i++) {
        if (competitor.linescores[i].winner === true) {
          sets++;
        }
      }
      return sets;
    };

    let homeSets = setsWon(home);
    let awaySets = setsWon(away);

    let homeWon = "winner" in home ? home.winner === true : homeSets > awaySets;
    let awayWon = "winner" in away ? away.winner === true : awaySets > homeSets;
    let homeLost =
      "winner" in home ? home.winner === false : homeSets < awaySets;
    let awayLost =
      "winner" in away ? away.winner === false : awaySets < homeSets;

    let round = this._getTennisRound(comp.round);
    let prefix = round ? `${round} \u00B7 ` : "";
    let meta;

    if (status.id === STATUS.SCHEDULED) {
      meta =
        prefix +
        (comp.timeValid === false
          ? "TBD"
          : this._formatEventTime(comp.date) || "TBD");
    } else if (status.id === STATUS.IN_PROGRESS) {
      meta = prefix + (status.detail || status.shortDetail);
    } else if (status.id === STATUS.FINAL) {
      meta = prefix + "Final";
    } else if (status.id === STATUS.RETIRED) {
      meta = prefix + "Retired";
    } else if (status.id === STATUS.CANCELLED) {
      meta = prefix + "Canceled";
    } else {
      meta =
        prefix +
        (status.detail ||
          status.shortDetail ||
          status.description ||
          status.name ||
          "");
    }

    let event = {
      live: isLive,
      link: link,
      isComplete: status.completed === true || status.state === "post",
      home: {
        id: home.id,
        team:
          (home.athlete &&
            (home.athlete.shortName ||
              home.athlete.displayName ||
              home.athlete.fullName)) ||
          "TBD",
        teamAbbr: home.athlete ? home.athlete.shortName || "" : "",
        score:
          status.id === STATUS.SCHEDULED || status.id === STATUS.CANCELLED
            ? ""
            : String(homeSets),
        isWinner: homeWon,
        isLoser: homeLost,
      },
      away: {
        id: away.id,
        team:
          (away.athlete &&
            (away.athlete.shortName ||
              away.athlete.displayName ||
              away.athlete.fullName)) ||
          "TBD",
        teamAbbr: away.athlete ? away.athlete.shortName || "" : "",
        score:
          status.id === STATUS.SCHEDULED || status.id === STATUS.CANCELLED
            ? ""
            : String(awaySets),
        isWinner: awayWon,
        isLoser: awayLost,
      },
      meta: meta,
    };

    return event;
  }

  _getTennisRound(round) {
    if (!round) {
      return "";
    }

    // ESPN's round ids are a stable enum: 1-4 are the main draw rounds,
    // 5/6/7 the finals stages and 11+ the qualifying draw.
    let roundNames = {
      "1": "R1",
      "2": "R2",
      "3": "R3",
      "4": "R4",
      "5": "QF",
      "6": "SF",
      "7": "F",
      "11": "QR1",
      "12": "QR2",
      "13": "QR3",
      "14": "QRF",
    };

    let abbr = roundNames[String(round.id)];
    if (abbr) {
      return abbr;
    }

    // Unknown or missing round ids (round robin, bronze and other formats):
    // fall back to the display name so nothing is lost.
    return round.displayName || "";
  }

  getEnabledLeagues() {
    let leagues = [];

    for (let i = 0; i < this._leagues.length; i++) {
      if (
        this._settings.get_boolean(
          this._CONSTANTS.PREF_LEAGUES[this._leagues[i]],
        )
      ) {
        leagues.push(this._leagues[i]);
      }
    }

    return leagues;
  }

  getEnabledTournaments() {
    let tournaments = [];

    for (let i = 0; i < this._tournaments.length; i++) {
      if (
        this._settings.get_boolean(
          this._CONSTANTS.PREF_TOURNAMENTS[this._tournaments[i]],
        )
      ) {
        tournaments.push(this._tournaments[i]);
      }
    }

    return tournaments;
  }

  getFollowedTeams(league) {
    let teams = [];
    let sportTeams =
      this._CONSTANTS.SPORTS && this._CONSTANTS.SPORTS[league]
        ? this._CONSTANTS.SPORTS[league]
        : [];

    for (let i = 0; i < sportTeams.length; i++) {
      if (this._settings.get_boolean(sportTeams[i].pref)) {
        teams.push(sportTeams[i].id.toString());
      }
    }

    return teams;
  }

  isFollowOnlyEnabled() {
    return this._settings.get_boolean(this._CONSTANTS.PREF_FOLLOWED_ONLY);
  }

  destroy() {
    this.session.abort();
  }
};
