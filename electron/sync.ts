import { app } from 'electron'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

// Troque pelo link "Raw" do seu manifest.json
const LISTA = 'https://raw.githubusercontent.com/edossilveira-byte/methanoia-mods/refs/heads/main/manifest.json'

const sha1 = (dados: Buffer) => createHash('sha1').update(dados).digest('hex')

async function baixar(url: string, limiteMs?: number) {
  const resposta = await fetch(url, limiteMs ? { signal: AbortSignal.timeout(limiteMs) } : undefined)
  if (!resposta.ok) throw new Error(`Erro ${resposta.status} em ${url}`)
  return Buffer.from(await resposta.arrayBuffer())
}

interface ModDaLista { arquivo: string; url: string; sha1: string }

export async function sincronizarMods(avisar?: (texto: string) => void) {
  if (LISTA.includes('SEU-LINK')) {
    throw new Error('Falta colocar o link da sua lista em electron/sync.ts')
  }

  const pasta = path.join(app.getPath('userData'), 'game', 'mods')
  await fs.mkdir(pasta, { recursive: true })

  let lista: { mods: ModDaLista[] }
  try {
    lista = JSON.parse((await baixar(LISTA, 15000)).toString())
    // lista vazia ou quebrada é tratada como indisponível, para nunca apagar todos os mods por engano
    if (!Array.isArray(lista?.mods) || lista.mods.length === 0) throw new Error('Lista de mods vazia ou inválida.')
  } catch (erro) {
    // Ainda não mexemos em nenhum arquivo: se já há mods instalados, segue com eles.
    const instalados = (await fs.readdir(pasta)).filter((nome) => nome.endsWith('.jar'))
    if (instalados.length === 0) {
      throw new Error('Não foi possível baixar a lista de mods e ainda não há mods instalados. Verifique sua internet e tente de novo.')
    }
    console.error('[METHANOIA] Lista de mods indisponível, usando os mods já instalados:', erro)
    avisar?.('Sem acesso à lista de mods. Usando os mods já instalados...')
    return 0
  }

  const oficiais = new Set<string>()
  let baixados = 0

  for (const mod of lista.mods) {
    const nome = path.basename(mod.arquivo) // impede gravar fora da pasta
    const esperado = String(mod.sha1).toLowerCase()
    oficiais.add(nome)
    const destino = path.join(pasta, nome)

    const atual = await fs.readFile(destino).catch(() => null)
    if (atual && sha1(atual) === esperado) continue // já está certo

    const novo = await baixar(mod.url)
    if (sha1(novo) !== esperado) throw new Error(`Arquivo corrompido ou código errado: ${nome}`)
    await fs.writeFile(destino, novo)
    baixados++
  }

  // apaga os mods que saíram da lista
  for (const nome of await fs.readdir(pasta)) {
    if (nome.endsWith('.jar') && !oficiais.has(nome)) {
      await fs.rm(path.join(pasta, nome))
    }
  }
  return baixados
}
