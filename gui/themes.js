// Ports of @involvex/oh-my-gui themes for Rune ctx.AddTheme.
// They show in Settings › Appearance as "oh-my-rune: …".

function variant(neutral, primary, success, warning, err, info, interactive, diffAdd, diffDelete) {
	return {
		seeds: {
			neutral,
			primary,
			success,
			warning,
			error: err,
			info,
			interactive,
			diffAdd: diffAdd || success,
			diffDelete: diffDelete || err,
		},
	}
}

const SPECS = [
	{
		id: 'oh-my-gui',
		name: 'Oh My GUI',
		light: variant('#f4f6f8', '#3b6ea5', '#2f8f6b', '#c47d1a', '#c44b4b', '#4a7a9b', '#3b6ea5'),
		dark: variant('#12171f', '#6ea8d9', '#4ade80', '#fbbf24', '#f87171', '#67b3d9', '#6ea8d9'),
	},
	{
		id: 'oh-my-gui-dawn',
		name: 'Oh My GUI Dawn',
		light: variant('#faf7f2', '#b56a3c', '#4d8b5a', '#c4922a', '#b54a4a', '#5a7d9a', '#b56a3c'),
		dark: variant('#1a1612', '#e0a070', '#7dba88', '#e0b860', '#e08080', '#8aabb8', '#e0a070'),
	},
	{
		id: 'oh-my-gui-hacker',
		name: 'Oh My GUI Hacker',
		light: variant(
			'#eef6ee',
			'#0f8a3c',
			'#1a9b4a',
			'#9a8a12',
			'#c42828',
			'#1a7a5c',
			'#0f8a3c',
			'#2a9b5a',
			'#c42828',
		),
		dark: variant(
			'#050805',
			'#2eff6a',
			'#2eff6a',
			'#c8e050',
			'#ff5555',
			'#00ff88',
			'#2eff6a',
			'#2eff6a',
			'#ff5555',
		),
	},
	{
		id: 'oh-my-gui-hacker-amoled',
		name: 'Oh My GUI Hacker AMOLED',
		light: variant(
			'#f5faf5',
			'#007a28',
			'#008a30',
			'#8a7a00',
			'#b00000',
			'#00664a',
			'#007a28',
			'#008a30',
			'#b00000',
		),
		dark: variant(
			'#000000',
			'#2eff6a',
			'#2eff6a',
			'#c8e050',
			'#ff5555',
			'#00ff88',
			'#2eff6a',
			'#2eff6a',
			'#ff5555',
		),
	},
]

const themes = {}

themes.register = function (ctx) {
	const Console = ctx.GetService('Console')
	let added = 0
	for (const spec of SPECS) {
		try {
			ctx.AddTheme(spec)
			added += 1
		} catch (err) {
			Console.Warn('oh-my-rune theme "' + spec.id + '" failed: ' + String(err))
		}
	}
	Console.Log(
		'oh-my-rune: registered ' + added + '/' + SPECS.length + ' themes (Settings › Appearance)',
	)
}

module.exports = themes
