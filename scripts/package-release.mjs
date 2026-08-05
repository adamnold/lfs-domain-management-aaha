import { chmod, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { packager } from '@electron/packager'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const projectDirectory = path.resolve(scriptDirectory, '..')
const packageJson = JSON.parse(await readFile(path.join(projectDirectory, 'package.json'), 'utf8'))
const electronPackageJson = JSON.parse(
  await readFile(path.join(projectDirectory, 'node_modules', 'electron', 'package.json'), 'utf8'),
)
const platform = process.env.BUILD_PLATFORM || process.platform
const arch = process.env.BUILD_ARCH || process.arch
const iconExtension = platform === 'win32' ? 'ico' : platform === 'darwin' ? 'icns' : 'png'
const bundleName = 'Local-First-Domain-Management'

const outputPaths = await packager({
  dir: projectDirectory,
  name: bundleName,
  out: path.join(projectDirectory, 'out'),
  platform,
  arch,
  electronVersion: electronPackageJson.version,
  appVersion: packageJson.version,
  buildVersion: packageJson.version,
  appBundleId: 'com.aaha.lfs-domain-management-aaha',
  appCopyright: 'Copyright 2026 Technology Biased LLC. All rights reserved.',
  executableName: 'lfs-domain-management-aaha',
  icon: path.join(projectDirectory, 'assets', `lfs-domain-management-aaha.${iconExtension}`),
  asar: true,
  overwrite: true,
  prune: true,
  ignore: [
    /^\/(?:\.git|\.github|\.flatpak-builder|build|node_modules|out|release-artifacts|src|public|scripts|tests)(?:\/|$)/,
    /^\/(?:eslint\.config\.js|tsconfig(?:\.[^.]+)?\.json|vite\.config\.ts|package-lock\.json)$/,
  ],
  win32metadata: {
    CompanyName: 'Technology Biased LLC',
    FileDescription: 'Local-First Domain Management',
    InternalName: 'lfs-domain-management-aaha',
    OriginalFilename: 'lfs-domain-management-aaha.exe',
    ProductName: 'Local-First Domain Management',
  },
})

for (const outputPath of outputPaths) {
  await chmod(outputPath, 0o755)
  console.log(`Packaged ${platform}/${arch}: ${outputPath}`)
}
