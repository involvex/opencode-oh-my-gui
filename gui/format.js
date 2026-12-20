// Number / token / risk formatting helpers (Oh My GUI parity).

function clamp(n, lo, hi) {
	return Math.min(hi, Math.max(lo, n))
}

const format = {}

format.int = function (n) {
	const v = Math.floor(n + 0.5)
	const sign = v < 0 ? '-' : ''
	const s = String(Math.abs(v))
	const out = []
	let i = s.length
	let group = 0
	while (i > 0) {
		out.unshift(s.charAt(i - 1))
		group += 1
		if (group === 3 && i > 1) {
			out.unshift(',')
			group = 0
		}
		i -= 1
	}
	return sign + out.join('')
}

/** Compact tokens: 123.1k, 1.2M (same idea as Oh My GUI formatTokens). */
format.tokens = function (n) {
	const v = Math.abs(n)
	const sign = n < 0 ? '-' : ''
	if (v < 1000) {
		return sign + String(Math.floor(v + 0.5))
	}
	if (v < 1_000_000) {
		const k = v / 1000
		if (k >= 100) {
			return sign + k.toFixed(0) + 'k'
		}
		return sign + k.toFixed(1) + 'k'
	}
	const m = v / 1_000_000
	if (m >= 100) {
		return sign + m.toFixed(0) + 'M'
	}
	return sign + m.toFixed(1) + 'M'
}

format.usd = function (n) {
	return '$' + Number(n).toFixed(2)
}

format.pct = function (used, usable) {
	if (usable <= 0) {
		return '—'
	}
	return clamp((used / usable) * 100, 0, 999).toFixed(0) + '%'
}

format.pctNumber = function (used, usable) {
	if (usable <= 0) {
		return null
	}
	return clamp((used / usable) * 100, 0, 999)
}

format.dash = function (value) {
	if (value == null) {
		return '—'
	}
	const s = String(value)
	if (s === '') {
		return '—'
	}
	return s
}

format.risk = function (pct) {
	if (pct == null) {
		return 'unknown'
	}
	if (pct >= 90) {
		return 'high'
	}
	if (pct >= 70) {
		return 'medium'
	}
	return 'low'
}

format.riskColor = function (risk) {
	if (risk === 'high') {
		return 'status-danger'
	}
	if (risk === 'medium') {
		return 'status-warning'
	}
	if (risk === 'low') {
		return 'status-success'
	}
	return 'text-weak'
}

format.pctColor = function (pct) {
	return format.riskColor(format.risk(pct))
}

module.exports = format
