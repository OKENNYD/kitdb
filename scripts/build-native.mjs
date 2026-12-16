import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const addonSrcDir = path.join(rootDir, 'native', 'addon');
const buildDir = path.join(rootDir, 'native', 'build');
const releaseDir = path.join(buildDir, 'Release');

const require = createRequire(import.meta.url);
const nodeApiHeaders = require('node-api-headers');
const headersDir = nodeApiHeaders.include_dir;
const defFile = nodeApiHeaders.def_paths?.node_api_def;

function findVsDevVars() {
  const roots = [
    process.env['ProgramFiles'],
    process.env['ProgramFiles(x86)'],
  ].filter(Boolean);
  const versions = ['18', '2022', '2019'];
  const editions = ['Community', 'Professional', 'Enterprise', 'BuildTools'];

  for (const r of roots) {
    for (const v of versions) {
      for (const e of editions) {
        const candidate = path.join(
          r,
          'Microsoft Visual Studio',
          v,
          e,
          'VC',
          'Auxiliary',
          'Build',
          'vcvars64.bat'
        );
        if (fs.existsSync(candidate)) {
          return candidate;
        }
      }
    }
  }
  return null;
}

fs.mkdirSync(releaseDir, { recursive: true });

if (process.platform === 'win32') {
  const vcvars = findVsDevVars();
  if (!vcvars) {
    console.error('Could not find Visual Studio vcvars64.bat.');
    process.exit(1);
  }
  const nodeApiLib = path.join(buildDir, 'node_api.lib');
  const libCmd = `lib /nologo /def:"${defFile}" /out:"${nodeApiLib}" /machine:x64`;
  const cmakeConfigure = [
    'cmake',
    '-G "NMake Makefiles"',
    '-DCMAKE_BUILD_TYPE=Release',
    '-DCMAKE_POLICY_DEFAULT_CMP0141=NEW',
    '-DCMAKE_MSVC_DEBUG_INFORMATION_FORMAT=Embedded',
    '-DCMAKE_C_FLAGS="/nologo /DWIN32 /D_WINDOWS /Z7"',
    '-DCMAKE_CXX_FLAGS="/nologo /DWIN32 /D_WINDOWS /Z7"',
    `-DNODE_API_HEADERS_DIR="${headersDir.replace(/\\/g, '/')}"`,
    `-DNODE_API_LIB="${nodeApiLib.replace(/\\/g, '/')}"`,
    `-S "${addonSrcDir}"`,
    `-B "${buildDir}"`,
  ].join(' ');
  const cmakeBuild = `cmake --build "${buildDir}" --target kitdb_native`;

  const fullCmd = `cmd.exe /c "call "${vcvars}" && ${libCmd} && ${cmakeConfigure} && ${cmakeBuild}"`;
  console.log('[kitdb] Building native C++ KitDB addon on Windows...');
  execSync(fullCmd, { stdio: 'inherit', cwd: rootDir });

  const builtNode = path.join(buildDir, 'kitdb_native.node');
  const targetNode = path.join(releaseDir, 'kitdb_native.node');
  if (fs.existsSync(builtNode)) {
    fs.copyFileSync(builtNode, targetNode);
    console.log(`[kitdb] Native addon ready: ${targetNode}`);
  }
} else {
  console.log('[kitdb] Building native C++ KitDB addon with CMake...');
  execSync(
    `cmake -DCMAKE_BUILD_TYPE=Release -DNODE_API_HEADERS_DIR="${headersDir}" -S "${addonSrcDir}" -B "${buildDir}" && cmake --build "${buildDir}" --target kitdb_native`,
    { stdio: 'inherit', cwd: rootDir }
  );
  const builtNode = path.join(buildDir, 'kitdb_native.node');
  const targetNode = path.join(releaseDir, 'kitdb_native.node');
  if (fs.existsSync(builtNode)) {
    fs.copyFileSync(builtNode, targetNode);
    console.log(`[kitdb] Native addon ready: ${targetNode}`);
  }
}
