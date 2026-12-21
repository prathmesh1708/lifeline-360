module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [
    [
      // Reads the app's .env at build time and inlines the values as
      // `import { API_URL } from '@env'` (see src/types/env.d.ts).
      //
      // Which file: `.env` always, plus `.env.<mode>` layered on top, where
      // mode is APP_ENV, else BABEL_ENV/NODE_ENV. A release bundle therefore
      // picks up `.env.production` on its own; force it with APP_ENV=production.
      // `.env.local` (and `.env.<mode>.local`) override both and are yours
      // alone. An empty value counts as unset and falls back in config.ts.
      //
      // Values are baked into the bundle, so after editing a .env restart
      // Metro with `npm start -- --reset-cache`.
      'module:react-native-dotenv',
      {
        envName: 'APP_ENV',
        moduleName: '@env',
        path: '.env',
        // Only names already in a .env file may be overridden from the shell,
        // so stray build-tool variables never reach the bundle.
        safe: true,
        allowUndefined: true,
      },
    ],
  ],
};
