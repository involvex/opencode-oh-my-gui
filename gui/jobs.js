// Jobs tab: background jobs + automations via the OpenCode REST API.
// Electron Oh My GUI reads these through the desktop client; Rune calls the
// same HTTP endpoints directly with Server.RequestAsync, so no server RPC
// changes are needed.
//
// Endpoints (OpenCode 2.x):
//   GET    /api/experimental/job?sessionID=...&descendants=true
//   GET    /api/experimental/automation?sessionID=...
//   POST   /api/experimental/automation/{id}/run | /pause | /resume
//   DELETE /api/experimental/automation/{id}

const ui = require('@opencode/ui')
const format = require('./format')

const STALE_MS = 4000

const jobs = {}

function key(prefix, sessionId) {
	return prefix + ':' + sessionId
}

function empty() {
	return { ok: false, loading: false, error: null, output: null, attempt: 0, fetchedAt: 0 }
}

function isRunning(kind, status) {
	const s = String(status || '').toLowerCase()
	if (s === 'running' || s === 'pending' || s === 'timeout') {
		return true
	}
	// Shell `timeout` stays alive server-side: still running, not failed.
	if (kind === 'shell' && s === 'timeout') {
		return true
	}
	return false
}

function displayStatus(kind, status) {
	const s = String(status || '')
	const lower = s.toLowerCase()
	if (lower === 'timeout' || lower === 'pending') {
		return 'running'
	}
	return s === '' ? 'unknown' : s
}

function statusTone(status) {
	const s = String(status || '').toLowerCase()
	if (s === 'error' || s === 'failed') {
		return 'status-danger'
	}
	if (s === 'running' || s === 'pending' || s === 'timeout' || s === 'active') {
		return 'status-warning'
	}
	if (s === 'completed' || s === 'succeeded' || s === 'done') {
		return 'status-success'
	}
	return 'text-weak'
}

/**
 * GET helper. REST endpoints return `{ data: ... }`, not the RPC `{ output }`
 * envelope, so unwrap `.json.data` first.
 */
function restGet(Server, changed, cache, k, path, force) {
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

function ensureJobs(Server, changed, cache, sessionId, force) {
	if (sessionId === '') {
		return empty()
	}
	return restGet(
		Server,
		changed,
		cache,
		key('jobs', sessionId),
		'/api/experimental/job?sessionID=' + Server.EncodeUri(sessionId) + '&descendants=true',
		force,
	)
}

function ensureAutomations(Server, changed, cache, sessionId, force) {
	if (sessionId === '') {
		return empty()
	}
	return restGet(
		Server,
		changed,
		cache,
		key('automations', sessionId),
		'/api/experimental/automation?sessionID=' + Server.EncodeUri(sessionId),
		force,
	)
}

function liveRows(Sessions, sessionId) {
	let session = null
	try {
		session = Sessions.Get(sessionId)
	} catch (err) {
		session = null
	}
	const background = session != null && Array.isArray(session.background) ? session.background : []
	return background.map((t) => ({
		id: String(t.id || ''),
		kind: String(t.type || 'job'),
		status: 'running',
		title: String(t.label || t.agent || t.type || 'job'),
		source: 'live',
	}))
}

const MUTED = { size: 12, color: 'text-weak' }
const STRONG = { size: 13, weight: 'semibold', color: 'text-strong' }

function notice(text) {
	return ui.text(text, { size: 13, color: 'text-weak', wrap: true, py: 12 })
}

function rowCard(children, rowKey) {
	return ui.col(
		{
			key: rowKey,
			w: 'full',
			pad: 10,
			gap: 4,
			radius: 6,
			fill: 'surface-1',
			border: 'border-weak',
		},
		children,
	)
}

function actionButton(view, env, sessionId, automationId, action, label, busyId) {
	const busy = busyId === automationId + ':' + action || busyId === automationId
	return ui.button({
		key: 'omg-auto-' + action + '-' + automationId,
		text: busy ? '…' : label,
		variant: 'neutral',
		size: 'small',
		disabled: busyId !== '',
		onPress: view.Handler(() => {
			runAutomationAction(env, sessionId, automationId, action)
		}),
	})
}

function runAutomationAction(env, sessionId, automationId, action) {
	const k = key('automation-busy', sessionId)
	env.cache[k] = automationId + ':' + action
	env.changed.Fire()
	const path =
		action === 'delete'
			? '/api/experimental/automation/' + env.Server.EncodeUri(automationId)
			: '/api/experimental/automation/' + env.Server.EncodeUri(automationId) + '/' + action
	const method = action === 'delete' ? 'DELETE' : 'POST'
	task.spawn(async () => {
		const res = (await env.Server.RequestAsync(method, path)) || {
			ok: false,
			status: 0,
			error: 'no response',
		}
		delete env.cache[k]
		if (!res.ok) {
			env.cache[key('automation-error', sessionId)] = res.error
				? String(res.error)
				: 'HTTP ' + res.status
		} else {
			delete env.cache[key('automation-error', sessionId)]
		}
		ensureJobs(env.Server, env.changed, env.cache, sessionId, true)
		ensureAutomations(env.Server, env.changed, env.cache, sessionId, true)
		env.changed.Fire()
	})
}

function renderJobRow(view, env, sessionId, row, index) {
	const status = displayStatus(row.kind, row.status)
	return rowCard(
		[
			ui.row({ w: 'full', gap: 8, align: 'center' }, [
				ui.text(format.dash(row.kind), STRONG, { noWrap: true }),
				ui.text(format.dash(row.title), MUTED, { truncate: true, shrink: true }),
				ui.spacer(),
				ui.text(status, { size: 11, color: statusTone(status), noWrap: true }),
			]),
			row.detail
				? ui.text(format.dash(row.detail), { size: 11, color: 'text-weak', wrap: true })
				: null,
			ui.text(
				(row.source === 'live' ? 'live' : 'history') + (row.started ? ' · ' + row.started : ''),
				{ size: 11, color: 'text-weak' },
			),
		].filter((n) => n != null),
		'job-' + index + '-' + String(row.id),
	)
}

function normalizeJob(j, sessionId) {
	const id = String((j && j.id) || '')
	if (id === '') {
		return null
	}
	const kind = String((j && j.kind) || 'job')
	const status = String((j && j.status) || 'unknown')
	const title =
		String(
			(j && (j.title || j.description || j.command || j.agent || j.path || j.kind)) || 'job',
		) || 'job'
	let detail = ''
	if (kind === 'shell' && j.command) {
		detail = String(j.command)
	} else if (kind === 'subagent') {
		const parts = []
		if (j.agent) {
			parts.push(String(j.agent))
		}
		if (j.description && j.description !== j.title) {
			parts.push(String(j.description))
		}
		detail = parts.join(' · ')
	} else if (kind === 'image') {
		const parts = []
		if (j.model) {
			parts.push(String(j.model))
		}
		if (j.path) {
			parts.push(String(j.path))
		}
		detail = parts.join(' · ')
	}
	let started = ''
	if (j && j.time && typeof j.time.started === 'number') {
		const sec = Math.max(0, Math.floor((Date.now() - j.time.started) / 1000))
		started = sec < 60 ? sec + 's ago' : sec < 3600 ? Math.floor(sec / 60) + 'm ago' : 'older'
	}
	return { id, kind, status, title, detail, started, source: 'history' }
}

function triggerLabel(trigger) {
	if (trigger == null || typeof trigger !== 'object') {
		return 'unknown'
	}
	const type = String(trigger.type || '')
	if (type === 'at') {
		return 'at ' + String(trigger.at || '')
	}
	if (type === 'every') {
		return 'every ' + String(trigger.every || '')
	}
	if (type === 'cron') {
		return 'cron ' + String(trigger.cron || '')
	}
	if (type === 'event') {
		return 'event ' + String(trigger.server || '') + '/' + String(trigger.event || '')
	}
	return type || 'unknown'
}

function renderAutomationRow(view, env, sessionId, row, index, busyId) {
	const status = String(row.status || 'unknown')
	const lower = status.toLowerCase()
	const isTimer =
		row.triggerType === 'at' || row.triggerType === 'every' || row.triggerType === 'cron'
	const buttons = []
	if (lower === 'active' && isTimer) {
		buttons.push(actionButton(view, env, sessionId, row.id, 'run', 'Run now', busyId))
	}
	if (lower === 'active') {
		buttons.push(actionButton(view, env, sessionId, row.id, 'pause', 'Pause', busyId))
	}
	if (lower === 'paused') {
		buttons.push(actionButton(view, env, sessionId, row.id, 'resume', 'Resume', busyId))
	}
	buttons.push(actionButton(view, env, sessionId, row.id, 'delete', 'Delete', busyId))
	return rowCard(
		[
			ui.row({ w: 'full', gap: 8, align: 'center' }, [
				ui.text(format.dash(row.name), STRONG, { truncate: true, shrink: true }),
				ui.spacer(),
				ui.text(status, { size: 11, color: statusTone(status), noWrap: true }),
			]),
			ui.text(
				triggerLabel(row.trigger) +
					(row.runCount ? ' · ' + row.runCount + ' runs' : '') +
					(row.lastOutcome ? ' · ' + row.lastOutcome : ''),
				{ size: 11, color: 'text-weak', wrap: true },
			),
			ui.row({ w: 'full', gap: 6, wrap: true }, buttons),
		],
		'auto-' + index + '-' + String(row.id),
	)
}

jobs.render = function (view, env, sessionId) {
	if (sessionId === '') {
		return notice(env.I18n.T('empty.session'))
	}
	const jobEntry = ensureJobs(env.Server, env.changed, env.cache, sessionId, false)
	const autoEntry = ensureAutomations(env.Server, env.changed, env.cache, sessionId, false)
	const busyId = String(env.cache[key('automation-busy', sessionId)] || '')
	const actionError = env.cache[key('automation-error', sessionId)]

	const live = liveRows(env.Sessions, sessionId)
	const history = []
	if (jobEntry.ok && Array.isArray(jobEntry.output)) {
		const seen = {}
		for (const t of live) {
			seen[t.id] = true
		}
		for (const j of jobEntry.output) {
			const row = normalizeJob(j, sessionId)
			if (row != null && !seen[row.id]) {
				history.push(row)
			}
		}
	}
	const merged = live.concat(history)
	const running = merged.filter((r) => isRunning(r.kind, r.status)).length

	let autos = []
	if (autoEntry.ok && Array.isArray(autoEntry.output)) {
		autos = autoEntry.output
			.map((a) => {
				const id = String((a && a.id) || '')
				if (id === '') {
					return null
				}
				const trigger = (a && a.trigger) || null
				return {
					id,
					name: String((a && (a.name || a.id)) || id),
					status: String((a && a.status) || 'unknown'),
					triggerType: String((trigger && trigger.type) || ''),
					trigger,
					runCount: typeof (a && a.runCount) === 'number' ? a.runCount : 0,
					lastOutcome: a && a.lastOutcome ? String(a.lastOutcome) : '',
				}
			})
			.filter((r) => r != null)
	}

	const header = ui.row({ w: 'full', gap: 8, align: 'center' }, [
		ui.text(
			running +
				' running' +
				(jobEntry.ok ? ' · ' + history.length + ' listed' : '') +
				(autoEntry.ok ? ' · ' + autos.length + ' automations' : ''),
			MUTED,
			{ grow: 1, wrap: true },
		),
		ui.button({
			key: 'omg-jobs-refresh',
			text: jobEntry.loading || autoEntry.loading ? 'Refreshing…' : env.I18n.T('refresh'),
			variant: 'neutral',
			size: 'small',
			disabled: jobEntry.loading || autoEntry.loading,
			onPress: view.Handler(() => {
				ensureJobs(env.Server, env.changed, env.cache, sessionId, true)
				ensureAutomations(env.Server, env.changed, env.cache, sessionId, true)
			}),
		}),
	])

	const body = [header]
	if (actionError) {
		body.push(ui.text(String(actionError), { size: 12, color: 'status-danger', wrap: true }))
	}
	if (!jobEntry.ok && !jobEntry.loading) {
		body.push(
			ui.text(
				jobEntry.error && jobEntry.error !== ''
					? env.I18n.T('error.generic', { message: jobEntry.error })
					: env.I18n.T('error.rpc'),
				{ size: 12, color: 'status-danger', wrap: true },
			),
		)
	} else {
		if (merged.length === 0 && !jobEntry.loading) {
			body.push(notice(env.I18n.T('empty.jobs.none')))
		}
		for (let i = 0; i < merged.length; i++) {
			body.push(renderJobRow(view, env, sessionId, merged[i], i))
		}
	}

	body.push(
		ui.text(env.I18n.T('jobs.automations'), {
			size: 12,
			weight: 'semibold',
			color: 'text-strong',
		}),
	)
	if (!autoEntry.ok && !autoEntry.loading) {
		body.push(
			ui.text(
				autoEntry.error && autoEntry.error !== ''
					? env.I18n.T('error.generic', { message: autoEntry.error })
					: env.I18n.T('jobs.automations.unsupported'),
				{ size: 12, color: 'text-weak', wrap: true },
			),
		)
	} else {
		if (autos.length === 0 && !autoEntry.loading) {
			body.push(notice(env.I18n.T('jobs.automations.none')))
		}
		for (let i = 0; i < autos.length; i++) {
			body.push(renderAutomationRow(view, env, sessionId, autos[i], i, busyId))
		}
	}

	return ui.col({ w: 'full', gap: 8, grow: 1, scrollY: true }, body)
}

module.exports = jobs
