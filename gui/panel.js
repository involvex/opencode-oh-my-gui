// Side-panel body: tab strip + context / agents / hooks / jobs / stats / info.

const ui = require('@opencode/ui')
const format = require('./format')
const rpc = require('./rpc')
const context = require('./context')
const jobs = require('./jobs')
const stats = require('./stats')

const panel = {}

const MUTED = { size: 12, color: 'text-weak' }
const STRONG = { size: 13, weight: 'semibold', color: 'text-strong' }
const MONO = { size: 12, mono: true, color: 'text-chrome' }

function metric(label, value) {
	return ui.col({ grow: 1, gap: 3, minW: 0 }, [
		ui.text(label, MUTED),
		ui.text(value, STRONG, { truncate: true }),
	])
}

function notice(text) {
	return ui.text(text, { size: 13, color: 'text-weak', wrap: true, py: 12 })
}

function errorRow(I18n, entry, onRetry) {
	const message =
		entry.error && entry.error !== ''
			? I18n.T('error.generic', { message: entry.error })
			: I18n.T('error.rpc')
	return ui.col({ w: 'full', gap: 8, py: 8 }, [
		ui.text(message, { size: 13, color: 'status-danger', wrap: true }),
		ui.button({
			key: 'omg-retry',
			text: I18n.T('refresh'),
			variant: 'neutral',
			size: 'small',
			onPress: onRetry,
		}),
	])
}

function loadingRow(I18n) {
	return ui.row({ w: 'full', gap: 8, py: 16, align: 'center' }, [
		ui.loader({ size: 16 }),
		ui.text(I18n.T('loading'), MUTED),
	])
}

function tabButton(view, env, sessionId, id, label, active) {
	const selected = active === id
	return ui.row(
		{
			key: 'tab-' + id,
			role: 'button',
			label,
			h: 28,
			px: 10,
			radius: 6,
			align: 'center',
			fill: selected ? 'surface-2' : undefined,
			hover: 'surface-hover',
			press: 'surface-press',
			onPress: view.Handler(() => {
				env.setActiveTab(sessionId, id)
			}),
		},
		[
			ui.text(label, {
				size: 12,
				weight: selected ? 'semibold' : 'regular',
				color: selected ? 'text-strong' : 'text-weak',
			}),
		],
	)
}

function visibleTabs(prefs) {
	const tabs = []
	if (prefs.showContext) tabs.push('context')
	if (prefs.showAgents) tabs.push('agents')
	if (prefs.showHooks) tabs.push('hooks')
	if (prefs.showJobs) tabs.push('jobs')
	if (prefs.showStats) tabs.push('stats')
	if (prefs.showInfo) tabs.push('info')
	return tabs
}

panel.resolveTab = function (prefs, requested) {
	const tabs = visibleTabs(prefs)
	if (tabs.length === 0) {
		return 'context'
	}
	for (const id of tabs) {
		if (id === requested) {
			return requested
		}
	}
	return tabs[0]
}

function renderAgents(view, env, sessionId, directory) {
	const entry = rpc.ensure(env.cache, env.Server, env.changed, 'agents', sessionId, directory, {
		sessionID: sessionId,
	})
	if (entry.loading && entry.output == null) {
		return loadingRow(env.I18n)
	}
	if (!entry.ok || entry.output == null || typeof entry.output !== 'object') {
		return errorRow(
			env.I18n,
			entry,
			view.Handler(() => {
				rpc.ensure(
					env.cache,
					env.Server,
					env.changed,
					'agents',
					sessionId,
					directory,
					{ sessionID: sessionId },
					true,
				)
			}),
		)
	}
	const agents = entry.output.agents
	if (!Array.isArray(agents) || agents.length === 0) {
		return notice(env.I18n.T('empty.agents'))
	}
	const nodes = []
	for (let i = 0; i < agents.length; i++) {
		const agent = agents[i]
		const tools = agent.tools
		let toolLabel = '—'
		if (Array.isArray(tools) && tools.length > 0) {
			const names = []
			for (let j = 0; j < tools.length; j++) {
				if (j > 4) {
					names.push('…')
					break
				}
				names.push(String(tools[j]))
			}
			toolLabel = names.join(', ')
		}
		nodes.push(
			ui.col(
				{
					key: 'agent-' + i + '-' + String(agent.id),
					w: 'full',
					pad: 10,
					gap: 4,
					radius: 6,
					fill: 'surface-1',
					border: 'border-weak',
				},
				[
					ui.row({ w: 'full', gap: 8, align: 'center' }, [
						ui.text(format.dash(agent.name || agent.id), STRONG, {
							truncate: true,
							shrink: true,
						}),
						ui.spacer(),
						ui.text(
							agent.active ? env.I18n.T('label.active') : env.I18n.T('label.inactive'),
							MUTED,
						),
					]),
					ui.text(format.dash(agent.description), MUTED, { wrap: true }),
					ui.row({ w: 'full', gap: 12 }, [
						ui.text(env.I18n.T('label.mode') + ': ' + format.dash(agent.mode), MUTED),
						ui.text(env.I18n.T('label.model') + ': ' + format.dash(agent.modelID), MUTED),
					]),
					ui.text(env.I18n.T('label.tools') + ': ' + toolLabel, MUTED, { wrap: true }),
				],
			),
		)
	}
	return ui.col({ w: 'full', gap: 8, grow: 1, scrollY: true }, nodes)
}

function renderHooks(view, env, sessionId, directory) {
	const entry = rpc.ensure(env.cache, env.Server, env.changed, 'hooks', sessionId, directory, {
		sessionID: sessionId,
		limit: env.prefs.hooksLimit,
	})
	if (entry.loading && entry.output == null) {
		return loadingRow(env.I18n)
	}
	if (!entry.ok || entry.output == null || typeof entry.output !== 'object') {
		return errorRow(
			env.I18n,
			entry,
			view.Handler(() => {
				rpc.ensure(
					env.cache,
					env.Server,
					env.changed,
					'hooks',
					sessionId,
					directory,
					{ sessionID: sessionId, limit: env.prefs.hooksLimit },
					true,
				)
			}),
		)
	}
	const entries = entry.output.entries
	if (!Array.isArray(entries) || entries.length === 0) {
		return notice(env.I18n.T('empty.hooks'))
	}
	const nodes = []
	for (let i = 0; i < entries.length; i++) {
		if (i > 40) break
		const hook = entries[i]
		const status = String(hook.status || '')
		const tone =
			status === 'error' || status === 'fail' || status === 'failed'
				? 'status-danger'
				: status === 'ok' || status === 'success' || status === 'done'
					? 'status-success'
					: 'text-weak'
		nodes.push(
			ui.row(
				{
					key: 'hook-' + i + '-' + String(hook.ts),
					w: 'full',
					gap: 8,
					px: 8,
					py: 6,
					align: 'center',
					radius: 4,
					hover: 'surface-hover',
				},
				[
					ui.box({ w: 6, h: 6, radius: 3, fill: tone }),
					ui.col({ grow: 1, shrink: true, minW: 0, gap: 2 }, [
						ui.row({ w: 'full', gap: 8 }, [
							ui.text(format.dash(hook.type), MONO, { noWrap: true }),
							ui.text(format.dash(hook.tool), MUTED, { truncate: true, shrink: true }),
						]),
						ui.text(format.dash(hook.summary), MUTED, { truncate: true }),
					]),
				],
			),
		)
	}
	return ui.col({ w: 'full', gap: 2, grow: 1, scrollY: true }, nodes)
}

function renderInfo(view, env, sessionId, directory) {
	const overview = rpc.ensure(
		env.cache,
		env.Server,
		env.changed,
		'overview',
		sessionId,
		directory,
		{
			sessionID: sessionId,
		},
	)
	const health = rpc.ensure(env.cache, env.Server, env.changed, 'health', sessionId, directory, {
		sessionID: sessionId,
	})
	if ((overview.loading || health.loading) && overview.output == null && health.output == null) {
		return loadingRow(env.I18n)
	}
	if (!overview.ok && !overview.loading && !health.ok && !health.loading) {
		return errorRow(
			env.I18n,
			overview,
			view.Handler(() => {
				rpc.ensure(
					env.cache,
					env.Server,
					env.changed,
					'overview',
					sessionId,
					directory,
					{ sessionID: sessionId },
					true,
				)
				rpc.ensure(
					env.cache,
					env.Server,
					env.changed,
					'health',
					sessionId,
					directory,
					{ sessionID: sessionId },
					true,
				)
			}),
		)
	}

	const data =
		overview.output != null && typeof overview.output === 'object' ? overview.output.data : null
	const h = health.output != null && typeof health.output === 'object' ? health.output.data : null
	let mcpLabel = '—'
	if (data != null && typeof data === 'object' && Array.isArray(data.mcp) && data.mcp.length > 0) {
		const names = []
		for (let i = 0; i < data.mcp.length; i++) {
			if (i > 6) {
				names.push('…')
				break
			}
			names.push(String(data.mcp[i]))
		}
		mcpLabel = names.join(', ')
	}

	const cards = [
		ui.col({ w: 'full', pad: 12, gap: 8, radius: 6, fill: 'surface-1', border: 'border-weak' }, [
			ui.row({ w: 'full', gap: 8 }, [
				metric(env.I18n.T('label.agent'), format.dash(data ? data.agent : null)),
				metric(env.I18n.T('label.model'), format.dash(data ? data.modelID : null)),
			]),
			metric(env.I18n.T('label.directory'), format.dash(data ? data.directory : directory)),
			metric(env.I18n.T('label.mcp'), mcpLabel),
		]),
	]
	if (h != null && typeof h === 'object') {
		const total = Number(h.totalTokens) || 0
		const usable = Number(h.usable) || 0
		cards.push(
			ui.col({ w: 'full', pad: 12, gap: 8, radius: 6, fill: 'surface-1', border: 'border-weak' }, [
				ui.row({ w: 'full', gap: 8 }, [
					metric(
						env.I18n.T('label.tokens'),
						format.int(total) + ' (' + format.pct(total, usable) + ')',
					),
					metric(env.I18n.T('label.hooks'), format.int(Number(h.hookCount) || 0)),
				]),
				ui.row({ w: 'full', gap: 8 }, [
					metric(env.I18n.T('label.risk'), format.dash(h.compactionRisk)),
					metric(env.I18n.T('label.source'), format.dash(h.source)),
				]),
				ui.text(env.I18n.T('label.updated') + ': ' + format.dash(h.updatedAt), MUTED),
			]),
		)
	}
	return ui.col({ w: 'full', gap: 10, grow: 1, scrollY: true }, cards)
}

panel.render = function (view, env, props) {
	const sid = props.sessionId
	const directory = props.directory
	if (sid === '') {
		return ui.col({ w: 'full', h: 'full', pad: 16, fill: 'bg-base' }, [
			notice(env.I18n.T('empty.session')),
		])
	}

	const tabs = visibleTabs(env.prefs)
	const active = panel.resolveTab(env.prefs, env.activeTab(sid))
	const tabButtons = []
	for (const id of tabs) {
		tabButtons.push(tabButton(view, env, sid, id, env.I18n.T('tab.' + id), active))
	}

	let body
	if (active === 'context') {
		body = context.render(
			view,
			{
				I18n: env.I18n,
				Server: env.Server,
				Sessions: env.Sessions,
				Models: env.Models,
				cache: env.cache,
				changed: env.changed,
			},
			sid,
			directory,
		)
	} else if (active === 'agents') {
		body = renderAgents(view, env, sid, directory)
	} else if (active === 'hooks') {
		body = renderHooks(view, env, sid, directory)
	} else if (active === 'info') {
		body = renderInfo(view, env, sid, directory)
	} else if (active === 'jobs') {
		body = jobs.render(view, env, sid)
	} else {
		body = stats.render(view, env, sid)
	}

	return ui.col({ w: 'full', h: 'full', fill: 'bg-base', pad: 12, gap: 10 }, [
		ui.row({ w: 'full', gap: 4, wrap: true, align: 'center' }, tabButtons),
		ui.col({ w: 'full', grow: 1, minH: 0 }, [body]),
	])
}

module.exports = panel
