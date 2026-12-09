const fs = require('node:fs');
const path = require('node:path');

const configureUserData = (app) => {
  const legacyUserData = path.join(app.getPath('appData'), 'CyberCat');
  // Reuse the whole profile so Chromium storage and the editable workspace stay together.
  // This must run before the single-instance lock and before Electron becomes ready.
  if (fs.existsSync(legacyUserData) && fs.statSync(legacyUserData).isDirectory()) {
    app.setPath('userData', legacyUserData);
  }
  return app.getPath('userData');
};

const prepareWorkspace = ({ isPackaged, repoRoot, userDataPath, resourcesPath }) => {
  if (!isPackaged) return repoRoot;

  const workspaceRoot = path.join(userDataPath, 'workspace');
  const defaultsRoot = path.join(resourcesPath, 'defaults');
  fs.mkdirSync(workspaceRoot, { recursive: true });

  for (const folder of ['commands', 'prompts']) {
    fs.cpSync(path.join(defaultsRoot, folder), path.join(workspaceRoot, folder), {
      recursive: true,
      force: false,
      errorOnExist: false,
    });
  }

  const envPath = path.join(workspaceRoot, '.env');
  if (!fs.existsSync(envPath)) {
    fs.copyFileSync(path.join(defaultsRoot, '.env.example'), envPath);
  }

  return workspaceRoot;
};

module.exports = { configureUserData, prepareWorkspace };
