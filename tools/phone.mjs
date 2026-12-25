// Optional hosted edition. Keep normal builds and the single-file export SDK-free.
import {execFileSync} from 'node:child_process'
import {copyFile,readFile,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {build} from 'vite'

const sdk=resolve(process.argv[2]||'../sdk')
const git=(...args)=>execFileSync('git',['-C',sdk,...args],{encoding:'utf8'}).trim()
if(git('rev-parse','HEAD')!=='e0f534255a4457a3ae4babc0a3939e61003eb775'||git('status','--porcelain','--','src','LICENSE.md'))
  throw Error('Expected a clean Controller+ SDK v0.40.0 checkout')
await build({base:'./',define:{'import.meta.env.STRADA_PHONE':'true'}})
await build({publicDir:false,build:{
  emptyOutDir:false,
  lib:{entry:resolve(sdk,'src/relay-host.mjs'),formats:['es'],fileName:()=>'phone-sdk.js'},
  minify:false
}})
const file='dist/phone-sdk.js'
const notice='/*! Controller+ SDK v0.40.0 © 2026 All Blue LLC. See PHONE-LICENSE.md */\n'
await writeFile(file,notice+await readFile(file,'utf8'))
await copyFile(resolve(sdk,'LICENSE.md'),'dist/PHONE-LICENSE.md')
