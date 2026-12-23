// Address of the online server, for example 'https://compete.example.workers.dev'. While it is empty
// the "Play with friends" button stays hidden and everything else works. See server/README.md.
export const SERVER = '';

// While developing, http://localhost:8080/?server=http://localhost:8787 uses a server on this computer.
const local = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('server');
export const server = () => (local || SERVER).replace(/\/$/, '');
