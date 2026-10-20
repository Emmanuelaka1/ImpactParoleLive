#!/usr/bin/env node
// Archives the already-built app directory; never invokes an installer.
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
const require = createRequire(import.meta.url)
const { path7za } = require('7zip-bin')
const root = process.cwd()
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const dist = join(root, 'dist')
const exe = join(dist, 'win-unpacked', 'ImpactParoleLive.exe')
const output = join(dist, `ImpactParoleLive-${version}-win-x64-portable.zip`)
const temporary = join(dist, `portable-${Date.now()}.zip`)
if (!existsSync(exe)) throw new Error('Construire dist/win-unpacked avant de créer le ZIP.')
const options = { cwd: dist, stdio: 'inherit', windowsHide: true }
execFileSync(path7za, ['a', '-tzip', '-mx=5', temporary, 'win-unpacked'], options)
execFileSync(path7za, ['t', temporary], options)
renameSync(temporary, output)
const sha256 = createHash('sha256').update(readFileSync(output)).digest('hex')
writeFileSync(`${output}.sha256`, `${sha256}  ${output.split(/[\\/]/).pop()}\n`)
mkdirSync(join(root, 'artifacts/packaging'), { recursive: true })
writeFileSync(join(root, 'artifacts/packaging/portable.json'), JSON.stringify({ date: new Date().toISOString(), version, path: output, sha256, unsigned: true, archiveIntegrity: 'PASS', installationTested: false }, null, 2))
console.log(`Paquet portable vérifié : ${output}\nSHA-256 : ${sha256}`)
