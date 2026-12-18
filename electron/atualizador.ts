import { app, BrowserWindow, ipcMain } from 'electron'
import electronUpdater from 'electron-updater'

export interface EstadoAtualizacao {
  estado: 'baixando' | 'pronta'
  versao: string
  progresso?: number
}

let ultimo: EstadoAtualizacao | null = null

// Procura versões novas do launcher nas Releases do GitHub (configurado em electron-builder.json5).
// Só funciona no launcher instalado; ao rodar com "npm run dev" não faz nada.
export function iniciarAtualizador(janela: () => BrowserWindow | null) {
  ipcMain.handle('atualizacao:estado', () => ultimo)
  ipcMain.handle('atualizacao:instalar', () => {
    if (app.isPackaged) electronUpdater.autoUpdater.quitAndInstall()
  })

  if (!app.isPackaged) return

  const { autoUpdater } = electronUpdater
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true // se o jogador fechar o launcher, instala sozinho

  let versao = ''
  const enviar = (dados: EstadoAtualizacao) => {
    ultimo = dados
    janela()?.webContents.send('atualizacao', dados)
  }

  autoUpdater.on('update-available', (info) => {
    versao = info.version
    enviar({ estado: 'baixando', versao, progresso: 0 })
  })
  autoUpdater.on('download-progress', (p) => enviar({ estado: 'baixando', versao, progresso: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => enviar({ estado: 'pronta', versao: info.version }))
  autoUpdater.on('error', (erro) => console.error('[METHANOIA] Atualização do launcher:', erro))

  const verificar = () => {
    autoUpdater.checkForUpdates().catch((erro) => console.error('[METHANOIA] Atualização do launcher:', erro))
  }
  verificar()
  setInterval(verificar, 4 * 60 * 60 * 1000) // de novo a cada 4 horas, para quem deixa o launcher aberto
}
