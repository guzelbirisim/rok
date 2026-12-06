// `npm run dev` runs this: development unless the shell says otherwise. Everything else (`npm start`,
// the image) defaults to production, so dev-only features never open by accident.
process.env.NODE_ENV ??= 'development';
// Imported after the line above: main reads the environment as it loads.
void import('./main');
