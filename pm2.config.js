const path = require('path');
const os = require('os');

module.exports = {
  apps: [{
    name: "cellclaw",
    script: "index.js",
    cwd: __dirname,
    interpreter: "node",
    node_args: "--max-old-space-size=512",
    max_memory_restart: "450M",
    restart_delay: parseInt(process.env.CELLCLAW_RESTART_DELAY) || 5000,
    autorestart: true,
    watch: false,
    log_file: path.join(os.homedir(), '.cellclaw/logs/cellclaw.log'),
    error_file: path.join(os.homedir(), '.cellclaw/logs/error.log'),
    env: { 
      NODE_ENV: "production",
      CELLCLAW_HOME: path.join(os.homedir(), '.cellclaw')
    }
  }]
};
