import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createMockServer } from './server.mjs';

const server = createMockServer();
server.listen(4311, '127.0.0.1');
await once(server, 'listening');
console.log('Claims mock listening on http://127.0.0.1:4311');
const angular = spawn(process.execPath, ['node_modules/@angular/cli/bin/ng.js', 'serve', '--port', '4310'], {
  stdio: 'inherit',
});
let stopping = false;
function stop(status = 0) {
  if (stopping) return;
  stopping = true;
  angular.kill();
  server.closeAllConnections();
  server.close();
  process.exitCode = status;
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
angular.once('exit', code => stop(code ?? 1));
angular.once('error', error => {
  console.error(error.message);
  stop(1);
});
