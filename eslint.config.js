import eslint from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
	{
		// Global ignores: the stale Vite bundle and gui/ Rune Psychoscript
		// (CommonJS require/module + host globals like task), which is
		// typechecked by the Desktop plugin spec, not by this TS setup.
		ignores: ['dist/**', 'gui/**'],
	},
	eslint.configs.recommended,
	...tseslint.configs.recommended,
	{
		languageOptions: {
			parserOptions: {
				tsconfigRootDir: import.meta.dirname,
			},
		},
		rules: {
			'@typescript-eslint/no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
					varsIgnorePattern: '^_',
				},
			],
		},
	},
)
