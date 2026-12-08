const path = require('node:path');
const ts = require('typescript');
const ForkTsCheckerWebpackPlugin = require('fork-ts-checker-webpack-plugin');

const copyChange = (change) => ({
  ...change,
  ...(change.changedFiles && { changedFiles: [...change.changedFiles] }),
  ...(change.deletedFiles && { deletedFiles: [...change.deletedFiles] }),
});

const canonicalPath = (file) => {
  const normalized = path.normalize(path.resolve(file));
  return ts.sys.useCaseSensitiveFileNames ? normalized : normalized.toLowerCase();
};

const readRoots = (configPath) => ts.getParsedCommandLineOfConfigFile(configPath, {}, {
  ...ts.sys,
  onUnRecoverableConfigFileDiagnostic: () => {
    // The checker reports config diagnostics. This hook only refreshes roots.
  },
})?.fileNames.map(canonicalPath).sort();

const createTypecheckRootRefresh = (configFile) => {
  const configPath = path.resolve(configFile);
  let previousRoots;

  return (change = {}) => {
    const nextChange = copyChange(change);
    const roots = readRoots(configPath);
    if (!roots) return nextChange;
    const signature = JSON.stringify(roots);
    const changed = previousRoots !== undefined && previousRoots !== signature;
    previousRoots = signature;
    if (changed) {
      const changedFiles = nextChange.changedFiles ?? [];
      if (!changedFiles.some((file) => canonicalPath(file) === canonicalPath(configPath))) {
        changedFiles.push(configPath);
      }
      nextChange.changedFiles = changedFiles;
    }
    return nextChange;
  };
};

class RefreshTypecheckRootsPlugin {
  constructor(configFile) {
    this.configFile = configFile;
  }

  apply(compiler) {
    // Checker 9.1.0 clears its old config before comparing roots, so newly
    // imported files can retain a stale composite root list (TS6307).
    // Pair this hook with solution-builder mode: its config-file watchers
    // refresh the root list, including any older builder still registered.
    ForkTsCheckerWebpackPlugin.getCompilerHooks(compiler).start.tap(
      'RefreshTypecheckRootsPlugin',
      createTypecheckRootRefresh(this.configFile),
    );
  }
}

const createWebTypecheckPlugins = (configFile) => {
  const configPath = path.resolve(configFile);
  return [
    new ForkTsCheckerWebpackPlugin({
      typescript: { configFile: configPath, build: true, mode: 'readonly' },
    }),
    new RefreshTypecheckRootsPlugin(configPath),
  ];
};

module.exports = { createTypecheckRootRefresh, RefreshTypecheckRootsPlugin, createWebTypecheckPlugins };
