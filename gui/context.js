// Context tab: usage header, breakdown, provider tokens, session health (Oh My GUI parity).

const ui = require('@opencode/ui')
const format = require('./format')
const rpc = require('./rpc')

function clamp(n, lo, hi) {
	return Math.min(hi, Math.max(lo, n))
}

const SERIES = [
	{ key: 'system', label: 'System', color: 'status-info' },
	{ key: 'toolSchemas', label: 'Tool schemas', color: 'text-interactive' },
	{ key: 'user', label: 'User', color: 'status-success' },
	{ key: 'assistant', label: 'Assistant', color: 'status-info' },
	{ key: 'reasoning', label: 'Reasoning', color: ui.hex('#f472b6') },
	{ key: 'toolArgs', label: 'Tool args', color: 'status-warning' },
	{ key: 'toolOut', label: 'Tool output', color: ui.hex('#fb923c') },
	{ key: 'other', label: 'Other', color: 'text-weak' },
]

const MUTED = { size: 11, color: 'text-weak' }
const LABEL = { size: 12, weight: 'medium', color: 'text-chrome' }
const STRONG = { size: 13, weight: 'semibold', color: 'text-strong' }

function card(children) {
	return ui.col(
		{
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

function track(fill, tone, height) {
	const f = clamp(fill, 0, 1)
	const h = height == null ? 8 : height
	return ui.row({ w: 'full', h, radius: 999, fill: 'surface-3', clip: true }, [
		ui.box({ h, grow: f, fill: tone }),
		ui.spacer({ grow: 1 - f }),
	])
}

function stackedTrack(row, used) {
	const parts = []
	if (used <= 0) {
		return ui.row({ w: 'full', h: 6, radius: 999, fill: 'surface-3' })
	}
	for (const cat of SERIES) {
		const val = Number(row[cat.key]) || 0
		if (val > 0) {
			parts.push(
				ui.box({
					h: 6,
					grow: val / used,
					fill: cat.color,
					opacity: 0.85,
				}),
			)
		}
	}
	if (parts.length === 0) {
		return ui.row({ w: 'full', h: 6, radius: 999, fill: 'surface-3' })
	}
	return ui.row({ w: 'full', h: 6, radius: 999, fill: 'surface-3', clip: true }, parts)
}

function liveUsage(Sessions, Models, sessionId) {
	const session = Sessions.Get(sessionId)
	if (session == null || session.usage == null) {
		return null
	}
	const u = session.usage
	const used = u.input + u.output + u.reasoning + u.cacheRead + u.cacheWrite
	let usable = 0
	const providerId = session.usageProviderId || session.providerId
	const modelId = session.usageModelId || session.modelId
	if (providerId && modelId) {
		const info = Models.Get(providerId, modelId)
		usable = Number(info && info.contextLimit) || 0
	}
	const pct = format.pctNumber(used, usable)
	const reserve = usable > 0 ? Math.floor(usable * 0.2 + 0.5) : 0
	return {
		modelID: modelId || 'unknown model',
		agent: session.agent || 'agent',
		source: 'session',
		used,
		usable,
		reserve,
		pct,
		cost: session.cost || 0,
		risk: format.risk(pct),
		input: u.input,
		output: u.output,
		reasoning: u.reasoning,
		cacheRead: u.cacheRead,
		cacheWrite: u.cacheWrite,
	}
}

function estimateHeader(row) {
	const used = Number(row.ctx) || 0
	const usable = Number(row.usable) || 0
	const pct = format.pctNumber(used, usable)
	return {
		modelID: String(row.modelID || 'unknown model'),
		agent: String(row.agent || 'agent'),
		source: String(row.source || 'estimate'),
		used,
		usable,
		reserve: Number(row.reserve) || 0,
		pct,
		cost: 0,
		risk: format.risk(pct),
	}
}

function usageCard(h) {
	const pct = h.pct
	const tone = format.pctColor(pct)
	const pctLabel = pct == null ? 'n/a' : pct.toFixed(0) + '%'
	const left =
		h.usable > 0
			? format.tokens(h.used) + ' / ' + format.tokens(h.usable)
			: format.tokens(h.used) + ' tokens · limit unknown'
	const rightParts = []
	if (h.usable > 0) {
		rightParts.push('reserve ' + format.tokens(h.reserve))
	}
	if (h.risk !== 'unknown') {
		rightParts.push(h.risk)
	}
	let subtitle = h.agent + ' · ' + h.source
	if (h.cost > 0) {
		subtitle = subtitle + ' · ' + format.usd(h.cost)
	}

	return card([
		ui.row({ w: 'full', gap: 8, align: 'center' }, [
			ui.col({ grow: 1, shrink: true, minW: 0, gap: 2 }, [
				ui.text(h.modelID, STRONG, { truncate: true }),
				ui.text(subtitle, MUTED, { truncate: true }),
			]),
			ui.col({ gap: 1, align: 'end' }, [
				ui.text(pctLabel, { size: 14, weight: 'semibold', color: tone }),
				ui.text('used', MUTED),
			]),
		]),
		track(pct != null ? pct / 100 : 0, tone, 8),
		ui.row({ w: 'full', justify: 'between' }, [
			ui.text(left, MUTED),
			ui.text(rightParts.join(' · '), MUTED),
		]),
	])
}

function breakdownCard(I18n, row) {
	const used = Number(row.ctx) || 0
	const rows = [
		ui.row({ w: 'full', justify: 'between', align: 'center' }, [
			ui.text(I18n.T('context.breakdown'), LABEL),
			ui.text(format.tokens(used) + ' total', MUTED),
		]),
		stackedTrack(row, used),
	]
	for (const cat of SERIES) {
		const val = Number(row[cat.key]) || 0
		const share = used > 0 ? clamp(val / used, 0, 1) : 0
		rows.push(
			ui.row(
				{
					w: 'full',
					gap: 8,
					align: 'center',
					opacity: val === 0 ? 0.4 : 1,
				},
				[
					ui.text(cat.label, MUTED, { w: 84, noWrap: true }),
					ui.col({ grow: 1, shrink: true, minW: 0 }, [track(share, cat.color, 4)]),
					ui.text(format.tokens(val), MUTED, { w: 48, textAlign: 'end' }),
				],
			),
		)
	}
	return card(rows)
}

function providerCard(I18n, live) {
	return card([
		ui.row({ w: 'full', justify: 'between', align: 'center' }, [
			ui.text(I18n.T('context.provider'), LABEL),
			ui.text(format.usd(live.cost), MUTED),
		]),
		ui.row({ w: 'full', gap: 10 }, [
			ui.col({ grow: 1, gap: 4 }, [
				ui.text('Input: ' + format.tokens(live.input), MUTED),
				ui.text('Reasoning: ' + format.tokens(live.reasoning), MUTED),
				ui.text('Cache write: ' + format.tokens(live.cacheWrite), MUTED),
			]),
			ui.col({ grow: 1, gap: 4 }, [
				ui.text('Output: ' + format.tokens(live.output), MUTED),
				ui.text('Cache read: ' + format.tokens(live.cacheRead), MUTED),
			]),
		]),
	])
}

function healthCard(I18n, h, fallbackRisk, hasTotal) {
	const risk = String(h.compactionRisk || fallbackRisk || 'unknown')
	const tone = format.riskColor(risk)
	const nodes = []
	let guidance = ''
	if (risk === 'high') {
		guidance = I18n.T('context.guidance.high')
	} else if (risk === 'medium') {
		guidance = I18n.T('context.guidance.medium')
	} else if (!hasTotal && (Number(h.totalTokens) || 0) > 0) {
		guidance = I18n.T('context.guidance.unknownLimit')
	}
	if (guidance !== '') {
		nodes.push(
			ui.col(
				{
					w: 'full',
					pad: 10,
					gap: 4,
					radius: 8,
					fill: 'surface-1',
					border: tone,
				},
				[
					ui.text(I18n.T('context.guidance'), { size: 12, weight: 'semibold', color: tone }),
					ui.text(guidance, { size: 11, color: 'text-chrome', wrap: true }),
				],
			),
		)
	}
	const hookErr = Number(h.hookErrors) || 0
	let hooksLine = 'Hooks: ' + format.int(Number(h.hookCount) || 0)
	if (hookErr > 0) {
		hooksLine = hooksLine + ' · ' + hookErr + ' err'
	}
	nodes.push(
		card([
			ui.row({ w: 'full', justify: 'between', align: 'center' }, [
				ui.text(I18n.T('context.health'), LABEL),
				ui.text('compaction: ' + risk, { size: 11, weight: 'semibold', color: tone }),
			]),
			ui.row({ w: 'full', gap: 10 }, [
				ui.col({ grow: 1, gap: 4 }, [
					ui.text(hooksLine, MUTED),
					ui.text('Prompt est.: ' + format.tokens(Number(h.promptTokensEst) || 0), MUTED),
				]),
				ui.col({ grow: 1, gap: 4 }, [
					ui.text('Tool calls: ' + format.int(Number(h.toolCalls) || 0), MUTED),
					ui.text('Output est.: ' + format.tokens(Number(h.outputTokensEst) || 0), MUTED),
				]),
			]),
			ui.text('Last hook: ' + format.dash(h.lastHookAt), MUTED),
		]),
	)
	return nodes
}

const context = {}

context.render = function (view, env, sessionId, directory) {
	const entry = rpc.ensure(env.cache, env.Server, env.changed, 'context', sessionId, directory, {
		sessionID: sessionId,
	})
	const healthEntry = rpc.ensure(
		env.cache,
		env.Server,
		env.changed,
		'health',
		sessionId,
		directory,
		{
			sessionID: sessionId,
		},
	)
	const live = liveUsage(env.Sessions, env.Models, sessionId)
	const rows = entry.output != null && typeof entry.output === 'object' ? entry.output.rows : null
	const estimate = Array.isArray(rows) && rows.length > 0 ? rows[0] : null
	const header = live
		? {
				modelID: live.modelID,
				agent: live.agent,
				source: live.source,
				used: live.used,
				usable: live.usable,
				reserve: live.reserve,
				pct: live.pct,
				cost: live.cost,
				risk: live.risk,
			}
		: estimate
			? estimateHeader(estimate)
			: null

	let statusText
	if (live) {
		statusText = env.I18n.T('context.live')
	} else if (entry.ok && estimate) {
		statusText = env.I18n.T('context.estimateOk')
	} else if (entry.loading) {
		statusText = env.I18n.T('loading')
	} else if (entry.error) {
		statusText = env.I18n.T('context.estimateFail')
	} else {
		statusText = env.I18n.T('context.estimateNone')
	}

	const body = [
		ui.row({ w: 'full', gap: 8, align: 'center' }, [
			ui.text(statusText, MUTED, { grow: 1, shrink: true, wrap: true }),
			ui.button({
				key: 'omg-context-refresh',
				text:
					entry.loading || healthEntry.loading
						? env.I18n.T('context.refreshing')
						: env.I18n.T('context.refresh'),
				variant: 'neutral',
				size: 'small',
				disabled: entry.loading || healthEntry.loading,
				onPress: view.Handler(() => {
					rpc.ensure(
						env.cache,
						env.Server,
						env.changed,
						'context',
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
			}),
		]),
	]

	if (header) {
		body.push(usageCard(header))
	} else if (entry.loading) {
		body.push(
			ui.row({ w: 'full', gap: 8, py: 12, align: 'center' }, [
				ui.loader({ size: 16 }),
				ui.text(env.I18n.T('loading'), MUTED),
			]),
		)
	} else if (!entry.ok) {
		const message =
			entry.error && entry.error !== ''
				? env.I18n.T('error.generic', { message: entry.error })
				: env.I18n.T('error.rpc')
		body.push(ui.text(message, { size: 12, color: 'status-danger', wrap: true }))
	} else {
		body.push(ui.text(env.I18n.T('empty.context'), MUTED))
	}

	if (estimate) {
		body.push(breakdownCard(env.I18n, estimate))
	}

	if (live) {
		body.push(providerCard(env.I18n, live))
	}

	if (
		healthEntry.output != null &&
		typeof healthEntry.output === 'object' &&
		healthEntry.output.data != null &&
		typeof healthEntry.output.data === 'object'
	) {
		const h = healthEntry.output.data
		const fallbackRisk = header ? header.risk : 'unknown'
		const hasTotal = header != null && header.usable > 0
		for (const node of healthCard(env.I18n, h, fallbackRisk, hasTotal)) {
			body.push(node)
		}
	}

	if (estimate && estimate.updatedAt) {
		const foot = live ? 'usage + estimate' : 'estimate'
		body.push(
			ui.text(foot + ' · updated ' + format.dash(estimate.updatedAt), {
				size: 10,
				color: 'text-weak',
			}),
		)
	}

	return ui.col({ w: 'full', gap: 10, grow: 1, scrollY: true }, body)
}

module.exports = context
