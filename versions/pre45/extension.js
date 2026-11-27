const Clutter = imports.gi.Clutter;
const Gio = imports.gi.Gio;
const GObject = imports.gi.GObject;
const Meta = imports.gi.Meta;
const St = imports.gi.St;
const Main = imports.ui.main;
const PanelMenu = imports.ui.panelMenu;
const PopupMenu = imports.ui.popupMenu;
const { GLib } = imports.gi;

const ExtensionUtils = imports.misc.extensionUtils;
const EXTENSION = ExtensionUtils.getCurrentExtension();
const CONSTANTS = EXTENSION.imports.const;
const Client = EXTENSION.imports.client;

function warn(message) {
  console.warn(message);
}

const GameLink = GObject.registerClass(
    class GameLink extends St.Label {
        _init(link = '') {
            super._init({
                reactive: true,
                style_class: 'shell-link',
                y_expand: true,
                x_align: Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.CENTER
            });

            this._url = link;
            this.clutter_text.set_markup(`<span><u>Visit</u></span>`);
        }

        vfunc_button_press_event(event) {
            if (!this.visible || this.get_paint_opacity() === 0)
                return Clutter.EVENT_PROPAGATE;

            return true;
        }

        vfunc_button_release_event(event) {
            if (!this.visible || this.get_paint_opacity() === 0 || !this._url)
                return Clutter.EVENT_PROPAGATE;

            try {
                Gio.app_info_launch_default_for_uri(this._url, global.create_app_launch_context(0, -1));
            } catch (e) {
                warn(`colosseum: failed to open "${this._url}": ${e}`);
            }

            return Clutter.EVENT_STOP;
        }

        vfunc_motion_event(event) {
            if (!this.visible || this.get_paint_opacity() === 0)
                return Clutter.EVENT_PROPAGATE;

            if (!this._cursorChanged) {
                global.display.set_cursor(Meta.Cursor.POINTING_HAND);
                this._cursorChanged = true;
            }

            return Clutter.EVENT_PROPAGATE;
        }

        vfunc_leave_event(event) {
            if (!this.visible || this.get_paint_opacity() === 0)
                return Clutter.EVENT_PROPAGATE;

            if (this._cursorChanged) {
                this._cursorChanged = false;
                global.display.set_cursor(Meta.Cursor.DEFAULT);
            }

            return super.vfunc_leave_event(event);
        }
});

const RefreshMenuItem = GObject.registerClass(
    {
        GTypeName: 'ColosseumRefreshMenuItem',
        Signals: {
            'refresh': {}
        }
    },
    class RefreshMenuItem extends PopupMenu.PopupMenuItem {
        _init() {
            super._init('Refresh');
        }

        // Emit "refresh" instead of "activate" to keep the menu open.
        activate(event) {
            this.emit('refresh');
        }

        setLoading(loading) {
            if (loading) {
                this.label.set_text('Refreshing…');
            } else {
                this.label.set_text('Refresh');
            }
        }
    }
);

const Colosseum = GObject.registerClass({ GTypeName: 'Colosseum'},
    class Colosseum extends PanelMenu.Button {
        _init() {
            super._init(0.0, "colosseum", false);

            this._scores = [];
            this._signalIds = [];
            this._timeout = null;
            this._updating = false;
            this._refreshQueued = false;
            this._refreshItem = null;
            this._cancellable = new Gio.Cancellable();

            this._settings = ExtensionUtils.getSettings("org.gnome.shell.extensions.colosseum");

            let positionTopbarId = this._settings.connect('changed::' + CONSTANTS.PREF_POSITION_TOPBAR, this._updatePositionInPanel.bind(this))
            this._signalIds.push(positionTopbarId);

            let followedOnlyId = this._settings.connect('changed::' + CONSTANTS.PREF_FOLLOWED_ONLY, this._update.bind(this));
            this._signalIds.push(followedOnlyId);

            let compactModeId = this._settings.connect('changed::' + CONSTANTS.PREF_COMPACT_MODE, this._update.bind(this));
            this._signalIds.push(compactModeId);
            let updateFreqId = this._settings.connect('changed::' + CONSTANTS.PREF_UPDATE_FREQ, this._scheduleNextUpdate.bind(this));
            this._signalIds.push(updateFreqId);

            this._client = new Client.ColosseumClient(CONSTANTS, this._settings, this._cancellable);

            this._panelBoxLayout = new St.BoxLayout();

            this._icon = new St.Icon({
                gicon : Gio.icon_new_for_string( EXTENSION.dir.get_path() + '/icon/colosseum-symbolic.svg' ),
                icon_size: 24
            });

            this._menuText = new St.Label({
                text: "",
                y_align: Clutter.ActorAlign.CENTER
            });

            this._panelBoxLayout.add(this._icon);
            this._panelBoxLayout.add(this._menuText);

            this.hide();
            this.add_child(this._panelBoxLayout);

            this._update();
        }

        _addGamesToGrid(grid, games, offset = 0, league = null) {
            if (league != null) {
                grid.insert_row(offset);
                grid.insert_column(offset);
                grid.insert_column(offset);
                grid.insert_column(offset);

                let leagueName = new St.Label({
                    text: league,
                    y_expand: true,
                    x_align: Clutter.ActorAlign.CENTER,
                    y_align: Clutter.ActorAlign.CENTER
                })

                grid.attach(leagueName, 0, offset, 3, 1);
                offset = offset + 1;
            }

            let pos;
            for (let j = 0; j < ((games.length * 3) - 1); j++) {
                pos = j + offset;

                grid.insert_row(pos);
                grid.insert_column(pos);
                grid.insert_column(pos);
                grid.insert_column(pos);
            }

            for (let j = 0; j < games.length; j++) {
                let homeRow = offset + (j * 3);
                let awayRow = homeRow + 1;
                let divider_row = (games.length == 1) ? 0 : (j == (games.length - 1)) ? 0 : homeRow + 2;

                let homeSuffix = games[j].home.isWinner ? '--winner' : games[j].home.isLoser ? '--loser' : '';
                let awaySuffix = games[j].away.isWinner ? '--winner' : games[j].away.isLoser ? '--loser' : '';

                let homeLabel = new St.Label({
                    text: games[j].home.teamShort || games[j].home.team,
                    style_class: 'team' + homeSuffix,
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                });

                let homeScore = new St.Label({
                    text: games[j].home.score,
                    style_class: 'score' + homeSuffix,
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                });

                let gameMeta = new St.Label({
                    text: games[j].meta,
                    style_class: 'meta',
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                });

                grid.attach(homeLabel, 0, homeRow, 1, 1);
                grid.attach(homeScore, 1, homeRow, 1, 1);
                grid.attach(gameMeta, 2, homeRow, 1, 1);

                let awayLabel = new St.Label({
                    text: games[j].away.teamShort || games[j].away.team,
                    style_class: 'team' + awaySuffix,
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                });

                let awayScore = new St.Label({
                    text: games[j].away.score,
                    style_class: 'score' + awaySuffix,
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                });

                let gameLink = new GameLink(games[j].link);

                grid.attach(awayLabel, 0, awayRow, 1, 1);
                grid.attach(awayScore, 1, awayRow, 1, 1);
                grid.attach(gameLink, 2, awayRow, 1, 1);

                let div = new St.Label({
                    text: "",
                    style_class: 'divider',
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                });

                if (divider_row) {
                    grid.attach(div, 0, divider_row, 3, 1);
                }
            }

            if (league != null) {
                grid.insert_row(pos + 1);
                grid.insert_column(pos + 1);

                grid.attach(new St.Label({
                    text: "",
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                }), 0, pos + 1, 1, 1);
            }

            return pos + 2;
       }

        _addF1ToGrid(grid, sessions, offset = 0) {
            let row = offset;
            let eventName = sessions.length ? sessions[0].eventName : '';
            let totalRows = 0;

            if (sessions.length === 1 && sessions[0].next) {
                totalRows = 2;
            } else {
                if (eventName) {
                    totalRows = totalRows + 1;
                }

                for (let i = 0; i < sessions.length; i++) {
                    totalRows = totalRows + 1 + sessions[i].drivers.length;

                    if (i < sessions.length - 1) {
                        totalRows = totalRows + 1;
                    }
                }

                if (sessions.length && sessions[0].link) {
                    totalRows = totalRows + 1;
                }
            }

            for (let i = 0; i < totalRows; i++) {
                grid.insert_row(offset + i);
            }

            grid.insert_column(0);
            grid.insert_column(1);
            grid.insert_column(2);

            if (sessions.length === 1 && sessions[0].next) {
                let session = sessions[0];

                let nextLabel = new St.Label({
                    text: `Next: ${session.eventName}`,
                    style_class: 'f1-next',
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                });

                grid.attach(nextLabel, 0, row, 3, 1);
                row = row + 1;

                let nextMeta = new St.Label({
                    text: `${session.session} · ${session.meta}`,
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                });

                if (session.link) {
                    grid.attach(nextMeta, 0, row, 2, 1);

                    let gameLink = new GameLink(session.link);
                    gameLink.add_style_class_name('f1-next-link');
                    grid.attach(gameLink, 2, row, 1, 1);
                } else {
                    grid.attach(nextMeta, 0, row, 3, 1);
                }

                return row + 1;
            }

            if (eventName) {

                let eventLabel = new St.Label({
                    text: eventName,
                    style_class: 'f1-event',
                    x_align: Clutter.ActorAlign.START,
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                });

                grid.attach(eventLabel, 0, row, 3, 1);
                row = row + 1;
            }

            for (let i = 0; i < sessions.length; i++) {
                let session = sessions[i];

                let sessionLabel = new St.Label({
                    text: session.meta
                        ? `${session.session} · ${session.meta}`
                        : session.session,
                    style_class: 'f1-session',
                    x_align: Clutter.ActorAlign.START,
                    y_expand: true,
                    y_align: Clutter.ActorAlign.CENTER
                });

                grid.attach(sessionLabel, 0, row, 3, 1);
                row = row + 1;

                for (let j = 0; j < session.drivers.length; j++) {
                    let driver = session.drivers[j];
                    let suffix = driver.winner ? '--winner' : '';

                    let position = new St.Label({
                        text: String(driver.position),
                        style_class: 'f1-pos',
                        x_align: Clutter.ActorAlign.END,
                        y_expand: true,
                        y_align: Clutter.ActorAlign.CENTER
                    });

                    let name = new St.Label({
                        text: driver.name,
                        style_class: 'f1-driver' + suffix,
                        x_align: Clutter.ActorAlign.START,
                        x_expand: true,
                        y_expand: true,
                        y_align: Clutter.ActorAlign.CENTER
                    });

                    let driverRow = new St.BoxLayout({
                        x_expand: true,
                        y_expand: true,
                        y_align: Clutter.ActorAlign.CENTER
                    });

                    driverRow.add(position);
                    driverRow.add(name);

                    grid.attach(driverRow, 0, row, 3, 1);
                    row = row + 1;
                }

                if (i < sessions.length - 1) {

                    let div = new St.Label({
                        text: "",
                        style_class: 'divider',
                        y_expand: true,
                        y_align: Clutter.ActorAlign.CENTER
                    });

                    grid.attach(div, 0, row, 3, 1);
                    row = row + 1;
                }
            }

            if (sessions.length && sessions[0].link) {

                let gameLink = new GameLink(sessions[0].link);
                grid.attach(gameLink, 0, row, 3, 1);
                row = row + 1;
            }

            return row;
        }

        _createMenu() {
            let menus = [];

            const HAS_COMPACT = this._isCompactMode() && this._scores.filter(s => !CONSTANTS.isF1League(s.league) && s.games.length === 1).length > 0;

            const compactGrid = new Clutter.GridLayout();
            compactGrid.set_row_homogeneous(false);
            compactGrid.set_orientation(Clutter.Orientation.VERTICAL);

            const compactWidget = new St.Widget({
                style_class: 'scoreboard',
                can_focus: false,
                track_hover: false,
                reactive: false,
                layout_manager: compactGrid
            });

            let offset = 0;

            for (let i = 0; i < this._scores.length; i++) {
                let isF1 = CONSTANTS.isF1League(this._scores[i].league);

                if (!isF1 && HAS_COMPACT && this._scores[i].games.length === 1) {
                    offset = this._addGamesToGrid(compactGrid, this._scores[i].games, offset, this._scores[i].league);
                } else {
                    let baseMenuItem = new PopupMenu.PopupBaseMenuItem({
                        hover: false,
                        activate: false
                    });

                    let submenu = new PopupMenu.PopupSubMenuMenuItem(this._scores[i].league);
                    submenu.add_style_class_name('scoreBoardPanel');

                    let grid = new Clutter.GridLayout();
                    grid.set_row_homogeneous(false);
                    grid.set_orientation(Clutter.Orientation.VERTICAL);

                    let g = new St.Widget({
                        style_class: 'scoreboard',
                        can_focus: false,
                        track_hover: false,
                        reactive: false,
                        layout_manager: grid
                    });

                    if (isF1) {
                        g.x_align = Clutter.ActorAlign.START;
                        this._addF1ToGrid(grid, this._scores[i].games);

                        const scrollView = new St.ScrollView({
                            width: 295,
                            hscrollbar_policy: St.PolicyType.NEVER,
                            vscrollbar_policy: St.PolicyType.AUTOMATIC,
                            enable_mouse_scrolling: true,
                            style_class: 'f1-scroll'
                        });
                        const box = new St.BoxLayout({
                            width: 295
                        });

                        box.add(g);
                        scrollView.add_actor(box);
                        baseMenuItem.add_actor(scrollView);
                    } else {
                        this._addGamesToGrid(grid, this._scores[i].games);
                        baseMenuItem.add_actor(g);
                    }
                    submenu.menu.addMenuItem(baseMenuItem);
                    menus.push(submenu);
                }
            }

            if (HAS_COMPACT) {
                const baseMenuItem = new PopupMenu.PopupBaseMenuItem({
                    hover: false,
                    activate: false
                });
                const scrollView = new St.ScrollView({
                    width: 295,
                    hscrollbar_policy: St.PolicyType.NEVER,
                    vscrollbar_policy: St.PolicyType.AUTOMATIC,
                    enable_mouse_scrolling: true,
                    y_expand: true
                });
                const box = new St.BoxLayout({
                    width: 295,
                    y_expand: true
                });

                box.add(compactWidget);
                scrollView.add_actor(box);
                baseMenuItem.add_actor(scrollView);
                menus.unshift(baseMenuItem);
            }

            let refreshItem = new RefreshMenuItem();
            refreshItem.connect('refresh', () => {
                this._update();
            });
            this._refreshItem = refreshItem;
            menus.push(refreshItem);
            return menus;
        }

        _getUpdateSec() {
            return (this._settings.get_int(CONSTANTS.PREF_UPDATE_FREQ) || 5) * 60;
        }

        _isCompactMode() {
            return this._settings.get_boolean(CONSTANTS.PREF_COMPACT_MODE);
        }

        async _update() {
            if (this._cancellable.is_cancelled()) {
                return;
            }

            if (this._updating) {
                this._refreshQueued = true;
                return;
            }

            if (this._refreshItem) {
                this._refreshItem.setSensitive(false);
                this._refreshItem.setLoading(true);
            }

            this._scheduleNextUpdate();

            this._updating = true;
            try {
                await this._loadData();

                if (this._cancellable.is_cancelled()) {
                    return;
                }

                let menus = this._createMenu();
                this.menu.removeAll();

                for (let i = 0; i < menus.length; i++) {
                    this.menu.addMenuItem(menus[i]);
                }

                this._setTopBarText();
            }
            catch (e) {
                warn(`colosseum: scoreboard update failed: ${e}`);
            }
            finally {
                this._updating = false;
                if (this._refreshItem) {
                    this._refreshItem.setSensitive(true);
                    this._refreshItem.setLoading(false);
                }
            }

            if (this._refreshQueued) {
                this._refreshQueued = false;
                this._update();
            }
        }

        _scheduleNextUpdate() {
            if (this._timeout) {
                GLib.source_remove(this._timeout);
                this._timeout = null;
            }

            this._timeout = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, this._getUpdateSec(), () => {
                this._timeout = null;
                this._update();
                return GLib.SOURCE_REMOVE;
            });
        }

        async _loadData() {
            this._scores = await this._client.getScores();
        }

        _setTopBarText() {
            let remainingGames = 0;
            let liveGames = 0;
            let totalGames = 0;
            let following = 0;
            let labelText = "";

            for (let i = 0; i < this._scores.length; i++) {
                totalGames += this._scores[i].games.length;
                remainingGames += this._scores[i].games.filter(g => !g.isComplete).length;
                liveGames += this._scores[i].games.filter(g => g.live).length;

                for (let j = 0; j < this._scores[i].following.length; j++) {
                    if (following < 2) {
                        labelText += (this._scores[i].following[j] + " ");
                    }

                    following += 1;
                }
            }

            if (labelText === "") {
                this._icon.show();

                if (totalGames === 0) {
                    this.hide();
                } else if (remainingGames === 0) {
                    this._panelBoxLayout.show();
                    this.show();
                } else if (liveGames === 0) {
                    labelText = "" + remainingGames;
                    this._panelBoxLayout.show();
                    this.show();
                } else {
                    labelText = `${liveGames} / ${remainingGames}`;
                    this._panelBoxLayout.show();
                    this.show();
                }
            } else {
                this._icon.hide();
                this._panelBoxLayout.show();
                this.show();
            }

            this._menuText.set_text(labelText);
        }

        _updatePositionInPanel(){
            let parent = this.container.get_parent();
            if (!parent) {
                return;
            }

            parent.remove_actor(this.container);

            let boxes = {
                left: Main.panel._leftBox,
                center: Main.panel._centerBox,
                right: Main.panel._rightBox
            };

            let position = this._settings.get_int(CONSTANTS.PREF_POSITION_TOPBAR) == 0 ? "left" : "right";
            boxes[position].insert_child_at_index(this.container, 1);
        }

        destroy() {
            this._cancellable.cancel();

            if (this._client) {
                this._client.destroy();
                this._client = null;
            }

            if (this._timeout) {
                GLib.source_remove(this._timeout);
                this._timeout = null;
            }

            for (let signal of this._signalIds) {
                if (this._settings && signal) {
                    this._settings.disconnect(signal);
                }
            }
            this._signalIds = [];

            this._refreshQueued = false;
            this._refreshItem = null;
            this.menu.removeAll();

            super.destroy();
        }
});

let scores;

function init() {}

function enable() {
    scores = new Colosseum;
    Main.panel.addToStatusArea('colosseum', scores, 1, scores._settings.get_int(CONSTANTS.PREF_POSITION_TOPBAR) == 0 ? "left" : "right" );
}

function disable() {
    scores.destroy();
    scores = null;
}
