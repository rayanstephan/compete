// Address of the online server. If this is empty, the "Play with friends" button is hidden and
// everything else still works. See server/README.md.
export const SERVER = 'https://compete.cooked-jet-fighter.workers.dev';

// While developing, http://localhost:8080/?server=http://localhost:8787 uses a server on this computer.
const local = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('server');
export const server = () => (local || SERVER).replace(/\/$/, '');
