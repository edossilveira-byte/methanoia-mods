import { ipcRenderer, contextBridge } from 'electron'

// --------- Expose some API to the Renderer process ---------
contextBridge.exposeInMainWorld('ipcRenderer', {
  on(...args: Parameters<typeof ipcRenderer.on>) {
    const [channel, listener] = args
    return ipcRenderer.on(channel, (event, ...args) => listener(event, ...args))
  },
  off(...args: Parameters<typeof ipcRenderer.off>) {
    const [channel, ...omit] = args
    return ipcRenderer.off(channel, ...omit)
  },
  send(...args: Parameters<typeof ipcRenderer.send>) {
    const [channel, ...omit] = args
    return ipcRenderer.send(channel, ...omit)
  },
  invoke(...args: Parameters<typeof ipcRenderer.invoke>) {
    const [channel, ...omit] = args
    return ipcRenderer.invoke(channel, ...omit)
  },

  // You can expose other APTs you need here.
  // ...
})

contextBridge.exposeInMainWorld('launcher', {
  jogar: (opcoes: { ram: number; modo: 'microsoft' | 'offline'; nome?: string }) => ipcRenderer.invoke('jogar', opcoes),
  aoMudarStatus: (avisar: (texto: string) => void) =>
    ipcRenderer.on('status', (_evento, texto) => avisar(texto)),
  statusServidor: () => ipcRenderer.invoke('servidor:status'),
  versao: () => ipcRenderer.invoke('app:versao'),
  aoMudarAtualizacao: (avisar: (dados: unknown) => void) =>
    ipcRenderer.on('atualizacao', (_evento, dados) => avisar(dados)),
  estadoAtualizacao: () => ipcRenderer.invoke('atualizacao:estado'),
  instalarAtualizacao: () => ipcRenderer.invoke('atualizacao:instalar'),
})
