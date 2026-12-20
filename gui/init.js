// Oh My Rune: Rune UI for the @involvex/oh-my-gui server plugin (DashboardRpc).

const plugin = require('@opencode/plugin')
const ui = require('@opencode/ui')
const panel = require('./panel')
const themes = require('./themes')

const PANEL_ID = 'main'

function clearCache(cache) {
	for (const k of Object.keys(cache)) {
		delete cache[k]
	}
}

module.exports = plugin.defineWindow((ctx) => {
	const I18n = ctx.GetService('I18n')
	const Store = ctx.GetService('Store')
	const Layout = ctx.GetService('Layout')
	const Sessions = ctx.GetService('Sessions')
	const Models = ctx.GetService('Models')
	const Server = ctx.GetService('Server')
	const Theme = ctx.GetService('Theme')

	themes.register(ctx)

	const changed = ctx.CreateSignal()
	/** @type {import("./rpc").Cache | Record<string, any>} */
	const cache = {}

	const showContext = Store.Value('show-context', true)
	const showAgents = Store.Value('show-agents', true)
	const showHooks = Store.Value('show-hooks', true)
	const showInfo = Store.Value('show-info', true)
	const showJobs = Store.Value('show-jobs', true)
	const showStats = Store.Value('show-stats', true)
	const autoOpen = Store.Value('auto-open', true)
	const hooksLimit = Store.Value('hooks-limit', 80)
	const statsRange = Store.Value('stats-range', '7d')
	const activeTab = Store.SessionValue('active-tab', 'context')

	function prefs() {
		let limit = Number(hooksLimit.Get()) || 80
		if (limit < 10) {
			limit = 10
		} else if (limit > 500) {
			limit = 500
		}
		return {
			showContext: showContext.Get() !== false,
			showAgents: showAgents.Get() !== false,
			showHooks: showHooks.Get() !== false,
			showInfo: showInfo.Get() !== false,
			showJobs: showJobs.Get() !== false,
			showStats: showStats.Get() !== false,
			hooksLimit: limit,
		}
	}

	function readTab(sessionId) {
		const raw = String(activeTab.Get(sessionId) || 'context')
		if (
			raw === 'context' ||
			raw === 'agents' ||
			raw === 'hooks' ||
			raw === 'info' ||
			raw === 'jobs' ||
			raw === 'stats'
		) {
			return raw
		}
		return 'context'
	}

	function setTab(sessionId, tab) {
		activeTab.Set(sessionId, tab)
		changed.Fire()
	}

	function readStatsRange() {
		const raw = String(statsRange.Get() || '7d')
		if (raw === 'today' || raw === '7d' || raw === '30d') {
			return raw
		}
		return '7d'
	}

	function setStatsRange(id) {
		statsRange.Set(id)
		changed.Fire()
	}

	function env() {
		return {
			I18n,
			Server,
			Sessions,
			Models,
			cache,
			changed,
			prefs: prefs(),
			activeTab: readTab,
			setActiveTab: setTab,
			statsRange: readStatsRange,
			setStatsRange,
		}
	}

	function bump() {
		changed.Fire()
	}

	showContext.Changed.Connect(bump)
	showAgents.Changed.Connect(bump)
	showHooks.Changed.Connect(bump)
	showInfo.Changed.Connect(bump)
	showJobs.Changed.Connect(bump)
	showStats.Changed.Connect(bump)
	autoOpen.Changed.Connect(bump)
	hooksLimit.Changed.Connect(bump)
	statsRange.Changed.Connect(bump)
	Theme.Changed.Connect(bump)
	I18n.Changed.Connect(bump)
	Server.Connected.Connect(() => {
		clearCache(cache)
		bump()
	})

	// Refresh dashboard data when the server emits session or RPC-related events.
	Server.OnEvent('session').Connect(() => {
		bump()
	})
	Server.OnEvent('rpc.oh-my-gui').Connect(() => {
		clearCache(cache)
		bump()
	})

	// Auto-open the panel for newly opened session tabs.
	/** @type {Record<string, boolean>} */
	const seen = {}
	let seeded = false
	function watchSessions() {
		const open = Sessions.Open()
		if (!seeded) {
			for (const session of open) {
				seen[session.id] = true
			}
			seeded = true
			return
		}
		/** @type {Record<string, boolean>} */
		const live = {}
		for (const session of open) {
			live[session.id] = true
			if (!seen[session.id]) {
				seen[session.id] = true
				if (autoOpen.Get() !== false && Layout.PanelState(PANEL_ID, session.id) === 'closed') {
					Layout.OpenPanel(PANEL_ID, { sessionId: session.id, background: true })
				}
			}
		}
		for (const id of Object.keys(seen)) {
			if (!live[id]) {
				delete seen[id]
			}
		}
	}
	Sessions.Changed.Connect(() => {
		watchSessions()
		bump()
	})
	Sessions.RoutedChanged.Connect(() => {
		bump()
	})
	watchSessions()

	ctx.AddCommand({
		id: 'toggle',
		title: I18n.T('command.toggle'),
		description: I18n.T('command.toggle.description'),
		keywords: 'oh my gui rune panel agents context hooks info dashboard',
		section: 'session',
		bind: 'mod+shift+g',
		slash: { name: I18n.T('command.toggle.slash') },
		requiresSession: true,
		run: () => {
			Layout.TogglePanel(PANEL_ID, { transition: 'default' })
		},
	})

	ctx.AddMenuItem({
		menu: 'session.panel',
		id: PANEL_ID,
		title: I18n.T('menu.toggle'),
		description: I18n.T('menu.description'),
		icon: 'window-analytics',
		keybind: 'toggle',
		opened: (sessionId) => {
			return Layout.PanelState(PANEL_ID, sessionId) !== 'closed'
		},
		run: () => {
			Layout.TogglePanel(PANEL_ID, { transition: 'default' })
		},
	})

	ctx.AddPanel({
		id: PANEL_ID,
		title: I18n.T('panel.title'),
		description: I18n.T('panel.description'),
		icon: 'window-analytics',
		order: 40,
		// Hide the panel itself from the + / new-tab launcher (built-ins like
		// terminal do the same). The `session.panel` menu item below is the
		// single launcher row; without this the picker lists Oh My GUI twice.
		launcher: false,
		wide: true,
		width: 380,
		fallback: true,
		mobile: {
			kind: 'tab',
			title: I18n.T('panel.title'),
			order: 1,
			icon: 'window-analytics',
		},
		render: (view, props) => {
			const session = Sessions.Get(props.sessionId)
			const sessionVersion = session ? session.version : 0
			const version =
				props.sessionId +
				':' +
				sessionVersion +
				':' +
				changed.Version() +
				':' +
				Theme.Current().id +
				':' +
				I18n.Locale().id
			return view.Memo('oh-my-rune-panel', version, () => {
				return panel.render(view, env(), props)
			})
		},
	})

	function switchRow(view, id, titleKey, descriptionKey, store) {
		/** @type {any} */
		const rowProps = {
			id,
			title: I18n.T(titleKey),
		}
		if (descriptionKey) {
			rowProps.description = I18n.T(descriptionKey)
		}
		return ui.settingsRow(
			rowProps,
			ui.switch({
				key: 'switch-' + id,
				label: I18n.T(titleKey),
				checked: store.Get() !== false,
				onChange: view.Handler((event) => {
					store.Set(event && event.checked === true)
				}),
			}),
		)
	}

	ctx.AddSettingsPage({
		id: 'oh-my-rune',
		icon: 'window-analytics',
		title: I18n.T('settings.title'),
		description: I18n.T('settings.description'),
		entries: [
			{
				id: 'auto-open',
				title: I18n.T('settings.autoOpen'),
				description: I18n.T('settings.autoOpen.description'),
				keywords: 'panel open session',
			},
			{ id: 'show-context', title: I18n.T('settings.showContext'), keywords: 'context tokens' },
			{ id: 'show-agents', title: I18n.T('settings.showAgents'), keywords: 'agents' },
			{ id: 'show-hooks', title: I18n.T('settings.showHooks'), keywords: 'hooks' },
			{ id: 'show-info', title: I18n.T('settings.showInfo'), keywords: 'info health' },
			{ id: 'show-jobs', title: I18n.T('settings.showJobs'), keywords: 'jobs' },
			{ id: 'show-stats', title: I18n.T('settings.showStats'), keywords: 'stats' },
		],
		render: (view) => {
			return view.Memo('oh-my-rune-settings', changed.Version() + ':' + I18n.Locale().id, () => {
				return ui.col({ key: 'omg-settings', w: 'full', gap: 16 }, [
					ui.text(I18n.T('settings.section.behavior'), {
						size: 12,
						weight: 'medium',
						color: 'text-weak',
					}),
					ui.settingsList({ key: 'omg-behavior' }, [
						switchRow(
							view,
							'auto-open',
							'settings.autoOpen',
							'settings.autoOpen.description',
							autoOpen,
						),
					]),
					ui.text(I18n.T('settings.section.tabs'), {
						size: 12,
						weight: 'medium',
						color: 'text-weak',
					}),
					ui.settingsList({ key: 'omg-tabs' }, [
						switchRow(view, 'show-context', 'settings.showContext', null, showContext),
						switchRow(view, 'show-agents', 'settings.showAgents', null, showAgents),
						switchRow(view, 'show-hooks', 'settings.showHooks', null, showHooks),
						switchRow(view, 'show-jobs', 'settings.showJobs', null, showJobs),
						switchRow(view, 'show-stats', 'settings.showStats', null, showStats),
						switchRow(view, 'show-info', 'settings.showInfo', null, showInfo),
					]),
					ui.text(I18n.T('settings.section.stats'), {
						size: 12,
						weight: 'medium',
						color: 'text-weak',
					}),
					ui.settingsList({ key: 'omg-stats' }, [
						ui.settingsRow(
							{
								id: 'stats-range',
								title: I18n.T('settings.statsRange'),
								description: I18n.T('settings.statsRange.description'),
							},
							ui.row(
								{ gap: 4 },
								['today', '7d', '30d'].map((id) => {
									const selected = readStatsRange() === id
									return ui.button({
										key: 'omg-settings-range-' + id,
										text: I18n.T('stats.range.' + id),
										variant: selected ? 'primary' : 'neutral',
										size: 'small',
										onPress: view.Handler(() => {
											setStatsRange(id)
										}),
									})
								}),
							),
						),
					]),
				])
			})
		},
	})
})
