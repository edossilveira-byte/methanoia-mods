import net from 'node:net'

// Endereço que o launcher consulta e mostra para o jogador. Se o endereço oficial mudar, edite só aqui.
export const SERVIDOR = { host: '198.89.99.83', porta: 25678 }

export interface StatusServidor {
  online: boolean
  jogadores: number
  maximo: number
  endereco: string
}

function varint(numero: number) {
  const bytes: number[] = []
  do {
    let byte = numero & 0x7f
    numero >>>= 7
    if (numero) byte |= 0x80
    bytes.push(byte)
  } while (numero)
  return Buffer.from(bytes)
}

function pacote(...partes: Buffer[]) {
  const corpo = Buffer.concat(partes)
  return Buffer.concat([varint(corpo.length), corpo])
}

function lerVarint(dados: Buffer, inicio: number): { valor: number; fim: number } | null {
  let valor = 0
  for (let i = 0; i < 5; i++) {
    if (inicio + i >= dados.length) return null // ainda não chegou tudo
    const byte = dados[inicio + i]
    valor |= (byte & 0x7f) << (7 * i)
    if (!(byte & 0x80)) return { valor, fim: inicio + i + 1 }
  }
  throw new Error('VarInt inválido')
}

// Pergunta ao servidor "quem está aí?" com o protocolo de lista de servidores do Minecraft (1.7 em diante).
// Não precisa de login nem de mods: é o mesmo pedido que o menu Multiplayer faz.
export function consultarServidor(limiteMs = 5000): Promise<StatusServidor> {
  const { host, porta } = SERVIDOR
  const endereco = `${host}:${porta}`
  const offline: StatusServidor = { online: false, jogadores: 0, maximo: 0, endereco }

  return new Promise((resolve) => {
    let recebido = Buffer.alloc(0)
    let terminou = false
    const socket = net.createConnection({ host, port: porta })

    const encerrar = (resultado: StatusServidor) => {
      if (terminou) return
      terminou = true
      socket.destroy()
      resolve(resultado)
    }

    socket.setTimeout(limiteMs, () => encerrar(offline))
    socket.on('error', () => encerrar(offline))
    socket.on('close', () => encerrar(offline))

    socket.on('connect', () => {
      const nome = Buffer.from(host, 'utf8')
      const portaBytes = Buffer.alloc(2)
      portaBytes.writeUInt16BE(porta)
      socket.write(
        Buffer.concat([
          // handshake: id 0, protocolo 763 (1.20.1), endereço, porta, próximo estado 1 (status)
          pacote(varint(0), varint(763), varint(nome.length), nome, portaBytes, varint(1)),
          // pedido de status
          pacote(varint(0)),
        ]),
      )
    })

    socket.on('data', (pedaco) => {
      recebido = Buffer.concat([recebido, pedaco])
      try {
        const tamanho = lerVarint(recebido, 0)
        if (!tamanho || recebido.length < tamanho.fim + tamanho.valor) return
        const id = lerVarint(recebido, tamanho.fim)
        if (!id) return
        if (id.valor !== 0) return encerrar(offline)
        const tamanhoJson = lerVarint(recebido, id.fim)
        if (!tamanhoJson) return
        const json = recebido.subarray(tamanhoJson.fim, tamanhoJson.fim + tamanhoJson.valor).toString('utf8')
        const dados = JSON.parse(json)
        encerrar({
          online: true,
          jogadores: Number(dados?.players?.online) || 0,
          maximo: Number(dados?.players?.max) || 0,
          endereco,
        })
      } catch {
        encerrar(offline)
      }
    })
  })
}
