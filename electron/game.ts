import { app } from 'electron'
import path from 'node:path'
import { offline as criarSessaoOffline } from '@xmcl/user'
import { launch, Version } from '@xmcl/core'
import { fetchJavaRuntimeManifest, getVersionList, install, installDependencies, installForge, installJavaRuntimeTask } from '@xmcl/installer'
import { entrar } from './conta'
import { sincronizarMods } from './sync'

const MINECRAFT = '1.20.1'
const FORGE = '47.4.10'

export interface OpcoesJogo {
  ram: number
  modo: 'microsoft' | 'offline'
  nome?: string
}

function causas(erro: any): string[] {
  if (Array.isArray(erro?.errors)) return erro.errors.flatMap(causas)
  return [[erro?.code, erro?.message || String(erro)].filter(Boolean).join(' - ')]
}

async function tentar<T>(etapa: string, fazer: () => Promise<T>): Promise<T> {
  for (let vez = 1; ; vez++) {
    try { return await fazer() }
    catch (erro) {
      console.error(etapa, erro)
      if (vez === 3) throw new Error(`Falhou em "${etapa}":\n${[...new Set(causas(erro))].slice(0, 3).join('\n')}`)
    }
  }
}


export async function jogar(opcoes: OpcoesJogo, avisar: (texto: string) => void) {
  const jogo = path.join(app.getPath('userData'), 'game')
  let perfil: { id: string; name: string }
  let token: string
  let tipoUsuario: 'mojang' | 'legacy'

  if (opcoes.modo === 'offline') {
    const nome = opcoes.nome?.trim() ?? ''
    if (!/^[A-Za-z0-9_]{3,16}$/.test(nome)) throw new Error('Nome offline inválido. Use de 3 a 16 letras, números ou _.')
    avisar(`Preparando perfil offline: ${nome}...`)
    // Usa o fluxo offline oficial do ecossistema XMCL, em vez de
    // montar manualmente UUID e accessToken. O UUID é estável por nome.
    const sessaoOffline = criarSessaoOffline(nome)
    perfil = sessaoOffline.selectedProfile
    token = sessaoOffline.accessToken
    tipoUsuario = 'legacy'
    console.info('[METHANOIA] Perfil offline preparado:', {
      nome: perfil.name,
      uuid: perfil.id,
      tipo: tipoUsuario,
    })
  } else if (opcoes.modo === 'microsoft') {
    avisar('Entrando na conta Microsoft...')
    const conta = await entrar()
    if (!conta.profile || !conta.mcToken) throw new Error('Não foi possível obter o perfil ou token da conta Microsoft.')
    perfil = { id: conta.profile.id, name: conta.profile.name }
    token = conta.mcToken
    tipoUsuario = 'mojang'
  } else {
    throw new Error('Modo de login inválido.')
  }

  avisar('Atualizando mods...')
  await sincronizarMods(avisar)
  avisar('Preparando o Java 17...')
  const pastaJava = path.join(app.getPath('userData'), 'java17')
  await tentar('Java 17', async () => {
    const manifest = await fetchJavaRuntimeManifest({ target: 'java-runtime-gamma' })
    await installJavaRuntimeTask({ manifest, destination: pastaJava }).startAndWait()
  })
  const java = path.join(pastaJava, 'bin', process.platform === 'win32' ? 'javaw.exe' : 'java')

  avisar('Baixando o Minecraft...')
  await tentar('Minecraft', async () => {
    const { versions } = await getVersionList()
    const versao = versions.find((v) => v.id === MINECRAFT)
    if (!versao) throw new Error(`Versão ${MINECRAFT} não encontrada.`)
    await install(versao, jogo)
  })

  avisar('Instalando o Forge...')
  const forge = await tentar('Forge', () => installForge({ mcversion: MINECRAFT, version: FORGE }, jogo, { java }))
  await tentar('Bibliotecas do Forge', async () => installDependencies(await Version.parse(jogo, forge)))

  avisar(`Abrindo o Minecraft (${opcoes.modo === 'offline' ? 'offline' : 'Microsoft'})...`)
  const processo = await launch({
    gamePath: jogo, javaPath: java, version: forge,
    gameProfile: perfil, accessToken: token, userType: tipoUsuario,
    minMemory: 2048, maxMemory: opcoes.ram * 1024,
  })
  processo.stderr?.on('data', (dados) => console.error(String(dados)))
  processo.stdout?.on('data', (dados) => console.log(String(dados)))
}
