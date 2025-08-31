import { spawn, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

function findNatsServerBinary(): string | null {
  const envPath = process.env.NATS_SERVER_PATH;
  if (envPath && fs.existsSync(envPath)) return envPath;

  const localPath = path.resolve(process.cwd(), 'nats-server');
  if (fs.existsSync(localPath)) return localPath;

  try {
    const which = spawnSync('which', ['nats-server'], { encoding: 'utf8' });
    if (which.status === 0) {
      const p = which.stdout.trim();
      if (p) return p;
    }
  } catch {}

  return null;
}

function isAlive(pid: number): boolean {
  try { return process.kill(pid, 0); } catch { return false; }
}

async function main() {
  const port = Number(process.env.NATS_PORT || '4222');
  const pidFile = path.resolve(process.cwd(), '.nats.pid');

  if (fs.existsSync(pidFile)) {
    try {
      const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
      if (Number.isFinite(pid) && isAlive(pid)) {
        console.log(`nats-server already running (pid ${pid}) on port ${port} (pid file: ${pidFile})`);
        process.exit(0);
      }
    } catch {}
  }

  const bin = findNatsServerBinary();
  if (!bin) {
    console.error('Could not find nats-server on PATH or ./nats-server.');
    console.error('Install options:');
    console.error('- macOS:  brew install nats-io/nats/nats-server');
    console.error('- Linux:  download from https://github.com/nats-io/nats-server/releases and place in PATH');
    console.error('- Go:     go install github.com/nats-io/nats-server/v2@latest (ensure $GOPATH/bin on PATH)');
    console.error('Or set NATS_SERVER_PATH to the absolute path of the nats-server binary.');
    process.exit(1);
  }

  const args = ['-p', String(port)];
  const child = spawn(bin, args, { stdio: 'ignore', detached: true });
  child.unref();

  // Write PID
  try { fs.writeFileSync(pidFile, String(child.pid)); } catch {}

  console.log(`Started nats-server (pid ${child.pid}) on port ${port} using binary: ${bin}`);
}

main().catch((e) => { console.error(e); process.exit(1); });

