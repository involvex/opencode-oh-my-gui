// Stats tab: workspace usage via the OpenCode REST API.
// Electron Oh My GUI reads these through the desktop client (`session.stats`);
// Rune calls the same HTTP endpoint directly with Server.RequestAsync, so no
// server RPC changes are needed.
//
// Endpoint (OpenCode 2.x):
//   GET /api/experimental/session/stats?from=...&to=...&tools=detail[&project=...]

const ui = require('@opencode/ui')
const format = require('./format')

const STALE_MS = 15000

const stats = {}

function rangeBounds(id) {
	const now = Date.now()
	const day = 24 * 60 * 60 * 1000
	if (id === 'today') {
		const d = new Date(now)
		d.setHours(0, 0, 0, 0)
		return { from: d.getTime(), to: now }
	}
	if (id === '30d') {
		return { from: now - 30 * day, to: now }
	}
	return { from: now - 7 * day, to: now }
}

function tokenTotal(t) {
	if (t == null || typeof t !== 'object') {
		return 0
	}
	return (
		(Number(t.input) || 0) +
		(Number(t.output) || 0) +
		(Number(t.reasoning) || 0) +
		(Number(t.cacheRead) || 0) +
		(Number(t.cacheWrite) || 0)
	)
}

function ensureStats(Server, changed, cache, rangeId, project, force) {
	const k = 'stats:' + rangeId + ':' + (project || '')
	const now = Date.now()
	const entry = cache[k]
	if (entry && entry.loading) {
		return entry
	}
	if (entry && entry.ok && now - entry.fetchedAt < STALE_MS && !force) {
		return entry
	}
	const attempt = entry ? entry.attempt + 1 : 1
	cache[k] = {
		ok: entry ? entry.ok : false,
		loading: true,
		error: entry ? entry.error : null,
		output: entry ? entry.output : null,
		attempt,
		fetchedAt: entry ? entry.fetchedAt : 0,
	}
	if (force) {
		changed.Fire()
	}
	const bounds = rangeBounds(rangeId)
	let path =
		'/api/experimental/session/stats?from=' +
		Server.EncodeUri(String(bounds.from)) +
		'&to=' +
		Server.EncodeUri(String(bounds.to)) +
		'&tools=detail'
	if (project !== '') {
		path += '&project=' + Server.EncodeUri(project)
	}
	task.spawn(async () => {
		const res = (await Server.RequestAsync('GET', path)) || {
			ok: false,
			status: 0,
			text: '',
			error: 'no response',
		}
		const current = cache[k]
		if (current == null || current.attempt !== attempt) {
			return
		}
		if (!res.ok) {
			cache[k] = {
				ok: false,
				loading: false,
				error: res.error && res.error !== '' ? String(res.error) : 'HTTP ' + res.status,
				output: current.output,
				attempt,
				fetchedAt: Date.now(),
			}
			changed.Fire()
			return
		}
		const json = res.json
		const output = json != null && typeof json === 'object' && 'data' in json ? json.data : json
		cache[k] = { ok: true, loading: false, error: null, output, attempt, fetchedAt: Date.now() }
		changed.Fire()
	})
	return cache[k]
}

const MUTED = { size: 12, color: 'text-weak' }
const LABEL = { size: 12, weight: 'medium', color: 'text-chrome' }

function card(children, cardKey) {
	return ui.col(
		{
			key: cardKey,
			w: 'full',
			pad: 10,
			gap: 8,
			radius: 8,
			fill: 'surface-1',
			border: 'border-weak',
		},
		children,
	)
}

function metric(label, value) {
	return ui.col({ grow: 1, gap: 3, minW: 0 }, [
		ui.text(label, { size: 10, color: 'text-weak' }),
		ui.text(value, { size: 13, weight: 'semibold', color: 'text-strong' }),
	])
}

function readTokens(raw) {
	const t = (raw && raw.tokens) || raw || {}
	const cache = (t && t.cache) || {}
	return {
		input: Number(t.input) || 0,
		output: Number(t.output) || 0,
		reasoning: Number(t.reasoning) || 0,
		cacheRead: Number(cache.read) || 0,
		cacheWrite: Number(cache.write) || 0,
	}
}

stats.render = function (view, env, sessionId) {
	if (sessionId === '') {
		return ui.text(env.I18n.T('empty.session'), { size: 13, color: 'text-weak', wrap: true })
	}
	const rangeId = env.statsRange()
	let project = ''
	try {
		const session = env.Sessions.Get(sessionId)
		if (session != null) {
			project = String(session.projectId || (session.project && session.project.id) || '')
		}
	} catch (err) {
		project = ''
	}
	const entry = ensureStats(env.Server, env.changed, env.cache, rangeId, project, false)

	const ranges = ['today', '7d', '30d']
	const rangeButtons = ranges.map((id) =>
		ui.button({
			key: 'omg-stats-range-' + id,
			text: env.I18n.T('stats.range.' + id),
			variant: id === rangeId ? 'primary' : 'neutral',
			size: 'small',
			onPress: view.Handler(() => {
				env.setStatsRange(id)
			}),
		}),
	)

	const header = ui.row({ w: 'full', gap: 6, align: 'center', wrap: true }, [
		ui.row({ gap: 4, wrap: true, grow: 1 }, rangeButtons),
		ui.button({
			key: 'omg-stats-refresh',
			text: entry.loading ? env.I18n.T('stats.refreshing') : env.I18n.T('stats.refresh'),
			variant: 'neutral',
			size: 'small',
			disabled: entry.loading,
			onPress: view.Handler(() => {
				ensureStats(env.Server, env.changed, env.cache, rangeId, project, true)
			}),
		}),
	])

	const body = [header]
	body.push(ui.text(env.I18n.T('stats.scope'), MUTED))

	if (entry.loading && !entry.ok) {
		body.push(
			ui.row({ w: 'full', gap: 8, py: 16, align: 'center' }, [
				ui.loader({ size: 16 }),
				ui.text(env.I18n.T('loading'), MUTED),
			]),
		)
		return ui.col({ w: 'full', gap: 10, grow: 1, scrollY: true }, body)
	}
	if (!entry.ok) {
		body.push(
			ui.text(
				entry.error && entry.error !== ''
					? env.I18n.T('error.generic', { message: entry.error })
					: env.I18n.T('stats.unsupported'),
				{ size: 12, color: 'status-danger', wrap: true },
			),
		)
		return ui.col({ w: 'full', gap: 10, grow: 1, scrollY: true }, body)
	}

	const data = entry.output
	if (data == null || typeof data !== 'object') {
		body.push(ui.text(env.I18n.T('stats.empty'), MUTED))
		return ui.col({ w: 'full', gap: 10, grow: 1, scrollY: true }, body)
	}

	const tokens = readTokens(data)
	const models = Array.isArray(data.models) ? data.models : []
	const tools = (data.tools && data.tools.usage) || []
	const toolTotals = (data.tools && data.tools.totals) || null
	const activity = Array.isArray(data.activity) ? data.activity.slice(-14) : []

	body.push(
		card(
			[
				ui.text(env.I18n.T('stats.summary'), LABEL),
				ui.row({ w: 'full', gap: 10, wrap: true }, [
					metric(env.I18n.T('stats.sessions'), format.int(Number(data.sessions) || 0)),
					metric(env.I18n.T('stats.prompts'), format.int(Number(data.prompts) || 0)),
					metric(env.I18n.T('stats.steps'), format.int(Number(data.steps) || 0)),
					metric(env.I18n.T('stats.cost'), format.usd(Number(data.cost) || 0)),
				]),
			],
			'stats-summary',
		),
	)

	body.push(
		card(
			[
				ui.text(env.I18n.T('stats.tokens'), LABEL),
				ui.text(
					format.tokens(tokenTotal(tokens)) +
						' total · in ' +
						format.tokens(tokens.input) +
						' · out ' +
						format.tokens(tokens.output),
					MUTED,
				),
				ui.text(
					'reason ' +
						format.tokens(tokens.reasoning) +
						' · cache ' +
						format.tokens(tokens.cacheRead) +
						'/' +
						format.tokens(tokens.cacheWrite),
					MUTED,
				),
			],
			'stats-tokens',
		),
	)

	if (models.length > 0) {
		const rows = [ui.text(env.I18n.T('stats.models'), LABEL)]
		for (let i = 0; i < models.length && i < 12; i++) {
			const m = models[i] || {}
			const name = [m.providerID, m.modelID].filter(Boolean).join(' / ') || '—'
			rows.push(
				ui.row({ key: 'stats-model-' + i, w: 'full', gap: 8 }, [
					ui.text(format.dash(name), MUTED, { grow: 1, truncate: true }),
					ui.text(
						Number(m.steps || 0) +
							' steps · ' +
							format.usd(Number(m.cost) || 0) +
							' · ' +
							format.tokens(tokenTotal(readTokens(m))),
						MUTED,
						{ noWrap: true },
					),
				]),
			)
		}
		body.push(card(rows, 'stats-models'))
	}

	if ((Array.isArray(tools) && tools.length > 0) || toolTotals != null) {
		const rows = [ui.text(env.I18n.T('stats.tools'), LABEL)]
		if (toolTotals != null) {
			rows.push(
				ui.text(
					Number(toolTotals.calls || 0) +
						' calls · ' +
						Number(toolTotals.succeeded || 0) +
						' ok · ' +
						Number(toolTotals.failed || 0) +
						' failed',
					MUTED,
				),
			)
		}
		const list = Array.isArray(tools) ? tools : []
		for (let i = 0; i < list.length && i < 12; i++) {
			const u = list[i] || {}
			rows.push(
				ui.row({ key: 'stats-tool-' + i, w: 'full', gap: 8 }, [
					ui.text(format.dash(u.name), MUTED, { grow: 1, truncate: true }),
					ui.text(
						Number(u.calls || 0) + ' · ' + Number(u.succeeded || 0) + '/' + Number(u.failed || 0),
						MUTED,
						{ noWrap: true },
					),
				]),
			)
		}
		body.push(card(rows, 'stats-tools'))
	}

	if (activity.length > 0) {
		const bars = []
		let max = 1
		for (const a of activity) {
			max = Math.max(max, Number(a.steps) || 0)
		}
		for (let i = 0; i < activity.length; i++) {
			const a = activity[i] || {}
			const h = Math.max(2, Math.round(((Number(a.steps) || 0) / max) * 40))
			bars.push(ui.box({ key: 'stats-act-' + i, w: 8, h, radius: 2, fill: 'status-info' }))
		}
		body.push(
			card(
				[
					ui.text(env.I18n.T('stats.activity'), LABEL),
					ui.row({ w: 'full', gap: 3, align: 'end' }, bars),
				],
				'stats-activity',
			),
		)
	}

	return ui.col({ w: 'full', gap: 10, grow: 1, scrollY: true }, body)
}

module.exports = stats
